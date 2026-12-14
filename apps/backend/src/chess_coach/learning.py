"""Local lesson attempts and opt-in portfolio, independent of engine inference."""
import asyncio
from functools import lru_cache
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
import time
from typing import Literal

import chess
from fastapi import APIRouter, HTTPException, Request
from pydantic import Field

from .api import body, require_local
from .evidence import Strict
from .learning_proof import VERSION, load_board, prove

CATALOG = Path(__file__).resolve().parents[4]/'curriculum/catalog.json'
MAX_ATTEMPTS = 800
MAX_BYTES = 8_000_000
SCHEMA = """
CREATE TABLE IF NOT EXISTS learning_meta (
    id INTEGER PRIMARY KEY CHECK (id=1),
    version INTEGER NOT NULL CHECK (version=1),
    consent INTEGER NOT NULL CHECK (consent IN (0,1)),
    level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 3),
    minutes INTEGER NOT NULL CHECK (minutes BETWEEN 5 AND 120)
);
INSERT OR IGNORE INTO learning_meta VALUES (1,1,0,1,10);
CREATE TABLE IF NOT EXISTS learning_attempt (
    id TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    exercise TEXT NOT NULL,
    custom TEXT,
    started INTEGER NOT NULL,
    updated INTEGER NOT NULL,
    actions TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS learning_attempt_updated ON learning_attempt(updated);
CREATE INDEX IF NOT EXISTS learning_attempt_exercise ON learning_attempt(exercise,updated);
"""


@lru_cache(maxsize=1)
def catalog():
    return json.loads(CATALOG.read_text())


@lru_cache(maxsize=1)
def exercise_index():
    return {exercise['id']:exercise for exercise in catalog()['exercises']}


class Generate(Strict):
    root: str = Field(max_length=180)
    history: list[str] = Field(max_length=750)
    color: Literal['w','b']
    played: str | None = Field(default=None,max_length=5)
    target: str | None = Field(default=None,pattern=r'^[a-h][1-8]$')
    kind: Literal['position','review']


class Action(Strict):
    kind: Literal['hint','leave','move','preview']
    uci: str | None = Field(default=None,pattern=r'^[a-h][1-8][a-h][1-8][qrbn]?$')


class Preferences(Strict):
    consent: bool
    level: Literal[1,2,3]
    minutes: int = Field(ge=5,le=120)


class Save(Strict):
    version: Literal[1]
    exercise: str = Field(max_length=80)
    custom: Generate | None = None
    expected: int = Field(ge=0,le=80)
    action: Action


def generate(request: Generate):
    try:
        board=load_board(request.root,request.history)
        if board.turn != (request.color=='w'):
            raise ValueError('WRONG_COLOR')
        original=chess.Move.from_uci(request.played) if request.played else None
        if original and (request.kind!='review' or original not in board.legal_moves):
            raise ValueError('ORIGINAL_MOVE_ILLEGAL')
        goal='mate'
        proof=prove(board,goal)
        if not proof and request.target and original:
            goal='protect'
            subject=chess.parse_square(request.target)
            if board.piece_type_at(subject) not in (chess.KNIGHT,chess.BISHOP,chess.ROOK,chess.QUEEN):
                raise ValueError('NO_TRAINABLE_PIECE')
            proof=prove(board,goal,request.target)
            consequence=board.copy(stack=False)
            consequence.push(original)
            destination=original.to_square if original.from_square==subject else subject
            if not any(reply.to_square==destination and consequence.is_capture(reply) for reply in consequence.legal_moves):
                raise ValueError('ORIGINAL_MOVE_DID_NOT_LEAVE_PIECE_IN_PRISE')
        if not proof or (original and original.uci() in proof):
            raise ValueError('NO_VERIFIABLE_OPPORTUNITY')
    except ValueError:
        raise HTTPException(422,'NO_VERIFIABLE_EXERCISE') from None
    root=chess.Board(request.root).fen(en_passant='fen')
    key=sha256(json.dumps([root,request.history,goal,request.target],separators=(',',':')).encode()).hexdigest()[:24]
    prompt=next(lesson['prompt'] for lesson in catalog()['concepts'] if lesson['id']==goal)
    return dict(id='local-'+key,concept=goal,goal=goal,root=root,history=request.history,
                target=request.target,prompt=prompt+(f' Pezzo indicato: {request.target}.' if goal=='protect' else ''),
                proof=proof,difficulty=2 if goal=='protect' else 1,verifier=VERSION,
                origin={'kind':request.kind,'color':request.color,'played':request.played})


