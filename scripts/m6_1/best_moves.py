"""Build a small catalog of stable full-root MultiPV exercises."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

import chess
import chess.engine

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / 'apps/backend/src')]
from scripts.m5.catalog import endings
from chess_coach.learning_proof import best_move_set

DEPTHS = (10, 14)
DEST = ROOT / 'curriculum/best-moves.json'


def measure(engine, board, depth):
    legal = {m.uci() for m in board.legal_moves}
    info = engine.analyse(board, chess.engine.Limit(depth=depth), multipv=len(legal))
    rows = {}
    for line in info:
        pv = line.get('pv', [])
        score = line['score'].pov(board.turn).score()
        if (not pv or line['depth'] != depth or score is None or
                line.get('upperbound') or line.get('lowerbound')):
            return None
        replay = board.copy()
        for move in pv:
            if move not in replay.legal_moves:
                raise ValueError('ILLEGAL_ENGINE_VARIATION')
            replay.push(move)
        rows[pv[0].uci()] = {'cp': score, 'pv': [move.uci() for move in pv[:8]]}
    return rows if rows.keys() == legal else None


def build(engine):
    listed = json.loads((ROOT / 'curriculum/catalog.json').read_text())
    used = {chess.Board(item['root']).board_fen() for item in listed['exercises'] if item['goal'] != 'stockfish-best'}
    cases = []
    for board in endings():
        if (board.board_fen() in used or not 4 <= board.legal_moves.count() <= 9 or
                len(board.piece_map()) != 6):
            continue
        low = measure(engine, board, DEPTHS[0])
        high = measure(engine, board, DEPTHS[1])
        if not low or not high:
            continue
        accepted = best_move_set(high)
        if not accepted or accepted != best_move_set(low) or len(accepted) == len(high):
            continue
        if len(accepted) == 1 and sum(len(row['accepted']) == 1 for row in cases) >= 2:
            continue
        used.add(board.board_fen())
        cases.append({'fen': board.fen(en_passant='fen'), 'accepted': accepted, 'shallow': low, 'deep': high})
        if len(cases) == 3 and any(len(row['accepted']) > 1 for row in cases):
            break
    if len(cases) != 3:
        raise ValueError('INSUFFICIENT_STABLE_REVIEW')
    return cases


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    binary = ROOT / 'node_modules/stockfish/bin/stockfish-19-single.js'
    wasm = binary.with_suffix('.wasm')
    with wasm.open('rb') as stream:
        sha = hashlib.file_digest(stream, 'sha256').hexdigest()
    with chess.engine.SimpleEngine.popen_uci(['node', str(binary)], timeout=40) as engine:
        engine.configure({'Threads': 1, 'Hash': 64})
        if args.check:
            cases = json.loads(DEST.read_text())['cases']
            for case in cases:
                board = chess.Board(case['fen'])
                for depth in DEPTHS:
                    lines = measure(engine, board, depth)
                    if not lines or best_move_set(lines) != case['accepted']:
                        raise ValueError('ENGINE_RECHECK_DRIFT')
            print(f'{len(cases)} stable exercises')
        else:
            cases = build(engine)
            result = {'engine': engine.id['name'], 'wasm_sha256': sha, 'depths': list(DEPTHS),
                      'threads': 1, 'hash_mib': 64, 'cases': cases}
            DEST.write_text(json.dumps(result, indent=2) + '\n')
