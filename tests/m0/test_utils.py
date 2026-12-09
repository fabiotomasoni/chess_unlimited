"""Deterministic tests. Fixtures here are never counted as engine benchmarks."""
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts/m0'))
from common import distribution, write_json, append_json, MODEL, ROOT
from ollama_bench import parse_chunk


class MeasurementTests(unittest.TestCase):
    def test_empty_is_unavailable_not_zero(self):
        value = distribution([])
        self.assertEqual(value['n'], 0)
        self.assertIsNone(value['median'])
        self.assertIsNone(value['p95'])

    def test_percentile_linear_interpolation(self):
        value = distribution([5, 1, 4, 2, 3])
        self.assertEqual(value['median'], 3)
        self.assertAlmostEqual(value['p95'], 4.8)
        self.assertEqual((value['min'], value['max'], value['n']), (1, 5, 5))

    def test_failures_are_not_imputed(self):
        value = distribution([None, True, float('nan'), float('inf'), 12])
        self.assertEqual(value['n'], 1)
        self.assertEqual(value['median'], 12)

    def test_single_sample_does_not_invent_variance(self):
        self.assertEqual(distribution([4])['p95'], 4)

    def test_json_is_finite_and_roundtrips(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'data.json'
            write_json(path, {'data': 'verificato', 'missing': None})
            self.assertEqual(json.loads(path.read_text())['missing'], None)
            with self.assertRaises(ValueError):
                write_json(path, {'bad': math.nan})

    def test_jsonl_keeps_failed_observations(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'data.jsonl'
            append_json(path, {'ok': False, 'error': 'permission denied'})
            append_json(path, {'ok': True, 'ttft_ms': 123})
            self.assertEqual(len(path.read_text().splitlines()), 2)

    def test_ndjson_errors_are_not_successful_chunks(self):
        with self.assertRaises(RuntimeError):
            parse_chunk(b'{"error":"missing model"}\n')
        with self.assertRaises(ValueError):
            parse_chunk(b'[]')
        with self.assertRaises(json.JSONDecodeError):
            parse_chunk(b'{"done":')
        self.assertEqual(parse_chunk(b'{"done":false,"message":{"content":"x"}}')['message']['content'], 'x')

    def test_exact_model_configuration(self):
        self.assertEqual(MODEL, 'gemma4:12b')
        config = json.loads((ROOT / 'benchmarks/config.json').read_text())
        self.assertEqual(config['model'], MODEL)
        self.assertGreaterEqual(config['iterations'], 5)


if __name__ == '__main__':
    unittest.main()