def replay(exercise, actions):
    try:
        board=load_board(exercise['root'],exercise['history'])
        candidates=exercise['proof']
        hints=wrong=0
        exposed=False
        phase='attempt'
        for action in actions:
            if phase not in ('attempt','continuation'):
                raise ValueError('ATTEMPT_CLOSED')
            uci=action.get('uci')
            if action['kind']=='preview' and uci is None and phase=='attempt' and not hints and not wrong and not exposed:
                exposed=True
            elif action['kind']=='hint' and uci is None:
                hints+=1
                if hints==4:
                    phase='revealed'
            elif action['kind']=='leave' and uci is None:
                phase='abandoned'
            elif action['kind']=='move' and uci:
                move=chess.Move.from_uci(uci)
                if move not in board.legal_moves:
                    raise ValueError('ILLEGAL_LEARNING_MOVE')
                if uci not in candidates:
                    wrong+=1
                    continue
                board.push(move)
                replies=exercise['proof'].get(uci,{}) if phase=='attempt' else {}
                if replies:
                    defense=min(replies)
                    board.push_uci(defense)
                    candidates={move:{} for move in replies[defense]}
                    phase='continuation'
                else:
                    phase='assisted' if hints or wrong or exposed else 'autonomous'
            else:
                raise ValueError('BAD_ACTION')
        return phase
    except ValueError:
        raise HTTPException(422,'INVALID_LEARNING_ATTEMPT') from None


def clock():
    return int(time.time()*1000)


