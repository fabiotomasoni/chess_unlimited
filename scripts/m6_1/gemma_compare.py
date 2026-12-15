"""Compare real Ollama inference on a reproducible synthetic corpus."""
import argparse
import asyncio
import json
from pathlib import Path
import sys
from time import perf_counter

import chess

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / 'apps/backend/src')]
from chess_coach.coach import CoachError, CoachRequest, MODEL_ERRORS, Ollama, rank
from chess_coach.understanding import understand
from tests.m3.test_coach import fixture


def corpus():
    # Legal synthetic positions, sampled across phase, varied pedagogical intent.
    from scripts.m5.catalog import sample_games, endings
    games = list(sample_games())
    middle = [board for board in games if board.fullmove_number >= 13]
    late = list(endings())
    opening = [board for board in games if board.fullmove_number < 10]
    groups = [
        ('apertura', opening, ''),
        ('mediogioco', middle, ''),
        ('finale', late, 'Qual è il piano più utile?'),
        ('errore-tattico', [b for b in middle if b.is_check() or any(b.is_capture(m) for m in b.legal_moves)], 'Che minaccia devo controllare?'),
        ('mossa-corretta', opening, 'Quale principio di sviluppo è rilevante?'),
        ('alternativa', middle, 'Quale alternativa posso confrontare?'),
        ('revisione', middle, 'Quali segnali dovrei annotare nel riesame?'),
        ('lezione', late, 'Come spiegheresti questa posizione a un principiante?'),
        ('esercizio', late, 'Che cosa dovrei osservare prima di decidere?'),
        ('domanda', games, 'Che ruolo ha il centro in questa posizione?'),
    ]
    seen = set()
    for offset, (name, positions, question) in enumerate(groups):
        count = 0
        for index in range(offset * 7, len(positions), max(1, len(positions) // 13)):
            board = positions[index]
            fen = board.fen()
            if fen in seen or board.is_game_over():
                continue
            seen.add(fen)
            yield name, fen, question, ('beginner', 'intermediate', 'advanced')[count % 3]
            count += 1
            if count == 6:
                break
        if count != 6:
            raise RuntimeError('INSUFFICIENT_CORPUS')


async def main(args):
    models = {name: Ollama(compact=name == 'compact', focused=args.focused) for name in ('m6', 'compact')}
    assert await models['m6'].availability() == 'ready'
    cases = list(corpus())
    assert len(cases) == 60
    for index, (category, fen, question, level) in enumerate(cases[:args.limit]):
        started = perf_counter()
        request = CoachRequest(packet=fixture(fen, revision=index), question=question, level=level)
        items = rank(understand(request.packet), question)
        preparation_ms = (perf_counter() - started) * 1000
        for name in (('m6', 'compact') if index % 2 == 0 else ('compact', 'm6')):
            if args.variant != 'both' and name != args.variant:
                continue
            sample = {'case': index, 'group': category, 'variant': name, 'prep_ms': preparation_ms,
                      'possible': sorted({item.category for item in items}), 'blocks': []}
            try:
                async for event in models[name].generate(request, items, []):
                    if event['kind'] == 'block':
                        sample['blocks'].append(event['block'])
                    else:
                        sample.update(event)
            except MODEL_ERRORS as error:
                sample.update(kind='fallback', reason=str(error) if isinstance(error, CoachError) else type(error).__name__)
            print(json.dumps(sample, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--limit', type=int, choices=range(1, 61), default=60)
    parser.add_argument('--variant', choices=['both', 'm6', 'compact'], default='both')
    parser.add_argument('--focused', action='store_true', help='Use M6.2 evidence shortlist instead of M6.1')
    asyncio.run(main(parser.parse_args()))
