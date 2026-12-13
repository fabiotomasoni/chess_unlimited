"""Versioned, opt-in local review checkpoints in the existing private SQLite database."""
import asyncio
from hashlib import sha256
import json
from math import isclose, tanh
import re
import sqlite3
from typing import Literal

import chess
from fastapi import APIRouter, HTTPException, Request
from pydantic import Field, model_validator

from .api import body, require_local
from .evidence import Cp, EvidencePacket, EngineProfile, Strict

REVIEW_VERSION = 1
SCHEMA = """
CREATE TABLE IF NOT EXISTS review_schema (version INTEGER PRIMARY KEY CHECK (version=1));
INSERT OR IGNORE INTO review_schema VALUES (1);
CREATE TABLE IF NOT EXISTS game_review (
    id TEXT PRIMARY KEY,
    header TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0,
    finished INTEGER NOT NULL DEFAULT 0 CHECK (finished IN (0, 1)),
    final TEXT
);
CREATE TABLE IF NOT EXISTS game_review_ply (
    review_id TEXT REFERENCES game_review ON DELETE CASCADE,
    ply INTEGER NOT NULL,
    payload TEXT NOT NULL,
    deep_done INTEGER NOT NULL CHECK (deep_done IN (0, 1)),
    PRIMARY KEY(review_id, ply)
);
"""
MAX_SAVED = 16
MAX_TOTAL_BYTES = 32_000_000
UCI = re.compile(r'[a-h][1-8][a-h][1-8][qrbn]?')


class Game(Strict):
    root: str = Field(max_length=200)
    history: bool
    moves: list[str] = Field(min_length=1, max_length=10000)
    result: Literal['*', '1-0', '0-1', '1/2-1/2']
    claimed: bool

    @model_validator(mode='after')
    def legal_history(self):
        board = chess.Board(self.root)
        if not board.is_valid() or self.claimed and self.result != '1/2-1/2':
            raise ValueError('INVALID_REVIEW_GAME')
        for move in self.moves:
            if not UCI.fullmatch(move) or board.is_game_over():
                raise ValueError('INVALID_REVIEW_HISTORY')
            board.push_uci(move)
        if self.claimed and not (board.can_claim_fifty_moves() or board.can_claim_threefold_repetition()):
            raise ValueError('INVALID_REVIEW_CLAIM')
        return self


class Header(Strict):
    game: Game
    preset: Literal['quick', 'standard', 'deep']
    engine: EngineProfile
    version: Literal[1]

    def identity(self):
        game, engine = self.game, self.engine
        fields = [game.root, game.history, game.moves, game.result, game.claimed, self.preset,
                  engine.id, engine.engine_digest, engine.nnue_digest, self.version]
        return sha256(json.dumps(fields, separators=(',', ':')).encode()).hexdigest()


class Motif(Strict):
    name: str = Field(max_length=120)
    level: Literal['legale', 'linea', 'geometrico']
    ply: int = Field(ge=1, le=256)
    san: str = Field(max_length=16)


class Row(Strict):
    index: int = Field(ge=0, lt=10000)
    stage: Literal['scan', 'deep']
    best: EvidencePacket
    played: EvidencePacket | None
    depth: int = Field(ge=0, le=255)
    grade: Literal['Migliore mossa', 'Ottima mossa', 'Buona mossa', 'Imprecisione', 'Errore', 'Grave errore', 'Mossa forzata', 'Indeterminata']
    confirmed: bool
    loss: int | None = Field(ge=0)
    impact: float | None = Field(ge=0, le=200)
    critical: str | None = Field(max_length=240)
    opportunity: str | None = Field(max_length=240)
    sacrifice: str | None = Field(max_length=240)
    motifs: list[Motif] = Field(max_length=768)


class Checkpoint(Strict):
    revision: int = Field(ge=0)
    row: Row | None
    deepDone: bool
    final: EvidencePacket | None
    finished: bool


def verify_packet(packet, header, identity, ply):
    pos = packet.position
    if (packet.engine.profile != header.engine or pos.root_fen != header.game.root or
        pos.history_complete != header.game.history or pos.moves_uci != header.game.moves[:ply] or
        packet.context.revision != ply or packet.context.game_id != identity or packet.context.session_id != identity):
        raise HTTPException(422, 'REVIEW_POSITION_MISMATCH')


