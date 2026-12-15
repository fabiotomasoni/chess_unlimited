"""Compare the three conservative sacrifice fixtures with pinned Stockfish."""
import json
from pathlib import Path

import chess
import chess.engine

ROOT = Path(__file__).resolve().parents[2]
CASES = {
    'forced_mate': ('5r1k/6pp/4Q2N/8/8/8/8/K7 w - - 0 1', 'e6g8'),
    'escape_square': ('5r1k/6p1/4Q2N/8/8/8/8/K7 w - - 0 1', 'e6g8'),
    'insufficient_material': ('4k3/8/3Q4/8/8/8/8/4K3 w - - 0 1', 'd6e7'),
}
engine_path = ROOT / 'node_modules/stockfish/bin/stockfish-19-single.js'

with chess.engine.SimpleEngine.popen_uci(['node', str(engine_path)]) as engine:
    engine.configure({'Threads': 1, 'Hash': 64})
    for name, (fen, uci) in CASES.items():
        board = chess.Board(fen)
        for depth in (10, 14):
            best = engine.analyse(board, chess.engine.Limit(depth=depth))
            played = engine.analyse(board, chess.engine.Limit(depth=depth), root_moves=[chess.Move.from_uci(uci)])
            print(json.dumps({'case': name, 'depth': depth, 'best': str(best['score'].white()),
                              'played': str(played['score'].white()), 'played_pv': board.variation_san(played['pv'][:6])}))
