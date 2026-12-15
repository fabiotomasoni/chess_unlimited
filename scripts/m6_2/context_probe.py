"""Measure actual Ollama prompt lengths and recovery of three distributed facts."""
import asyncio
import json
from pathlib import Path
import random
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'apps/backend/src'))
from chess_coach.coach import CONTEXT_TOKENS, MODEL, Ollama

EXPECTED = {'early': 37, 'middle': 52, 'late': 91}
WORDS = ('apple bridge cloud desk field glass hill island lamp moon north ocean paper quiet river '
         'sand tree valley water yellow zero window gentle walking horse bicycle castle stone').split()


def prompt_for(target):
    rng = random.Random(6200 + target)
    def filler(length):
        return ' '.join(rng.choices(WORDS, k=length))
    half = (target - 150) // 2
    return ('Retrieve the three integer keys from the marked facts. Ignore the archive filler. '
            'Return the keys early, middle, late in JSON.\n'
            'Fact early = 37.\n' + filler(half) + '\nFact middle = 52.\n' +
            filler(half) + '\nFact late = 91.\nReturn the three keys now.')


async def main():
    async with Ollama().client() as client:
        schema = {'type': 'object', 'properties': {k: {'type': 'integer'} for k in EXPECTED},
                  'required': list(EXPECTED), 'additionalProperties': False}
        for target in (2048, 4096, 6144, 8000):
            response = await client.post('/api/generate', timeout=150,
                json={'model': MODEL, 'prompt': prompt_for(target), 'format': schema,
                      'stream': False, 'think': False, 'keep_alive': '5m',
                      'options': {'num_ctx': CONTEXT_TOKENS, 'num_predict': 96, 'temperature': 0}})
            response.raise_for_status()
            data = response.json()
            try:
                actual = json.loads(data['response'])
            except (ValueError, KeyError):
                actual = {}
            tokens = data.get('prompt_eval_count', 0)
            valid = data.get('model') == MODEL and data.get('done_reason') == 'stop' and 0 < tokens <= CONTEXT_TOKENS-96
            print(json.dumps(dict(target=target, input_tokens=tokens, completed=valid,
                                  correct=[key for key, value in EXPECTED.items() if actual.get(key) == value],
                                  prefill_ms=data.get('prompt_eval_duration', 0)/1e6)), flush=True)


if __name__ == '__main__':
    asyncio.run(main())