def verify_grade(row, header):
    best = row.best.alternatives[0] if row.best.alternatives else None
    played = row.played.alternatives[0] if row.played and row.played.alternatives else None
    board = chess.Board(row.best.position.fen)
    forced = board.legal_moves.count() == 1
    if (row.grade == 'Mossa forzata') != forced:
        raise HTTPException(422, 'REVIEW_FORCED_MISMATCH')
    if row.loss is None:
        if row.impact is not None or row.confirmed != forced or row.grade not in ('Mossa forzata', 'Indeterminata'):
            raise HTTPException(422, 'REVIEW_ASSESSMENT_UNSUPPORTED')
        return
    if (not best or not played or not isinstance(best.score,Cp) or not isinstance(played.score,Cp)
        or best.score.bound != 'exact' or played.score.bound != 'exact' or best.depth != played.depth
        or row.depth != best.depth or not row.best.quality.multipv_complete or not row.played.quality.multipv_complete
        or row.best.quality.budget_ms != row.played.quality.budget_ms):
        raise HTTPException(422, 'REVIEW_ASSESSMENT_UNSUPPORTED')
    sign = 1 if board.turn else -1
    loss = max(0, sign*(best.score.value-played.score.value))
    impact = max(0, (tanh(sign*best.score.value/400)-tanh(sign*played.score.value/400))*100)
    minimum = {'quick':1, 'standard':2, 'deep':3}[header.preset]
    confirmed = best.depth >= 8 and row.best.quality.stable_best_depths >= minimum
    grade = ('Migliore mossa' if best.root_move_uci == played.root_move_uci else
             'Ottima mossa' if impact <= 2 and loss <= 35 else 'Buona mossa' if impact <= 6 else
             'Imprecisione' if impact <= 15 else 'Errore' if impact <= 35 else 'Grave errore')
    if (row.loss != loss or row.impact is None or not isclose(row.impact, impact, abs_tol=1e-9) or
        row.confirmed != confirmed or row.grade != grade or forced):
        raise HTTPException(422, 'REVIEW_ASSESSMENT_MISMATCH')


