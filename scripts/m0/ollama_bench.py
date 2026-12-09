#!/usr/bin/env python3
"""Real Ollama probes for the exact approved model; no model download/fallback.

Output is benchmark data, not a validated coaching product. JSON Schema checks
structure/references; python-chess validates supplied PVs, never the LLM.
"""
from __future__ import annotations

import argparse
import http.client
import json
from pathlib import Path
import time

from common import MODEL, ROOT, ResourceSampler, append_json, now, write_json

HOST, PORT = '127.0.0.1', 11434
MAX_RESPONSE = 4 * 1024 * 1024


def api(path: str, payload=None, timeout: int = 300):
    connection = http.client.HTTPConnection(HOST, PORT, timeout=timeout)
    try:
        connection.request('GET' if payload is None else 'POST', path,
                           body=None if payload is None else json.dumps(payload),
                           headers={'Content-Type': 'application/json'})
        response = connection.getresponse()
        raw = response.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            raise RuntimeError('Response exceeds measurement safety limit')
        value = json.loads(raw)
        if response.status >= 400:
            raise RuntimeError(f'HTTP {response.status}: {str(value)[:500]}')
        return value
    finally:
        connection.close()


def validated_evidence(evidence_file: Path | None) -> dict:
    import chess
    if evidence_file and evidence_file.exists():
        records = [json.loads(line) for line in evidence_file.read_text().splitlines() if line.strip()]
        candidates = [r for r in records if r.get('ok') and r.get('position_id') == 'tactic' and r.get('final_lines')]
        if not candidates:
            raise ValueError('No real successful tactical Stockfish sample in evidence file')
        row = candidates[-1]
        pv = row['final_lines'][0]
        board = chess.Board(row['fen'])
        for uci in pv['pv']:
            move = chess.Move.from_uci(uci)
            if move not in board.legal_moves:
                raise ValueError('Illegal Stockfish evidence PV')
            board.push(move)
        return {'source': 'measured_stockfish', 'position_id': row['position_id'],
                'fen': row['fen'], 'pv': pv['pv'][:8], 'evaluation': pv['score'],
                'engine': row.get('engine_name'), 'depth': pv.get('depth')}
    fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'
    board = chess.Board(fen)
    move = chess.Move.from_uci('h5f7')
    assert board.is_valid() and move in board.legal_moves
    board.push(move)
    assert board.is_checkmate()
    return {'source': 'verified_rule_fact_not_engine_score', 'fen': fen, 'pv': ['h5f7'],
            'evaluation': {'kind': 'terminal_in_this_line', 'winner': 'white', 'checkmate': True}}


def request_payload(copies: int, config: dict, evidence: dict) -> tuple[dict, dict]:
    from jsonschema import Draft202012Validator
    ids = [f'e{i}' for i in range(copies)]
    schema = {'type': 'object', 'additionalProperties': False,
              'properties': {
                  'summary': {'type': 'string', 'minLength': 1, 'maxLength': 240},
                  'evidence_ids': {'type': 'array', 'minItems': 1, 'maxItems': 4,
                                   'items': {'type': 'string', 'enum': ids}},
                  'move_uci': {'type': 'string', 'enum': [evidence['pv'][0]]},
                  'scope': {'type': 'string', 'enum': ['line_verified', 'engine_estimate']}},
              'required': ['summary', 'evidence_ids', 'move_uci', 'scope']}
    Draft202012Validator.check_schema(schema)
    facts = [{'id': key, **evidence} for key in ids]
    messages = [
        {'role': 'system', 'content': 'Sei un istruttore di scacchi. Usa esclusivamente le evidenze fornite. '
         'Le copie delle evidenze servono a misurare il contesto e non sono prove indipendenti. '
         'Non calcolare mosse nuove. Rispondi in italiano con JSON conforme allo schema.'},
        {'role': 'user', 'content': json.dumps({'question': 'Spiega al principiante la mossa indicata e il limite delle prove.',
                                               'player_level': 'beginner', 'evidence': facts}, ensure_ascii=False)},
    ]
    return {'model': MODEL, 'messages': messages, 'stream': True, 'format': schema,
            'think': False, 'keep_alive': config['keep_alive'],
            'options': {key: config[key] for key in ['num_ctx', 'num_predict', 'temperature']}}, schema


def parse_chunk(raw: bytes) -> dict:
    if len(raw) > MAX_RESPONSE:
        raise ValueError('Oversized NDJSON line')
    value = json.loads(raw)
    if not isinstance(value, dict):
        raise ValueError('NDJSON item must be an object')
    if value.get('error'):
        raise RuntimeError(str(value['error']))
    return value


