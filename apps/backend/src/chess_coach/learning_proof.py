"""Rule-based exercise proofs. Computational objectives specify their horizon."""
from functools import lru_cache
import json
from pathlib import Path

import chess

VERSION = 1
VALUES = (0, 1, 3, 3, 5, 9, 0)
CENTER = {chess.D4, chess.E4, chess.D5, chess.E5}
PIECES = {'knight':chess.KNIGHT, 'bishop':chess.BISHOP, 'rook':chess.ROOK, 'queen':chess.QUEEN}


def load_board(root, history=()):
    board = chess.Board(root)
    if not board.is_valid():
        raise ValueError('INVALID_LEARNING_POSITION')
    for uci in history:
        move = chess.Move.from_uci(uci)
        if board.is_game_over() or move not in board.legal_moves:
            raise ValueError('INVALID_LEARNING_HISTORY')
        board.push(move)
    if board.is_game_over():
        raise ValueError('TERMINAL_LEARNING_POSITION')
    return board


def passed(board, square, color):
    file, rank = chess.square_file(square), chess.square_rank(square)
    return not any(abs(chess.square_file(other)-file)<=1 and
        (chess.square_rank(other)>rank if color else chess.square_rank(other)<rank)
        for other in board.pieces(chess.PAWN,not color))


def mate_lines(board, move):
    """For every defense, retain all mating continuations."""
    board.push(move)
    try:
        if board.is_checkmate():
            return {}
        if board.is_game_over():
            return None
        answers = {}
        for reply in sorted(board.legal_moves,key=lambda m:m.uci()):
            board.push(reply)
            mates = []
            if board.is_game_over():
                board.pop()
                return None
            for counter in board.legal_moves:
                if not board.gives_check(counter):
                    continue
                board.push(counter)
                if board.is_checkmate():
                    mates.append(counter.uci())
                board.pop()
            board.pop()
            if not mates:
                return None
            answers[reply.uci()] = sorted(mates)
        return answers or None
    finally:
        board.pop()


def best_move_set(rows):
    best = max(row['cp'] for row in rows.values())
    distances = {move: best - row['cp'] for move, row in rows.items()}
    if abs(best) > 300 or any(25 < distance < 65 for distance in distances.values()):
        return []
    return sorted(move for move, distance in distances.items() if distance <= 25)


@lru_cache(maxsize=1)
def best_move_references():
    root = Path(__file__).resolve().parents[4]
    receipt = json.loads((root / 'curriculum/best-moves.json').read_text())
    engine = json.loads((root / 'third_party/stockfish.json').read_text())
    sha = next(row['sha256'] for row in engine['files'] if row['name'] == 'stockfish-19-single.wasm')
    if (receipt['wasm_sha256'] != sha or receipt['depths'] != [10, 14] or
            receipt['threads'] != 1 or receipt['hash_mib'] != 64):
        raise ValueError('INVALID_BEST_MOVE_ENGINE_RECEIPT')
    cases = {}
    for case in receipt['cases']:
        board = load_board(case['fen'])
        legal = {move.uci() for move in board.legal_moves}
        accepted = case['accepted']
        if not accepted or len(accepted) >= len(legal) or case['fen'] in cases:
            raise ValueError('AMBIGUOUS_BEST_MOVE_RECEIPT')
        for search in (case['shallow'], case['deep']):
            if search.keys() != legal or any(type(row['cp']) is not int for row in search.values()) or best_move_set(search) != accepted:
                raise ValueError('UNSTABLE_BEST_MOVE_RECEIPT')
            for move, row in search.items():
                if not row['pv'] or row['pv'][0] != move or len(row['pv']) > 8:
                    raise ValueError('INVALID_BEST_MOVE_VARIATION')
                replay = board.copy()
                for uci in row['pv']:
                    ply = chess.Move.from_uci(uci)
                    if ply not in replay.legal_moves:
                        raise ValueError('ILLEGAL_BEST_MOVE_VARIATION')
                    replay.push(ply)
        cases[case['fen']] = case
    return cases


