"""Benchmark real local inference through the application ASGI route."""
import argparse
import asyncio
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from time import perf_counter

import httpx
from fastapi import FastAPI

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / 'apps/backend/src')]
from chess_coach.api import configure_api
from chess_coach.coach import MODEL, Ollama
from chess_coach.storage import Storage
from scripts.m3.bench import CASES
from tests.m3.test_coach import fixture


async def measure(repetitions):
    model = Ollama()
    availability = await model.availability()
    report = {'availability': availability, 'model': MODEL,
              'method': 'Production ASGI route and real loopback Ollama, synthetic positions; ASGI buffers delivery', 'samples': []}
    if availability != 'ready':
        return report
    with TemporaryDirectory() as directory:
        app = FastAPI()
        app.include_router(configure_api(Storage(Path(directory) / 'synthetic.sqlite3'), model))
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://localhost') as client:
            for repeat in range(repetitions):
                for name, fen, question in CASES:
                    data = fixture(fen, revision=repeat)
                    data['context']['session_id'] = f'm6-{name}-{repeat}'
                    started = perf_counter()
                    response = await client.post('/api/v1/coach/jobs', json={
                        'packet': data, 'question': question if repeat % 2 else ''})
                    events = [json.loads(line) for line in response.text.splitlines()] if response.is_success else []
                    output = {event['kind']: event for event in events}
                    sample = {'case': name, 'question': bool(repeat % 2), 'http': response.status_code,
                              'elapsed_ms': (perf_counter() - started) * 1000,
                              'event_order': [event['kind'] for event in events]}
                    for event in ('deterministic', 'complete', 'fallback'):
                        if event in output:
                            sample[event] = {key: value for key, value in output[event].items() if key not in ('context', 'kind')}
                    sample['validated_blocks'] = [event['block'] for event in events if event['kind'] == 'block']
                    report['samples'].append(sample)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repetitions', type=int, choices=range(1, 11), default=2)
    print(json.dumps(asyncio.run(measure(parser.parse_args().repetitions)), ensure_ascii=False, indent=2))