def sample(payload: dict, schema: dict, *, phase: str, copies: int, iteration: int,
           marker: Path | None = None, cancel: bool = False) -> dict:
    from jsonschema import Draft202012Validator
    started = time.perf_counter()
    row = {'timestamp': now(), 'wall_start_ms': time.time_ns() / 1e6,
           'phase': phase, 'model': MODEL, 'evidence_copies': copies, 'iteration': iteration,
           'stream': payload['stream'], 'num_ctx': payload['options']['num_ctx'],
           'num_predict': payload['options']['num_predict'],
           'prompt_chars': sum(len(m['content']) for m in payload['messages']),
           'schema_valid': None, 'ok': False, 'cancel_requested': cancel,
           'ttft_ms': None, 'first_activity_ms': None}
    connection = http.client.HTTPConnection(HOST, PORT, timeout=300)
    text_parts, final, total_bytes, chunks = [], None, 0, 0
    try:
        if marker:
            write_json(marker, {'wall_start_ms': row['wall_start_ms'], 'model': MODEL})
        connection.request('POST', '/api/chat', body=json.dumps(payload), headers={'Content-Type': 'application/json'})
        response = connection.getresponse()
        row['http_status'] = response.status
        if response.status >= 400:
            raise RuntimeError(f'HTTP {response.status}: {response.read(2000).decode(errors="replace")}')
        if payload['stream']:
            if 'ndjson' not in response.getheader('content-type', ''):
                raise ValueError('Streaming response is not NDJSON')
            while True:
                raw = response.readline(MAX_RESPONSE + 1)
                if not raw:
                    break
                total_bytes += len(raw)
                if total_bytes > MAX_RESPONSE:
                    raise ValueError('Stream too large')
                item = parse_chunk(raw)
                if item.get('model') and item['model'] != MODEL:
                    raise ValueError('Server returned an unexpected model')
                chunks += 1
                message = item.get('message', {})
                content = message.get('content', '')
                if (content or message.get('thinking')) and row['first_activity_ms'] is None:
                    row['first_activity_ms'] = (time.perf_counter() - started) * 1000
                if content:
                    if row['ttft_ms'] is None:
                        row['ttft_ms'] = (time.perf_counter() - started) * 1000
                    text_parts.append(content)
                    if cancel:
                        row['client_close_ms'] = (time.perf_counter() - started) * 1000
                        row['ok'] = True
                        row['server_compute_released'] = 'not_proven_by_client_close'
                        break
                if item.get('done'):
                    final = item
                    break
        else:
            raw = response.read(MAX_RESPONSE + 1)
            final = parse_chunk(raw)
            text_parts = [final.get('message', {}).get('content', '')]
        if not cancel:
            if not final or final.get('done') is not True:
                raise ValueError('Truncated response: missing done=true')
            value = json.loads(''.join(text_parts))
            Draft202012Validator(schema).validate(value)
            row['schema_valid'] = True
            row['response'] = value
            row['ok'] = True
        elif row['ttft_ms'] is None:
            raise ValueError('No content observed before cancellation')
        if final:
            if final.get('model') and final['model'] != MODEL:
                raise ValueError('Server returned an unexpected model')
            row['reported_model'] = final.get('model')
            for key in ['total_duration', 'load_duration', 'prompt_eval_count', 'prompt_eval_duration', 'eval_count', 'eval_duration', 'done_reason']:
                row[key] = final.get(key)
            for source, target in [('load_duration', 'load_ms'), ('prompt_eval_duration', 'prompt_eval_ms'), ('eval_duration', 'generation_ms')]:
                row[target] = final.get(source) / 1e6 if isinstance(final.get(source), (float, int)) else None
            duration, tokens = final.get('eval_duration'), final.get('eval_count')
            row['tokens_per_s'] = tokens / (duration / 1e9) if duration and tokens is not None else None
    except Exception as error:
        row['error'] = f'{type(error).__name__}: {error}'
        row['schema_valid'] = False if final else None
    finally:
        connection.close()
        row.update(wall_end_ms=time.time_ns() / 1e6, total_ms=(time.perf_counter() - started) * 1000,
                   received_chunks=chunks, received_bytes=total_bytes)
    return row


def ensure_model() -> dict:
    version = api('/api/version', timeout=5)
    tags = api('/api/tags', timeout=5)
    match = next((x for x in tags.get('models', []) if x.get('name') == MODEL or x.get('model') == MODEL), None)
    if not match:
        raise RuntimeError(f'Exact model {MODEL} missing. No pull or substitution performed.')
    show = api('/api/show', {'model': MODEL}, timeout=30)
    return {'version': version, 'model': MODEL, 'digest': match.get('digest'),
            'size': match.get('size'), 'details': show.get('details'),
            'license': show.get('license'), 'capabilities': show.get('capabilities')}


def unload() -> bool:
    api('/api/generate', {'model': MODEL, 'keep_alive': 0, 'stream': False}, timeout=30)
    deadline = time.perf_counter() + 15
    while time.perf_counter() < deadline:
        residents = api('/api/ps', timeout=5).get('models', [])
        if not any(x.get('name') == MODEL or x.get('model') == MODEL for x in residents):
            return True
        time.sleep(.25)
    return False


