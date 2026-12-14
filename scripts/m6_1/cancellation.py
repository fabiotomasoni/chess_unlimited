"""Measure supersession with two real requests and report Ollama residency."""
import argparse
import asyncio
import json
from pathlib import Path
import sys
from time import perf_counter
from uuid import uuid4

import httpx

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / 'apps/backend/src')]
from chess_coach.coach import MODEL, Ollama
from scripts.m3.bench import CASES
from tests.m3.test_coach import fixture


async def run(port):
    old_feedback = asyncio.Event()
    session = 'm6-cancel-' + uuid4().hex
    async with httpx.AsyncClient(base_url=f'http://127.0.0.1:{port}', timeout=45, trust_env=False) as client:
        async def job(index, automatic):
            _, fen, question = CASES[index]
            packet = fixture(fen, revision=index)
            packet['context']['session_id'] = session
            events = {}
            async with client.stream('POST', '/api/v1/coach/jobs', json={
                'packet': packet, 'question': '' if automatic else question,
            }) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    event = json.loads(line)
                    events.setdefault(event['kind'], perf_counter())
                    if event['kind'] == 'deterministic' and automatic:
                        old_feedback.set()
            return events, perf_counter()

        old = asyncio.create_task(job(0, True))
        await asyncio.wait_for(old_feedback.wait(), timeout=5)
        # Allow the automatic request to enter generation before superseding it.
        await asyncio.sleep(.35)
        started = perf_counter()
        new = asyncio.create_task(job(3, False))
        previous, closed = await old
        current, _ = await new
    async with Ollama().client() as local:
        response = await local.get('/api/ps')
        loaded = any(row.get('name') == MODEL for row in response.json().get('models', []))
    return {'previous_events': sorted(previous), 'replacement_events': sorted(current),
            'previous_close_after_replacement_ms': (closed-started)*1000,
            'replacement_first_validated_ms': (current['block']-started)*1000 if 'block' in current else None,
            'model_still_loaded': loaded}


if __name__ == '__main__':
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument('--port', type=int, default=18770)
    print(json.dumps(asyncio.run(run(arguments.parse_args().port)), indent=2))
