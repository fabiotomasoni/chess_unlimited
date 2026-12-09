#!/usr/bin/env python3
"""60 deterministic legal positions for cross-runtime rule conformity.

Derived positions are not relabeled as independently curated tactical themes.
The six original seeds alone form the timed performance matrix.
"""
import json
import random

import chess

from common import ROOT, write_json


def generate():
    seeds = json.loads((ROOT / 'benchmarks/positions.json').read_text())
    rng = random.Random(20261209)
    rows = []
    for seed in seeds:
        board = chess.Board(seed['fen'])
        moves = []
        for index in range(10):
            rows.append({'id': f"{seed['id']}-{index}", 'seed_id': seed['id'],
                         'root_fen': seed['fen'], 'moves_uci': list(moves),
                         'fen': board.fen(en_passant='fen'),
                         'legal_uci': sorted(move.uci() for move in board.legal_moves),
                         'check': board.is_check(), 'checkmate': board.is_checkmate(),
                         'stalemate': board.is_stalemate()})
            choices = []
            for move in sorted(board.legal_moves, key=lambda x: x.uci()):
                board.push(move)
                if not board.is_game_over():
                    choices.append(move)
                board.pop()
            if not choices:
                raise ValueError(f'No nonterminal continuation for {seed["id"]}')
            selected = rng.choice(choices)
            board.push(selected); moves.append(selected.uci())
    assert len(rows) == 60 and len({row['fen'] for row in rows}) == 60
    write_json(ROOT / 'benchmarks/conformance.json', rows)
    print('Generated 60 deterministic legal cross-runtime fixtures.')


if __name__ == '__main__':
    generate()
