#!/usr/bin/env python3
"""Run a fixed-depth Stockfish WASM comparison outside the browser."""
import json
from pathlib import Path
import shutil

import chess
import chess.engine

ROOT = Path(__file__).resolve().parents[2]
CORPUS = ROOT/'tests/m3/fixtures/corpus-v1.json'
CASES = {'ingannevole-131', 'tattica-133', 'tattica-134', 'ingannevole-153', 'equilibrio-139'}
DEPTH = 12


def collect(engine, board, roots=None):
    result = engine.analyse(board, chess.engine.Limit(depth=DEPTH), root_moves=roots,
                            multipv=1, info=chess.engine.INFO_SCORE|chess.engine.INFO_PV)[0]
    pv = result['pv']
    san = []
    replay = board.copy()
    for move in pv:
        if move not in replay.legal_moves:
            raise ValueError('ILLEGAL_PV')
        san.append(replay.san(move))
        replay.push(move)
    score = result['score'].white()
    return {'san':san,'uci':[move.uci() for move in pv],
            'score':{'mate':score.mate()} if score.is_mate() else {'cp':score.score()},
            'bound':'lower' if result.get('lowerbound') else 'upper' if result.get('upperbound') else 'exact'}


def main():
    local = ROOT/'.toolchain/node/bin/node'
    node = str(local) if local.is_file() else shutil.which('node')
    engine_path = ROOT/'node_modules/stockfish/bin/stockfish-19-single.js'
    if not node or not engine_path.is_file():
        raise SystemExit('ENGINE_RUNTIME_UNAVAILABLE')
    selected = [entry for entry in json.loads(CORPUS.read_text())['cases'] if entry['id'] in CASES]
    assert len(selected) == len(CASES)
    results = []
    with chess.engine.SimpleEngine.popen_uci([node,str(engine_path)],timeout=15) as engine:
        engine.configure({'Hash':64})
        for case in selected:
            board=chess.Board(case['root_fen'])
            for uci in case['history']:
                board.push_uci(uci)
            row={'case':case['id'],'best':collect(engine,board)}
            reference=case['reference_variations']
            if reference:
                row['constrained']=collect(engine,board,[chess.Move.from_uci(reference[0][0])])
            results.append(row)
    print(json.dumps({'method':'Stockfish WASM 19 CLI, 1 thread, Hash 64 MiB, fixed depth 12, White POV',
                      'results':results},indent=2))


if __name__=='__main__':
    main()
