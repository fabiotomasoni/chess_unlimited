#!/usr/bin/env python3
"""Read-only inventory and local API probe. Never pulls or starts a model."""
from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import shutil
import sys
import time
import urllib.request

from common import MODEL, ROOT, command, hardware, now, write_json


def local_get(path: str):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open('http://127.0.0.1:11434' + path, timeout=5) as response:
        return json.load(response)


def model_files(hash_blobs: bool = False) -> dict:
    root = Path(os.environ.get('OLLAMA_MODELS', str(Path.home() / '.ollama/models')))
    manifest_path = root / 'manifests/registry.ollama.ai/library/gemma4/12b'
    if not manifest_path.is_file():
        return {'found': False, 'note': 'Not found in configured/default directory; API remains authoritative for custom installations.'}
    raw = manifest_path.read_bytes()
    manifest = json.loads(raw)
    refs = [manifest.get('config', {})] + manifest.get('layers', [])
    missing, mismatched, corrupt = [], [], []
    started = time.perf_counter()
    for item in refs:
        digest = item.get('digest', '')
        if not digest.startswith('sha256:') or len(digest) != 71:
            raise ValueError('Invalid blob reference in manifest')
        blob = root / 'blobs' / digest.replace(':', '-')
        if not blob.is_file():
            missing.append(digest)
        elif blob.stat().st_size != item['size']:
            mismatched.append(digest)
        elif hash_blobs:
            with blob.open('rb') as stream:
                actual = hashlib.file_digest(stream, 'sha256').hexdigest()
            if actual != digest.split(':')[1]:
                corrupt.append(digest)
    return {'found': True, 'manifest_sha256': hashlib.sha256(raw).hexdigest(),
            'references': len(refs), 'declared_bytes': sum(x.get('size', 0) for x in refs),
            'missing': missing, 'size_mismatch': mismatched, 'corrupt': corrupt,
            'hashes_checked': hash_blobs, 'check_duration_ms': (time.perf_counter() - started) * 1000}


def collect(hash_blobs: bool = False) -> dict:
    result = {'schema_version': 1, 'timestamp': now(), 'hardware': hardware(), 'tools': {}, 'packages': {},
              'virtualenv': sys.prefix != sys.base_prefix}
    receipt = ROOT / '.cache/toolchain.json'
    selected = json.loads(receipt.read_text()) if receipt.exists() else {}
    for name in ['node', 'npm', 'git', 'ollama']:
        path = selected.get(name) if name == 'node' else None
        path = path or shutil.which(name)
        if name == 'npm' and selected.get('node'):
            candidate = Path(selected['node']).parent / 'npm'
            path = str(candidate) if candidate.exists() else path
        result['tools'][name] = {'found': bool(path), 'path': path}
        if path:
            result['tools'][name]['version_check'] = command([str(path), '--version'])
    result['tools']['python'] = {'path': sys.executable, 'version_check': command([sys.executable, '--version'])}
    import sqlite3
    with sqlite3.connect(':memory:') as db:
        db.execute('create table probe (id integer primary key, value text not null)')
        db.execute('insert into probe(value) values (?)', ('m0',))
        assert db.execute('select value from probe').fetchone()[0] == 'm0'
    result['sqlite'] = {'version': sqlite3.sqlite_version, 'transaction_probe': 'PASS'}
    for name in ['fastapi', 'uvicorn', 'pydantic', 'httpx', 'chess', 'jsonschema', 'pytest']:
        try:
            result['packages'][name] = importlib.metadata.version(name)
        except importlib.metadata.PackageNotFoundError:
            result['packages'][name] = None
    try:
        result['model_files'] = model_files(hash_blobs)
    except Exception as error:
        result['model_files'] = {'error': f'{type(error).__name__}: {error}'}
    for key, path in [('ollama_version', '/api/version'), ('ollama_tags', '/api/tags'), ('ollama_resident', '/api/ps')]:
        try:
            result[key] = {'ok': True, 'data': local_get(path)}
        except Exception as error:
            result[key] = {'ok': False, 'error': f'{type(error).__name__}: {error}'}
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'benchmarks/runs/preflight.json')
    parser.add_argument('--hash-blobs', action='store_true')
    args = parser.parse_args()
    data = collect(args.hash_blobs)
    write_json(args.output, data)
    print(json.dumps({'output': str(args.output), 'ollama_api': data['ollama_version']['ok'],
                      'node': data['tools']['node']['found'], 'sqlite': data['sqlite']}, indent=2))