class ReviewRepository:
    def __init__(self, storage):
        self.storage = storage
        self.initialized = False

    def initialize(self):
        with self.storage.lock:
            if not self.initialized:
                with self.storage.connect() as db:
                    db.executescript('BEGIN IMMEDIATE;'+SCHEMA+'COMMIT;')
                self.initialized = True

    def list(self):
        with self.storage.connect() as db:
            records = db.execute('SELECT id, header, finished, (SELECT count(*) FROM game_review_ply WHERE review_id=id) '
                                 'FROM game_review ORDER BY rowid DESC').fetchall()
        return [{'id':key, 'preset':header['preset'], 'plies':len(header['game']['moves']),
                 'reviewed':reviewed, 'finished':bool(finished)}
                for key, source, finished, reviewed in records for header in [json.loads(source)]]

    def create(self, header):
        key = header.identity()
        with self.storage.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            known = db.execute('SELECT id FROM game_review WHERE id=?', (key,)).fetchone()
            if not known:
                if db.execute('SELECT count(*) FROM game_review').fetchone()[0] >= MAX_SAVED:
                    raise HTTPException(409, 'REVIEW_STORAGE_LIMIT')
                db.execute('INSERT INTO game_review(id,header) VALUES(?,?)', (key, header.model_dump_json()))
        return self.get(key)

    def get(self, key):
        with self.storage.connect() as db:
            db.execute('BEGIN')
            header, revision, finished, final = self.entry(db, key)
            data = db.execute('SELECT ply,payload,deep_done FROM game_review_ply WHERE review_id=? ORDER BY ply', (key,)).fetchall()
        return dict(id=key, header=json.loads(header), revision=revision, finished=bool(finished),
                    rows=[json.loads(row[1]) for row in data], deepDone=[row[0] for row in data if row[2]],
                    final=json.loads(final) if final else None)

    @staticmethod
    def entry(db, key):
        entry = db.execute('SELECT header,revision,finished,final FROM game_review WHERE id=?', (key,)).fetchone()
        if entry is None:
            raise HTTPException(404, 'REVIEW_NOT_FOUND')
        return entry

    def write(self, key, checkpoint):
        with self.storage.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            raw, revision, finished, saved_final = self.entry(db, key)
            if revision == checkpoint.revision+1:
                row = checkpoint.row
                if row is not None and not finished:
                    existing = db.execute('SELECT payload,deep_done FROM game_review_ply WHERE review_id=? AND ply=?',
                                          (key,row.index)).fetchone()
                    if existing == (row.model_dump_json(),int(checkpoint.deepDone)):
                        return {'revision':revision}
                elif finished and checkpoint.finished and saved_final == (
                        checkpoint.final.model_dump_json() if checkpoint.final else None):
                    return {'revision':revision}
            if revision != checkpoint.revision or finished:
                raise HTTPException(409, 'REVIEW_STALE')
            header = Header.model_validate_json(raw)
            count = db.execute('SELECT count(*) FROM game_review_ply WHERE review_id=?', (key,)).fetchone()[0]
            row = checkpoint.row
            if row is not None:
                if row.index > count or row.index >= len(header.game.moves) or checkpoint.finished:
                    raise HTTPException(422, 'REVIEW_PLY_SEQUENCE')
                verify_packet(row.best, header, key, row.index)
                if row.played:
                    verify_packet(row.played, header, key, row.index)
                    if len(row.played.alternatives)!=1 or row.played.alternatives[0].root_move_uci!=header.game.moves[row.index]:
                        raise HTTPException(422, 'REVIEW_PLAYED_MOVE_MISMATCH')
                verify_grade(row, header)
                db.execute('INSERT INTO game_review_ply VALUES(?,?,?,?) ON CONFLICT(review_id,ply) DO UPDATE '
                           'SET payload=excluded.payload,deep_done=max(game_review_ply.deep_done,excluded.deep_done)',
                           (key, row.index, row.model_dump_json(), int(checkpoint.deepDone)))
            if checkpoint.final and not checkpoint.finished:
                raise HTTPException(422, 'REVIEW_FINAL_SEQUENCE')
            if checkpoint.finished:
                if count != len(header.game.moves):
                    raise HTTPException(422, 'REVIEW_INCOMPLETE')
                if checkpoint.final:
                    verify_packet(checkpoint.final, header, key, count)
                else:
                    game = header.game
                    board = chess.Board(game.root)
                    for move in game.moves:
                        board.push_uci(move)
                    if not (game.claimed or board.is_game_over()):
                        raise HTTPException(422, 'REVIEW_FINAL_REQUIRED')
            db.execute('UPDATE game_review SET revision=?,finished=?,final=? WHERE id=?',
                       (revision+1, int(checkpoint.finished), checkpoint.final.model_dump_json() if checkpoint.final else None, key))
            current = db.execute('SELECT coalesce(sum(length(CAST(payload AS BLOB))),0) FROM game_review_ply').fetchone()[0]
            fixed = db.execute('SELECT coalesce(sum(length(CAST(header AS BLOB)) + coalesce(length(CAST(final AS BLOB)),0)),0) FROM game_review').fetchone()[0]
            if current + fixed > MAX_TOTAL_BYTES:
                raise HTTPException(409, 'REVIEW_STORAGE_LIMIT')
            return {'revision':revision+1}

    def delete(self, key):
        with self.storage.connect() as db:
            if not db.execute('DELETE FROM game_review WHERE id=?', (key,)).rowcount:
                raise HTTPException(404, 'REVIEW_NOT_FOUND')
        return {'deleted':True}


def review_api(storage):
    router = APIRouter(prefix='/api/v1/reviews')
    repo = ReviewRepository(storage)

    async def access(request, operation, *args):
        require_local(request)
        def work():
            repo.initialize()
            return operation(*args)
        try:
            return await asyncio.to_thread(work)
        except (OSError, sqlite3.Error):
            raise HTTPException(503, 'REVIEW_STORAGE_UNAVAILABLE') from None

    @router.get('')
    async def list_reviews(request: Request):
        return await access(request, repo.list)

    @router.post('')
    async def create(request: Request):
        require_local(request)
        return await access(request, repo.create, await body(request, Header))

    @router.get('/{key}')
    async def get(request: Request, key: str):
        return await access(request, repo.get, key)

    @router.put('/{key}')
    async def write(request: Request, key: str):
        require_local(request)
        return await access(request, repo.write, key, await body(request, Checkpoint))

    @router.delete('/{key}')
    async def delete(request: Request, key: str):
        return await access(request, repo.delete, key)

    return router
