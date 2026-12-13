"""Validate the M2 analysis packet independently before M3 consumes it."""
from __future__ import annotations
import hashlib
import json
from typing import Any, Literal
import chess
from pydantic import BaseModel, ConfigDict, Field, model_validator


class Strict(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)


class Context(Strict):
    session_id:str=Field(min_length=1,max_length=128)
    game_id:str|None
    node_id:str|None
    revision:int=Field(ge=0)
    position_key:str=Field(pattern=r'^[a-f0-9]{64}$')


class Position(Strict):
    variant:Literal['standard']
    root_fen:str
    moves_uci:list[str]=Field(max_length=10000)
    fen:str
    history_complete:bool


class Cp(Strict):
    kind:Literal['cp']
    value:int
    pov:Literal['white']
    bound:Literal['exact','lower','upper']


class Mate(Strict):
    kind:Literal['mate']
    winner:Literal['white','black']
    distance_moves:int=Field(ge=0)
    bound:Literal['exact','lower','upper']


class Terminal(Strict):
    kind:Literal['terminal']
    outcome:Literal['white_win','black_win','draw']
    reason:str


class Variation(Strict):
    rank:int=Field(ge=1,le=5)
    root_move_uci:str
    moves_uci:list[str]=Field(min_length=1,max_length=256)
    san:list[str]
    score:Cp|Mate|Terminal=Field(discriminator='kind')
    depth:int=Field(ge=1,le=255)
    seldepth:int|None
    nodes:int|None
    nps:int|None
    replay_validated:Literal[True]


class EngineProfile(Strict):
    id:str
    threads:Literal[1,2]
    hash_mib:Literal[32,64]
    skill:int=Field(ge=0,le=20)
    engine_digest:str=Field(pattern=r'^[a-f0-9]{64}$')
    nnue_digest:str=Field(pattern=r'^[a-f0-9]{64}$')


class Engine(Strict):
    name:str
    profile:EngineProfile
    worker_epoch:int=Field(ge=1)
    source_request_id:str
    source_context:Context


class Quality(Strict):
    stage:Literal['preliminary','refined']
    stop_reason:Literal['running','budget','terminal','cancelled']
    multipv_complete:bool
    multipv_requested:Literal[1,3,5]
    depth:int=Field(ge=0)
    budget_ms:int=Field(ge=10,le=10000)
    stable_best_depths:int=Field(ge=0)


class Comparison(Strict):
    state:Literal['provisional','consolidated','unavailable']
    label:str
    loss_cp:int|None=Field(ge=0)
    before:Cp|Mate|Terminal|None
    played:Cp|Mate|Terminal|None
    after:Cp|Mate|Terminal|None
    depth:int|None
    reason:str
    evidence_ids:list[str]


class EvidencePacket(Strict):
    schema_version:Literal[1]
    evidence_id:str
    language_model:Literal['gemma4:12b']
    context:Context
    position:Position
    played_move_uci:str|None
    engine:Engine
    alternatives:list[Variation]=Field(max_length=5)
    comparison:Comparison|None
    quality:Quality
    source:Literal['engine','cache','prediction','shared']
    limitations:list[str]

    @model_validator(mode='after')
    def verify_position_and_lines(self):
        p=self.position
        payload=[p.variant,p.root_fen,p.moves_uci,p.history_complete,p.fen]
        key=hashlib.sha256(json.dumps(payload,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
        if key!=self.context.position_key or key!=self.engine.source_context.position_key:
            raise ValueError('POSITION_KEY_MISMATCH')
        if self.played_move_uci is not None and (not p.moves_uci or self.played_move_uci!=p.moves_uci[-1]):
            raise ValueError('PLAYED_MOVE_CONTEXT_MISMATCH')
        try:
            board=chess.Board(p.root_fen)
            if not board.is_valid():raise ValueError('INVALID_ROOT_POSITION')
            for move in p.moves_uci:
                parsed = chess.Move.from_uci(move)
                if parsed not in board.legal_moves:
                    raise ValueError('ILLEGAL_HISTORY_MOVE')
                board.push(parsed)
            if board.fen(en_passant='fen')!=p.fen:raise ValueError('POSITION_MISMATCH')
            if (len({v.root_move_uci for v in self.alternatives}) != len(self.alternatives) or
                    len({v.rank for v in self.alternatives}) != len(self.alternatives)):
                raise ValueError('DUPLICATE_VARIATION')
            if self.quality.multipv_complete and self.quality.stop_reason!='terminal':
                expected=min(self.quality.multipv_requested,board.legal_moves.count())
                if len(self.alternatives)!=expected or [v.rank for v in self.alternatives]!=list(range(1,expected+1)) or len({v.depth for v in self.alternatives})!=1:
                    raise ValueError('INCOMPLETE_MULTIPV')
            for line in self.alternatives:
                if isinstance(line.score, Terminal):
                    raise ValueError('TERMINAL_SCORE_ON_PV')
                variant=board.copy(stack=True)
                if line.root_move_uci!=line.moves_uci[0] or len(line.san)!=len(line.moves_uci):raise ValueError('VARIATION_SHAPE_MISMATCH')
                for move,san in zip(line.moves_uci,line.san):
                    parsed=chess.Move.from_uci(move)
                    if parsed not in variant.legal_moves or variant.san(parsed)!=san:raise ValueError('INVALID_VARIATION')
                    variant.push(parsed)
        except (ValueError,chess.InvalidMoveError,chess.IllegalMoveError):
            raise ValueError('UNVERIFIED_CHESS_EVIDENCE') from None
        return self
