#!/usr/bin/env python3
"""Build the public catalog with reproducible legal scenarios and exhaustive goal checks."""
import argparse
import hashlib
import json
from pathlib import Path
import random
import sys

import chess

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'apps/backend/src'))
from chess_coach.learning_proof import best_move_references, prove, VERSION

ROOT_BOARD=chess.Board()
DEST=ROOT/'curriculum/catalog.json'


def sample_games():
    rng=random.Random(5102026)
    for _ in range(125):
        board=chess.Board()
        for i in range(54):
            if board.is_game_over():
                break
            if i>=3:
                yield board.copy(stack=False)
            moves=sorted(board.legal_moves,key=lambda m:m.uci())
            weights=[]
            for m in moves:
                piece=board.piece_type_at(m.from_square)
                weights.append(14 if board.is_castling(m) or board.is_en_passant(m) else
                    6 if i<16 and piece in (chess.KNIGHT,chess.BISHOP,chess.PAWN) else
                    5 if board.is_capture(m) else 2)
            board.push(rng.choices(moves,weights)[0])


def endings():
    rng=random.Random(9782)
    for _ in range(2200):
        board=chess.Board.empty()
        squares=rng.sample(range(64),6)
        for sq,piece in zip(squares,[chess.Piece(chess.KING,True),chess.Piece(chess.KING,False),
                                   chess.Piece(rng.choice((chess.QUEEN,chess.ROOK)),True),
                                   chess.Piece(chess.PAWN,False),chess.Piece(chess.PAWN,True),
                                   chess.Piece(chess.ROOK,False)]):
            if piece.piece_type==chess.PAWN and chess.square_rank(sq) in (0,7):
                continue
            board.set_piece_at(sq,piece)
        board.turn=rng.choice((True,False))
        if board.is_valid() and not board.is_game_over():
            yield board
    # Legal sparse FENs with the halfmove and en-passant data reproduced by real moves below.
    for file in range(1,7):
        board=chess.Board.empty()
        board.set_piece_at(chess.C1,chess.Piece(chess.KING,True))
        board.set_piece_at(chess.F8,chess.Piece(chess.KING,False))
        board.set_piece_at(chess.square(file,4),chess.Piece(chess.PAWN,True))
        board.set_piece_at(chess.square(file+1,6),chess.Piece(chess.PAWN,False))
        board.set_piece_at(chess.square((file+4)%8,1),chess.Piece(chess.PAWN,True))
        board.turn=False
        board.push(chess.Move(chess.square(file+1,6),chess.square(file+1,4)))
        if board.is_valid() and board.has_legal_en_passant():
            yield board
    # Edge endings aid exhaustive mate and stalemate selections.
    for _ in range(1700):
        board=chess.Board.empty()
        squares=rng.sample(range(64),2)
        enemy=rng.choice(list(chess.SquareSet(chess.BB_RANK_8|chess.BB_FILE_A|chess.BB_FILE_H)))
        if enemy in squares:
            continue
        board.set_piece_at(squares[0],chess.Piece(chess.KING,True))
        board.set_piece_at(squares[1],chess.Piece(chess.QUEEN,True))
        board.set_piece_at(enemy,chess.Piece(chess.KING,False))
        if board.is_valid() and not board.is_game_over():
            yield board


def feasible(board,goal):
    p=board.pieces
    if goal=='castle':
        return bool(list(board.generate_castling_moves()))
    if goal=='king-safe':
        return board.fullmove_number<=14 and bool(board.attacks(board.king(board.turn)))
    if goal=='escape':
        return board.is_check()
    if goal=='enpassant':
        return board.has_legal_en_passant()
    if goal in ('mate-two','draw','mate'):
        return len(board.piece_map())<=5
    if goal in ('promote','survive','king-end','passed'):
        if len(board.piece_map())>10:
            return False
        if goal=='promote':
            return any(chess.square_rank(sq)==(6 if board.turn else 1) for sq in p(chess.PAWN,board.turn))
        if goal=='survive':
            return any(chess.square_rank(sq)==(1 if board.turn else 6) for sq in p(chess.PAWN,not board.turn))
    if goal in ('center','coordinate','develop'):
        return board.fullmove_number<=12 and len(board.piece_map())>=24
    return True


def build():
    pool=list(sample_games())+list(endings())
    previous=set()
    # The curriculum is separate from the historical correctness corpora.
    for path in (ROOT/'tests').rglob('*.json'):
        if 'm3' not in path.parts and 'm4' not in path.parts:
            continue
        text=path.read_text()
        import re
        previous.update(re.findall(r'"([prnbqkPRNBQK1-8/]{15,}) [wb] ',text))
    concepts=[]
    exercises=[]
    used=set(previous)
    for record in (ROOT/'curriculum/lessons.tsv').read_text().splitlines():
        key,area,difficulty,mode,requires,title,explanation,prompt,*curated=record.split('\t')
        concept=dict(id=key,area=area,difficulty=int(difficulty),mode=mode,
                     requires=[] if requires=='-' else requires.split(','),title=title,explanation=explanation,prompt=prompt)
        members=[]
        candidates = [chess.Board(fen) for fen in curated] if curated else pool
        for board in candidates:
            if curated and (not board.is_valid() or board.is_game_over()):
                raise ValueError('INVALID_CURATED_POSITION')
            placement=board.board_fen()
            if placement in used or not feasible(board,key):
                continue
            fen=board.fen(en_passant='fen')
            target=None
            if key=='notation':
                move=sorted(board.legal_moves,key=lambda m:m.uci())[-1]
                target=move.uci()
            if key=='protect':
                occupied=[sq for sq in chess.SQUARES if board.color_at(sq)==board.turn and
                    board.piece_type_at(sq) in (chess.KNIGHT,chess.BISHOP,chess.ROOK,chess.QUEEN)]
                target=next((chess.square_name(sq) for sq in occupied if prove(board,key,chess.square_name(sq))),None)
                if target is None:
                    continue
            proof=prove(board,key,target)
            if not proof or (key=='mate-two' and (any(not replies for replies in proof.values()) or len(proof)>4)):
                continue
            if key not in ('knight','bishop','rook','queen','escape') and len(proof)>=board.legal_moves.count():
                continue
            used.add(placement)
            id=key+'-'+hashlib.sha256(fen.encode()).hexdigest()[:12]
            exercise=dict(id=id,concept=key,root=fen,history=[],goal=key,target=target,
                          prompt=prompt+((' SAN richiesta: '+board.san(chess.Move.from_uci(target))+'.') if key=='notation' else
                                         (' Pezzo indicato: '+target+'.' if key=='protect' else '')),
                          proof=proof,difficulty=int(difficulty),verifier=VERSION)
            if key == 'stockfish-best':
                exercise['engineLines'] = best_move_references()[fen]['deep']
            if key=='enpassant' and board.move_stack:
                exercise.update(root=board.root().fen(en_passant='fen'),history=[m.uci() for m in board.move_stack])
            exercises.append(exercise)
            members.append(id)
            if len(members)==5:
                break
        if curated and len(members) != len(curated):
            raise ValueError('CURATED_EXERCISE_REJECTED')
        concepts.append(dict(concept,exercises=members,status='available' if members else 'unavailable'))
    return dict(version=VERSION,concepts=concepts,exercises=exercises)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--check',action='store_true')
    data=build()
    text=json.dumps(data,ensure_ascii=False,indent=2)+'\n'
    if parser.parse_args().check:
        if DEST.read_text()!=text:
            raise SystemExit('CATALOG_DRIFT')
    else:
        DEST.write_text(text)
    print(len(data['concepts']),len(data['exercises']))
