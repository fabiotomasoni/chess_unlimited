"""Exercise the unified launcher over loopback with isolated synthetic storage."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener

ROOT = Path(__file__).resolve().parents[2]


def smoke():
    with socket.socket() as probe:
        try:
            probe.bind(('127.0.0.1', 0))
        except OSError:
            return {'status': 'BLOCKED', 'reason': 'LOOPBACK_BIND'}
        port = probe.getsockname()[1]
    client = build_opener(ProxyHandler({}))
    origin = f'http://127.0.0.1:{port}'
    with TemporaryDirectory() as directory:
        env = os.environ | {'SCACCHI_DATA_DIR': directory}
        started = monotonic()
        child = subprocess.Popen([sys.executable, 'scripts/m6/launch.py', '--port', str(port)],
                                 cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            deadline = started + 10
            while child.poll() is None and monotonic() < deadline:
                try:
                    with client.open(origin + '/health', timeout=1) as response:
                        assert json.load(response)['status'] == 'ready'
                    break
                except (URLError, TimeoutError):
                    sleep(.025)
            else:
                raise RuntimeError('LAUNCH_NOT_READY')
            init_ms = (monotonic() - started) * 1000
            with client.open(origin + '/', timeout=3) as response:
                assert response.headers['Cross-Origin-Embedder-Policy'] == 'require-corp'
                assert b'id="root"' in response.read()
            with client.open(origin + '/api/v1/coach/preferences', timeout=3) as response:
                assert json.load(response)['remember'] is False
            assert (Path(directory) / 'memory.sqlite3').is_file()
            occupied = subprocess.run([sys.executable, 'scripts/m6/launch.py', '--port', str(port)],
                                      cwd=ROOT, env=env, capture_output=True, timeout=5)
            assert occupied.returncode == 2 and b'Porta locale occupata' in occupied.stderr
        finally:
            child.terminate()
            child.wait(timeout=10)
    with socket.socket() as check:
        assert check.connect_ex(('127.0.0.1', port)) != 0
    return {'status': 'PASS', 'ready_ms': init_ms, 'same_origin_build': True,
            'sqlite_initialized': True, 'occupied_port': 'PASS', 'shutdown': 'PASS'}


if __name__ == '__main__':
    result = smoke()
    print(json.dumps(result))
    raise SystemExit(0 if result['status'] == 'PASS' else 2)
