"""Measure real NDJSON delivery and cancellation against a local launcher."""
import argparse
import asyncio
import json
from time import perf_counter
from uuid import uuid4

import httpx

from gemma import fixture, CASES


async def run(port):
    origin = f'http://127.0.0.1:{port}'
    async with httpx.AsyncClient(base_url=origin, trust_env=False, timeout=45) as client:
        health = await client.get('/api/v1/coach/health')
        if health.json().get('gemma') != 'ready':
            return {'status': 'BLOCKED', 'reason': 'GEMMA_UNAVAILABLE'}

        async def request(index, stop_after_feedback=False):
            case, fen, question = CASES[index]
            packet = fixture(fen, revision=index)
            packet['context']['session_id'] = 'm6-http-' + uuid4().hex
            started = perf_counter()
            times = {}
            async with client.stream('POST', '/api/v1/coach/jobs',
                                     json={'packet': packet, 'question': question}) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    event = json.loads(line)
                    times.setdefault(event['kind'], (perf_counter() - started) * 1000)
                    if stop_after_feedback and event['kind'] == 'deterministic':
                        closed = perf_counter()
                        break
            return {'case': case, 'events_ms': times, 'closed_after_feedback': stop_after_feedback,
                    'client_close_ms': (perf_counter() - closed) * 1000 if stop_after_feedback else None}

        aborted = await request(2, True)
        tactical = await request(3)
        opening = await request(0)
        return {'status': 'PASS' if all('block' in row['events_ms'] and 'complete' in row['events_ms']
                                        for row in [tactical, opening]) else 'PARTIAL',
                'requests': [aborted, tactical, opening],
                'scope': 'HTTP client close, not device resources; timings exclude browser rendering'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8767)
    options = parser.parse_args()
    if not 1 <= options.port <= 65535:
        parser.error('Invalid port')
    result = asyncio.run(run(options.port))
    print(json.dumps(result, indent=2))
    raise SystemExit({'PASS': 0, 'PARTIAL': 1, 'BLOCKED': 2}[result['status']])
