"""Independent synthetic roots with real Stockfish paired analysis."""
import asyncio
import json
from pathlib import Path
import random
import sys
from time import perf_counter

import chess
import chess.engine

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / 'apps/backend/src')]
from chess_coach.coach import CoachError, CoachRequest, MODEL_ERRORS, Ollama, fallback, rank
from chess_coach.understanding import understand
from scripts.m6_1.gemma_compare import corpus
from tests.m3.test_coach import fixture


def roots():
    used = {' '.join(fen.split()[:4]) for _, fen, _, _ in corpus()}
    randomizer = random.Random(620127)
    for index in range(60):
        board = chess.Board()
        for _ in range(8 + index % 27):
            if board.is_game_over():
                break
            moves = sorted(board.legal_moves, key=lambda move: move.uci())
            board.push(randomizer.choice(moves))
        key = ' '.join(board.fen().split()[:4])
        if not board.is_game_over() and key not in used:
            used.add(key)
            yield board


def search(engine, board, root=None):
    info = engine.analyse(board, chess.engine.Limit(depth=12), root_moves=[root] if root else None)
    if info.get('upperbound') or info.get('lowerbound') or info['depth'] != 12:
        return None
    score = info['score'].white().score()
    moves = info.get('pv', [])[:8]
    if score is None or len(moves) < 2:
        return None
    replay = board.copy(stack=False)
    san = []
    for move in moves:
        san.append(replay.san(move))
        replay.push(move)
    return dict(rank=1, root_move_uci=moves[0].uci(), moves_uci=[m.uci() for m in moves], san=san,
                score=dict(kind='cp', value=score, pov='white', bound='exact'), depth=12,
                seldepth=info.get('seldepth'), nodes=info.get('nodes'), nps=info.get('nps'), replay_validated=True)


def record(packet, line, label):
    packet['engine']['source_request_id'] = label
    packet['evidence_id'] = label
    packet['alternatives'] = [line]
    packet['quality'].update(multipv_complete=True, multipv_requested=1, depth=12, budget_ms=1000)


def requests():
    engine_path = ROOT / 'node_modules/stockfish/bin/stockfish-19-single.js'
    count = 0
    with chess.engine.SimpleEngine.popen_uci(['node', str(engine_path)]) as engine:
        engine.configure({'Threads': 1, 'Hash': 64})
        for board in roots():
            principal = search(engine, board)
            if principal is None:
                continue
            alternatives = sorted((m for m in board.legal_moves if m.uci() != principal['root_move_uci']),
                                  key=lambda m: (not board.is_capture(m), m.uci()))
            if not alternatives:
                continue
            chosen = alternatives[(count * 17) % len(alternatives)]
            restricted = search(engine, board, chosen)
            if restricted is None:
                continue
            fen = board.fen(en_passant='fen')
            parent, compared, played = (fixture(fen, revision=count), fixture(fen, revision=count),
                                        fixture(fen, (chosen.uci(),), revision=count))
            record(parent, principal, 'unrestricted')
            record(compared, restricted, 'restricted')
            difference = (principal['score']['value'] - restricted['score']['value']) * (1 if board.turn else -1)
            played['comparison'] = dict(state='consolidated', label='Confronto', loss_cp=max(0, difference),
                                        before=principal['score'], played=restricted['score'], after=None, depth=12,
                                        reason='Ricerche a profondità fissa', evidence_ids=['unrestricted', 'restricted'])
            yield CoachRequest(packet=played, parent=parent, compared=compared,
                               question='Perché una mossa è preferibile? Confronta le risposte avversarie.',
                               level=('beginner', 'intermediate', 'advanced')[count % 3])
            count += 1
            if count == 30:
                return
    raise ValueError('INSUFFICIENT_HOLDOUT')


async def main():
    model = Ollama()
    assert await model.availability() == 'ready'
    for index, request in enumerate(requests()):
        started = perf_counter()
        before = rank(understand(request.packet, request.parent), request.question)
        after = rank(understand(request.packet, request.parent, compared=request.compared), request.question)
        deterministic = fallback(after, request.level)
        prepared_ms = (perf_counter()-started)*1000
        expected = [request.compared.alternatives[0].san[:2], request.parent.alternatives[0].san[:2]]
        row = dict(case=index, prepared_ms=prepared_ms, expected=expected,
                   before=fallback(before, request.level), after=deterministic, ai=[])
        try:
            async for event in model.generate(request, after, []):
                if event['kind'] == 'block':
                    row['ai'].append(event['block'])
                else:
                    row.update(event)
        except MODEL_ERRORS as error:
            row.update(kind='fallback', reason=str(error) if isinstance(error, CoachError) else type(error).__name__)
        print(json.dumps(row, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    asyncio.run(main())