def error_probe() -> dict:
    connection = http.client.HTTPConnection(HOST, PORT, timeout=10)
    try:
        connection.request('POST', '/api/chat', json.dumps({'model': MODEL, 'messages': 'invalid-array'}), {'Content-Type': 'application/json'})
        response = connection.getresponse()
        raw = response.read(4000).decode(errors='replace')
        return {'test': 'invalid_request', 'status': response.status, 'ok': 400 <= response.status < 500,
                'response': raw}
    finally:
        connection.close()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir', type=Path, required=True)
    parser.add_argument('--iterations', type=int, default=5)
    parser.add_argument('--single', action='store_true')
    parser.add_argument('--phase', default='warm')
    parser.add_argument('--copies', type=int, default=16)
    parser.add_argument('--num-predict', type=int)
    parser.add_argument('--marker', type=Path)
    parser.add_argument('--evidence-file', type=Path)
    parser.add_argument('--window-seconds', type=float, default=0)
    args = parser.parse_args()
    if args.iterations < 1 or args.copies < 1:
        parser.error('iterations and copies must be positive')
    output = args.output_dir
    output.mkdir(parents=True, exist_ok=True)
    config = json.loads((ROOT / 'benchmarks/config.json').read_text())
    assert config['model'] == MODEL
    settings = config['gemma'].copy()
    if args.num_predict:
        settings['num_predict'] = args.num_predict
    try:
        details = ensure_model()
        write_json(output / 'ollama-model.json', details)
        evidence = validated_evidence(args.evidence_file)
        write_json(output / 'input-evidence.json', evidence)
    except Exception as error:
        write_json(output / 'ollama-blocked.json', {'timestamp': now(), 'error': f'{type(error).__name__}: {error}'})
        print(f'Ollama benchmark blocked: {error}', flush=True)
        return 2
    samples_file = output / 'gemma.jsonl'
    rows = []

    def measure(phase, copies, iteration, **kwargs):
        payload, schema = request_payload(copies, settings, evidence)
        if kwargs.pop('nonstream', False):
            payload['stream'] = False
        row = sample(payload, schema, phase=phase, copies=copies, iteration=iteration, **kwargs)
        try:
            row['resident_after_request'] = [item for item in api('/api/ps', timeout=5).get('models', [])
                                             if item.get('name') == MODEL or item.get('model') == MODEL]
        except Exception as error:
            row['resident_after_request_unavailable'] = f'{type(error).__name__}: {error}'
        rows.append(row)
        append_json(samples_file, row)
        print(json.dumps({key: row.get(key) for key in ['phase', 'evidence_copies', 'iteration', 'ok', 'total_ms', 'ttft_ms', 'tokens_per_s', 'error']}), flush=True)
        return row

    with ResourceSampler(output / 'resources.jsonl'):
        if args.single:
            deadline = time.perf_counter() + args.window_seconds
            index = 0
            while index < args.iterations or time.perf_counter() < deadline:
                measure(args.phase, args.copies, index, marker=args.marker if index == 0 else None)
                index += 1
                if not rows[-1]['ok']:
                    break
        else:
            for iteration in range(args.iterations):
                try:
                    cold = unload()
                    row = measure('cold' if cold else 'cold_unverified', 1, iteration)
                    row['cold_verified_before_request'] = cold
                    # Preserve the cold-condition observation as a separate event.
                    append_json(output / 'conditions.jsonl', {'phase': 'cold', 'iteration': iteration,
                                'not_resident_before_request': cold})
                except Exception as error:
                    append_json(output / 'conditions.jsonl', {'phase': 'cold', 'iteration': iteration,
                                'error': f'{type(error).__name__}: {error}'})
            for copies in settings['evidence_copies']:
                measure('warmup_excluded', copies, -1)
                for iteration in range(args.iterations):
                    measure('warm', copies, iteration)
            measure('nonstream_schema', 1, 0, nonstream=True)
            measure('cancel_client', 1, 0, cancel=True)
            measure('after_cancel', 1, 0)
            try:
                probe = error_probe()
            except Exception as error:
                probe = {'ok': False, 'error': f'{type(error).__name__}: {error}'}
            write_json(output / 'error-probe.json', probe)
    conditions = [json.loads(line) for line in (output / 'conditions.jsonl').read_text().splitlines()] if (output / 'conditions.jsonl').exists() else []
    cold_ok = args.single or (len(conditions) == args.iterations and all(row.get('not_resident_before_request') is True for row in conditions))
    error_ok = args.single or json.loads((output / 'error-probe.json').read_text()).get('ok') is True
    ok = bool(rows) and all(row['ok'] for row in rows) and cold_ok and error_ok
    write_json(output / 'ollama-outcome.json', {'ok': ok, 'samples': len(rows),
               'failed_samples': sum(not x['ok'] for x in rows),
               'scope': 'Schema/references and input PV legality; no verification of arbitrary natural-language semantics.'})
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