class Learning:
    def __init__(self, storage, now=clock):
        self.storage=storage
        self.now=now
        self.initialized=False

    def initialize(self):
        with self.storage.lock:
            if not self.initialized:
                with self.storage.connect() as db:
                    db.executescript('BEGIN IMMEDIATE;'+SCHEMA+'COMMIT;')
                self.initialized=True

    @staticmethod
    def preferences(db):
        consent,level,minutes=db.execute('SELECT consent,level,minutes FROM learning_meta WHERE id=1').fetchone()
        return dict(consent=bool(consent),level=level,minutes=minutes)

    def view(self):
        with self.storage.connect() as db:
            prefs=self.preferences(db)
            attempts=[]
            observations=[]
            if prefs['consent']:
                attempts=[dict(id=id,exercise=ex,custom=json.loads(custom) if custom else None,
                    started=started,updated=updated,actions=json.loads(actions))
                    for id,ex,custom,started,updated,actions in db.execute(
                        'SELECT id,exercise,custom,started,updated,actions FROM learning_attempt WHERE version=? ORDER BY updated,id',
                        (VERSION,))]
                if db.execute('SELECT remember FROM profile WHERE id=1').fetchone()[0]:
                    observations=self.storage.state(db)['observations']
            return dict(preferences=prefs,attempts=attempts,observations=observations)

    def configure(self,prefs):
        with self.storage.connect() as db:
            db.execute('UPDATE learning_meta SET consent=?,level=?,minutes=? WHERE id=1',
                       (int(prefs.consent),prefs.level,prefs.minutes))
        return self.view()

    def remove(self):
        with self.storage.connect() as db:
            db.execute('DELETE FROM learning_attempt')
            db.execute('UPDATE learning_meta SET consent=0,level=1,minutes=10 WHERE id=1')
        with self.storage.connect() as db:
            db.execute('VACUUM')
        return self.view()

    def add(self, key, save):
        mutation=save.action.model_dump(exclude_none=True)
        with self.storage.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            if not self.preferences(db)['consent']:
                raise HTTPException(403,'LEARNING_CONSENT_REQUIRED')
            prior=db.execute('SELECT version,exercise,custom,started,updated,actions FROM learning_attempt WHERE id=?',(key,)).fetchone()
            if prior:
                version,exercise_id,custom,started,updated,raw=prior
                if version!=VERSION or exercise_id!=save.exercise:
                    raise HTTPException(409,'LEARNING_ATTEMPT_CONFLICT')
                exercise=json.loads(custom) if custom else exercise_index().get(exercise_id)
                if save.custom and (save.expected!=0 or not custom or generate(save.custom)!=exercise):
                    raise HTTPException(409,'LEARNING_ATTEMPT_CONFLICT')
                actions=json.loads(raw)
                if not exercise:
                    raise HTTPException(409,'LEARNING_CATALOG_CHANGED')
                if save.expected==len(actions)-1 and actions[-1]==mutation:
                    return dict(id=key,exercise=exercise_id,custom=exercise if custom else None,
                                started=started,updated=updated,actions=actions)
                if save.expected!=len(actions):
                    raise HTTPException(409,'LEARNING_ATTEMPT_CONFLICT')
            else:
                if save.expected!=0:
                    raise HTTPException(409,'LEARNING_ATTEMPT_CONFLICT')
                if db.execute('SELECT count(*) FROM learning_attempt').fetchone()[0]>=MAX_ATTEMPTS:
                    raise HTTPException(409,'LEARNING_STORAGE_LIMIT')
                exercise=generate(save.custom) if save.custom else exercise_index().get(save.exercise)
                if not exercise or exercise['id']!=save.exercise:
                    raise HTTPException(422,'UNKNOWN_LEARNING_EXERCISE')
                exercise_id=exercise['id']
                custom=json.dumps(exercise,ensure_ascii=False) if save.custom else None
                started=self.now()
                day=started-started%86_400_000
                if mutation['kind']!='preview':
                    for previous, in db.execute('SELECT actions FROM learning_attempt WHERE exercise=? AND updated>=? AND version=?',
                                                  (exercise_id,day,VERSION)):
                        past=json.loads(previous)
                        if any(action['kind']=='preview' for action in past) or replay(exercise,past)=='revealed':
                            raise HTTPException(409,'LEARNING_EXPOSURE_REQUIRED')
                actions=[]
            if len(actions)>=80:
                raise HTTPException(409,'LEARNING_ATTEMPT_LIMIT')
            actions.append(mutation)
            replay(exercise,actions)
            updated=max(self.now(),started,prior[4] if prior else 0)
            db.execute('INSERT INTO learning_attempt VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,actions=excluded.actions',
                       (key,VERSION,exercise_id,custom,started,updated,json.dumps(actions)))
            size=db.execute('SELECT coalesce(sum(length(CAST(coalesce(custom,\'\') AS BLOB))+length(CAST(actions AS BLOB))),0) FROM learning_attempt').fetchone()[0]
            if size>MAX_BYTES:
                raise HTTPException(409,'LEARNING_STORAGE_LIMIT')
            return dict(id=key,exercise=exercise_id,custom=exercise if custom else None,started=started,updated=updated,actions=actions)


def learning_api(storage):
    router=APIRouter(prefix='/api/v1/learning')
    learning=Learning(storage)

    async def call(request, action, *args):
        require_local(request)
        def work():
            learning.initialize()
            return action(*args)
        try:
            return await asyncio.to_thread(work)
        except (sqlite3.Error,OSError):
            raise HTTPException(503,'LEARNING_UNAVAILABLE') from None

    @router.get('')
    async def get(request: Request):
        return await call(request,learning.view)

    @router.put('/preferences')
    async def preferences(request: Request):
        require_local(request)
        return await call(request,learning.configure,await body(request,Preferences))

    @router.post('/generate')
    async def exercise(request: Request):
        require_local(request)
        return await asyncio.to_thread(generate,await body(request,Generate))

    @router.put('/attempts/{key}')
    async def attempt(request: Request,key: str):
        require_local(request)
        import re
        if not re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',key):
            raise HTTPException(422,'INVALID_ATTEMPT_ID')
        return await call(request,learning.add,key,await body(request,Save))

    @router.delete('')
    async def remove(request: Request):
        return await call(request,learning.remove)

    return router