def prove(board, goal, target=None):
    if goal == 'stockfish-best':
        case = best_move_references().get(board.fen(en_passant='fen'))
        return {move: {} for move in case['accepted']} if case else {}
    side = board.turn
    moves = list(board.legal_moves)
    home = chess.BB_RANK_1 if side else chess.BB_RANK_8
    captured = lambda move: 1 if board.is_en_passant(move) else VALUES[board.piece_type_at(move.to_square) or 0]
    richest = max((captured(move) for move in moves),default=0)
    subject = chess.parse_square(target) if goal=='protect' and target else None
    if goal == 'protect' and (subject is None or not board.piece_at(subject) or board.color_at(subject)!=side):
        return {}
    if goal == 'protect':
        threat = board.copy(stack=False)
        threat.turn = not side
        threat.ep_square = None
        if not any(move.to_square==subject and threat.is_capture(move) for move in threat.legal_moves):
            return {}
    if goal == 'survive':
        threat = board.copy(stack=False)
        threat.turn = not side
        threat.ep_square = None
        if not any(move.promotion for move in threat.legal_moves):
            return {}
    accepted = {}
    for move in moves:
        start, end = move.from_square, move.to_square
        kind = board.piece_type_at(start)
        development = kind in (chess.KNIGHT,chess.BISHOP) and bool(chess.BB_SQUARES[start]&home) and not bool(chess.BB_SQUARES[end]&home)
        value = captured(move)
        castled = board.is_castling(move)
        if goal in PIECES:
            good = kind==PIECES[goal]
        elif goal=='capture':
            good = board.is_capture(move)
        elif goal=='check':
            good = board.gives_check(move)
        elif goal=='escape':
            good = board.is_check() and kind==chess.KING
        elif goal=='castle':
            good = board.is_castling(move)
        elif goal=='enpassant':
            good = board.is_en_passant(move)
        elif goal=='promote':
            good = bool(move.promotion)
        elif goal=='material':
            good = richest>0 and value==richest
        elif goal=='notation':
            good = move.uci()==target
        elif goal=='center':
            good = kind==chess.PAWN and end in CENTER
        elif goal=='develop':
            good = development
        elif goal=='loose':
            good = value>=3 and not board.attackers(not side,end)
        elif goal=='open-file':
            good = kind==chess.ROOK and chess.square_file(start)!=chess.square_file(end) and not (
                board.pieces_mask(chess.PAWN,chess.WHITE)|board.pieces_mask(chess.PAWN,chess.BLACK))&chess.BB_FILES[chess.square_file(end)]
        elif goal=='passed':
            good = kind==chess.PAWN and not value and passed(board,start,side)
        elif goal=='mate-two':
            lines=mate_lines(board,move)
            if lines is not None:
                accepted[move.uci()]=lines
            continue
        else:
            pins = {sq for sq in chess.SQUARES if board.color_at(sq)==(not side) and board.is_pinned(not side,sq)} if goal=='pin' else set()
            prior = len([m for m in moves if m.from_square==start])
            pawns = board.pieces(chess.PAWN,not side)
            distance = min((chess.square_distance(start,sq) for sq in pawns),default=0)
            danger = sum(board.is_attacked_by(not side,sq) for sq in chess.SquareSet(chess.BB_KING_ATTACKS[start])) if goal=='king-safe' else 0
            board.push(move)
            try:
                if goal=='draw':
                    good=board.is_stalemate()
                elif goal=='mate':
                    good=board.is_checkmate()
                elif goal=='coordinate':
                    good=development and bool(board.attackers(side,end))
                elif goal=='fork':
                    good=kind==chess.KNIGHT and sum((piece:=board.piece_at(sq)) is not None and piece.color!=side and
                        (piece.piece_type==chess.KING or VALUES[piece.piece_type]>=3) for sq in board.attacks(end))>=2
                elif goal=='pin':
                    # A newly pinned surviving opponent piece, not the displacement of a captured one.
                    good=any(board.color_at(sq)==(not side) and sq not in pins and board.is_pinned(not side,sq) for sq in chess.SQUARES)
                elif goal=='discovered':
                    good=not castled and board.is_check() and end not in board.checkers()
                elif goal=='exchange':
                    good=value>=3 and not move.promotion and all(m.to_square!=end or not board.is_capture(m) or
                        value>VALUES[board.piece_type_at(end)] for m in board.legal_moves)
                elif goal=='activity':
                    if kind!=chess.ROOK or board.is_check():
                        good=False
                    else:
                        again=board.copy(stack=False)
                        again.turn=side
                        again.ep_square=None
                        good=sum(m.from_square==end for m in again.legal_moves)>prior
                elif goal=='king-safe':
                    good=kind==chess.KING and sum(board.is_attacked_by(not side,sq) for sq in chess.SquareSet(chess.BB_KING_ATTACKS[end]))<danger
                elif goal=='opposition':
                    enemy_king = board.king(not side)
                    file_gap = abs(chess.square_file(end) - chess.square_file(enemy_king))
                    rank_gap = abs(chess.square_rank(end) - chess.square_rank(enemy_king))
                    good = kind == chess.KING and (file_gap, rank_gap) in {(2, 0), (0, 2)} and not board.is_game_over()
                elif goal=='rook-seventh':
                    seventh = 6 if side else 1
                    good = (kind == chess.ROOK and chess.square_rank(start) != seventh and
                            chess.square_rank(end) == seventh and not board.is_game_over() and
                            not any(reply.to_square == end and board.is_capture(reply) for reply in board.legal_moves))
                elif goal=='king-end':
                    good=kind==chess.KING and bool(pawns) and any(chess.square_distance(end,sq)<distance for sq in pawns)
                elif goal=='survive':
                    good=not board.is_stalemate() and not any(m.promotion for m in board.legal_moves)
                elif goal=='protect':
                    protected=end if start==subject else subject
                    good=not board.is_stalemate() and not any(m.to_square==protected and board.is_capture(m) for m in board.legal_moves)
                else:
                    raise ValueError('UNKNOWN_GOAL')
            finally:
                board.pop()
        if good:
            accepted[move.uci()]={}
    return dict(sorted(accepted.items()))
