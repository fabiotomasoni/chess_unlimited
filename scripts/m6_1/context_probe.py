"""Probe real model context, including long question and synthetic history."""
import asyncio
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / 'apps/backend/src')]
from chess_coach.coach import CoachError, CoachRequest, MODEL_ERRORS, Ollama, compact_prompt, rank
from chess_coach.understanding import understand
from tests.m3.test_coach import fixture

CASES = [
    ('mate', '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1', 'Il tratto consente un matto in una mossa?'),
    ('pins', 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 6', 'Quali catture sono possibili?'),
    ('castle', 'r3k2r/ppp2ppp/2n5/3pp3/3PP3/2N5/PPP2PPP/R3K2R w KQkq - 0 1', 'Che cosa può fare il Bianco rispetto all’arrocco?'),
]


async def main():
    model = Ollama()
    for title, fen, query in CASES:
        request = CoachRequest(packet=fixture(fen), question=query + ' ' + 'Valuta anche il seguito. '*20,
                               history=['Questo è un esempio anonimizzato di domanda precedente. '*19,
                                        'Considera i fatti già confermati. '*29], level='advanced')
        items = rank(understand(request.packet), request.focused_question)
        prompt, allowed, budget, omitted, _, _ = compact_prompt(request, items, [])
        packed = {'input_bytes': len(prompt.encode()), 'question_chars': len(request.question), 'history': len(request.history),
                  'available': len(items), 'selected': len(allowed), 'omitted': omitted, 'budget': budget}
        result = {'case': title, **packed, 'support': [item.category for item in allowed.values()], 'blocks': []}
        try:
            async for event in model.generate(request, items, []):
                if event['kind'] == 'block':
                    result['blocks'].append(event['block'])
                else:
                    result.update(event)
        except MODEL_ERRORS as error:
            result.update(kind='fallback', reason=str(error) if isinstance(error, CoachError) else type(error).__name__)
        print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    asyncio.run(main())
