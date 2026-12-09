#!/usr/bin/env python3
"""Execute M0 locally. Does not advance to M1 or download Gemma.

Bootstrap first: python3 scripts/m0/bootstrap.py
Then: python3 scripts/m0/run.py --full
"""
from __future__ import annotations

import argparse
import errno
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time
import uuid
import threading

from common import ROOT, ResourceSampler, now, write_json, protect_private_data
from preflight import collect, local_get


def main() -> int:
    protect_private_data()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--full', action='store_true', help='Run real engines, browser and concurrency probes')
    parser.add_argument('--iterations', type=int, default=5)
    parser.add_argument('--output-dir', type=Path)
    parser.add_argument('--hash-blobs', action='store_true')
    args = parser.parse_args()
    if args.iterations < 1:
        parser.error('iterations must be positive')
    run_id = time.strftime('%Y%m%dT%H%M%SZ', time.gmtime()) + '-' + uuid.uuid4().hex[:6]
    output = args.output_dir.resolve() if args.output_dir else ROOT / 'benchmarks/runs' / run_id
    output.mkdir(parents=True, exist_ok=False)
    env = os.environ.copy()
    env.update(PIP_CACHE_DIR=str(ROOT / '.cache/pip'), npm_config_cache=str(ROOT / '.cache/npm'),
               PLAYWRIGHT_BROWSERS_PATH=str(ROOT / '.cache/playwright'),
               PYTHONUNBUFFERED='1', M0_PYTHON=str(ROOT / '.venv/bin/python'))
    toolchain_path = ROOT / '.cache/toolchain.json'
    toolchain = json.loads(toolchain_path.read_text()) if toolchain_path.exists() else {}
    node = toolchain.get('node') or shutil.which('node')
    python = ROOT / '.venv/bin/python'
    if node:
        env['PATH'] = str(Path(node).parent) + os.pathsep + env.get('PATH', '')
    npm = shutil.which('npm', path=env.get('PATH'))
    steps = []
    server, ollama_server, server_log, ollama_log = None, None, None, None

    def step(name, command, timeout=1800):
        print(f'[{name}]', flush=True)
        started = time.perf_counter()
        log_path = output / (name + '.log')
        interrupted = False
        try:
            with log_path.open('w') as log:
                process = subprocess.Popen([str(x) for x in command], cwd=ROOT, env=env,
                                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                           text=True, bufsize=1)
                def tee():
                    count = 0
                    for line in process.stdout:
                        log.write(line); log.flush()
                        try:
                            value = json.loads(line)
                        except (json.JSONDecodeError, TypeError):
                            continue
                        if not isinstance(value, dict):
                            continue
                        if 'mode' in value and 'iteration' in value:
                            count += 1
                            if count == 1 or count % 15 == 0 or name != 'stockfish':
                                print(f"  {name}: campione {count}, {value.get('variant')}, {value.get('position')}, MultiPV {value.get('multipv')}, ok={value.get('ok')}", flush=True)
                        elif 'phase' in value and 'total_ms' in value:
                            print(f"  {name}: {value.get('phase')}, contesto {value.get('evidence_copies')}, iterazione {value.get('iteration')}, ok={value.get('ok')}", flush=True)
                reader = threading.Thread(target=tee, daemon=True)
                reader.start()
                try:
                    code = process.wait(timeout=timeout)
                except (subprocess.TimeoutExpired, KeyboardInterrupt) as error:
                    interrupted = isinstance(error, KeyboardInterrupt)
                    process.terminate()
                    try:
                        process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        process.kill(); process.wait()
                    code = 130 if interrupted else 124
                reader.join(timeout=5)
            data = {'name': name, 'exit_code': code, 'ok': code == 0,
                    'duration_ms': (time.perf_counter() - started) * 1000, 'log': str(log_path.relative_to(output))}
            if interrupted:
                data['interrupted_by_user'] = True
        except Exception as error:
            data = {'name': name, 'ok': False, 'error': f'{type(error).__name__}: {error}'}
        steps.append(data)
        write_json(output / 'steps.json', steps)
        print(json.dumps(data), flush=True)
        if interrupted:
            raise KeyboardInterrupt
        return data['ok']

    try:
        # Always collect a truthful baseline even if setup is blocked.
        baseline = collect(args.hash_blobs or args.full)
        write_json(output / 'preflight-session.json', baseline)
        if not args.full:
            return 0
        if not node or not npm or not python.exists() or not (ROOT / 'package-lock.json').exists() or not (ROOT / 'requirements.lock').exists():
            write_json(output / 'blocked.json', {'reason': 'Toolchain/locks missing; run python3 scripts/m0/bootstrap.py in the Mac Terminal.',
                                                'timestamp': now()})
            return 2
        if not step('preflight-venv', [python, ROOT / 'scripts/m0/preflight.py', '--output', output / 'preflight.json']):
            return 2
        if not step('portable-python-lock', [python, ROOT / 'scripts/m0/bootstrap.py', '--normalize-lock']):
            return 2
        if not step('python-tests', [python, '-m', 'pytest', '-q', 'tests/m0']):
            return 1
        if not step('node-tests', [npm, 'test']):
            return 1
        if not step('assets', [node, 'scripts/m0/assets.mjs']):
            return 1
        step('licenses', [python, 'scripts/m0/licenses.py'])
        if not step('build', [npm, 'run', 'build']):
            return 1
        # Start Ollama only on connection-refused; never retry around a permission
        # denial or take over/replace a running service. No model is downloaded.
        try:
            local_get('/api/version')
        except Exception as error:
            cause = getattr(error, 'reason', error)
            refused = getattr(cause, 'errno', None) == errno.ECONNREFUSED
            executable = shutil.which('ollama')
            if refused and executable:
                ollama_log = (output / 'ollama-service.log').open('w')
                service_env = env | {'OLLAMA_HOST': '127.0.0.1:11434', 'OLLAMA_NUM_PARALLEL': '1'}
                ollama_server = subprocess.Popen([executable, 'serve'], env=service_env,
                                                 stdout=ollama_log, stderr=subprocess.STDOUT)
                deadline = time.monotonic() + 30
                while time.monotonic() < deadline:
                    if ollama_server.poll() is not None:
                        break
                    try:
                        local_get('/api/version'); break
                    except Exception:
                        time.sleep(.25)
        # Reserve a free loopback port without disturbing an existing server.
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        server_log = (output / 'lab-server.log').open('w')
        server = subprocess.Popen([str(python), '-m', 'uvicorn', 'backend_probe:app', '--app-dir', str(ROOT / 'scripts/m0'),
                                  '--host', '127.0.0.1', '--port', str(port)], cwd=ROOT, env=env,
                                  stdout=server_log, stderr=subprocess.STDOUT)
        import urllib.request
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        deadline = time.monotonic() + 20
        while True:
            if server.poll() is not None:
                raise RuntimeError('Lab server exited; see lab-server.log')
            try:
                with opener.open(base + '/health', timeout=1) as response:
                    health = json.load(response)
                if health.get('milestone') == 'M0':
                    break
            except Exception:
                if time.monotonic() >= deadline:
                    raise TimeoutError('Lab server readiness timeout')
                time.sleep(.2)
        write_json(output / 'server.json', {'base': base, 'health': health, 'same_origin': True})
        with ResourceSampler(output / 'resources.jsonl'):
            smoke_gemma = step('gemma-smoke', [python, ROOT / 'scripts/m0/ollama_bench.py',
                               '--output-dir', output / 'gemma-smoke', '--single', '--iterations', '1',
                               '--phase', 'smoke_excluded', '--copies', '1'], timeout=600)
            smoke_stockfish = step('stockfish-smoke', [node, 'scripts/m0/browser.mjs', '--output-dir', output / 'stockfish-smoke',
                                   '--base', base, '--mode', 'smoke', '--iterations', '1'], timeout=300)
            if not smoke_gemma or not smoke_stockfish:
                return 1
            browser_ok = step('stockfish', [node, 'scripts/m0/browser.mjs', '--output-dir', output / 'stockfish',
                                          '--base', base, '--iterations', str(args.iterations)], timeout=3600)
            evidence = output / 'stockfish/stockfish.jsonl'
            gemma_command = [python, ROOT / 'scripts/m0/ollama_bench.py', '--output-dir', output / 'gemma',
                             '--iterations', str(args.iterations)]
            if evidence.exists():
                gemma_command += ['--evidence-file', evidence]
            gemma_ok = step('gemma', gemma_command, timeout=7200)
            if browser_ok and gemma_ok:
                step('concurrency', [node, 'scripts/m0/browser.mjs', '--output-dir', output / 'concurrency',
                                    '--base', base, '--mode', 'concurrent', '--iterations', str(args.iterations),
                                    '--evidence-file', evidence], timeout=7200)
            else:
                steps.append({'name': 'concurrency', 'ok': False, 'blocked': 'Both isolated probes must pass first'})
        return 0 if all(item['ok'] for item in steps) else 1
    except KeyboardInterrupt:
        write_json(output / 'interrupted.json', {'reason': 'manual_interrupt', 'not_an_engine_failure': True})
        print('Esecuzione interrotta: risultati parziali conservati.', flush=True)
        return 130
    except Exception as error:
        write_json(output / 'blocked.json', {'timestamp': now(), 'error': f'{type(error).__name__}: {error}'})
        print('M0 BLOCKED:', error, flush=True)
        return 2
    finally:
        for process in [server, ollama_server]:
            if process and process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill(); process.wait()
        for log in [server_log, ollama_log]:
            if log:
                log.close()
        write_json(output / 'steps.json', steps)
        # Reports are produced even for a blocked run; unavailable metrics remain null.
        from report import generate
        generate(output, publish=True)
        from privacy import audit, export_source
        audit_result = audit()
        if not audit_result['findings']:
            export_source()
        print('Report pubblico: benchmarks/reports/latest/report.md', flush=True)


if __name__ == '__main__':
    raise SystemExit(main())
