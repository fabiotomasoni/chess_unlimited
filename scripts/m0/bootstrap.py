#!/usr/bin/env python3
"""Project-local setup. No sudo, shell profile changes, Ollama pulls or services.

Run with the host's Python >=3.11. Exact Node version from .node-version;
existing compatible installations are preferred. First successful resolution
creates npm/Python locks; subsequent runs consume them without re-resolving.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / '.cache'


def run(args: list[str], env: dict[str, str], **kwargs) -> subprocess.CompletedProcess:
    print('+', ' '.join(map(str, args)), flush=True)
    return subprocess.run(args, cwd=ROOT, env=env, check=True, **kwargs)


def node_candidates() -> list[Path]:
    home = Path.home()
    candidates = [Path(p) for p in [shutil.which('node')] if p]
    candidates += [ROOT / '.toolchain/node/bin/node', Path('/opt/homebrew/bin/node'),
                   Path('/usr/local/bin/node'), Path('/opt/homebrew/opt/node/bin/node')]
    for pattern in ['.nvm/versions/node/*/bin/node', '.volta/tools/image/node/*/bin/node',
                    '.local/share/fnm/node-versions/*/installation/bin/node',
                    '.local/share/mise/installs/node/*/bin/node', '.asdf/installs/nodejs/*/bin/node']:
        candidates.extend(sorted(home.glob(pattern), reverse=True))
    candidates.extend(Path('/opt/homebrew/opt').glob('node@*/bin/node'))
    return list(dict.fromkeys(candidates))


def resolve_node(offline: bool) -> tuple[Path, str]:
    for candidate in node_candidates():
        if not candidate.is_file():
            continue
        try:
            version = subprocess.check_output([str(candidate), '--version'], text=True, timeout=5).strip()
            if version.startswith('v24.') and (candidate.parent / 'npm').exists():
                print('Reusing Node', candidate, version)
                return candidate.resolve(), version
        except (OSError, subprocess.SubprocessError):
            continue
    if offline:
        raise RuntimeError('No compatible Node 24 with npm; downloads disabled.')
    system = {'Darwin': 'darwin', 'Linux': 'linux'}.get(platform.system())
    architecture = {'arm64': 'arm64', 'aarch64': 'arm64', 'x86_64': 'x64', 'AMD64': 'x64'}.get(platform.machine())
    if not system or not architecture:
        raise RuntimeError('Automatic archive installation unavailable; supply Node 24 with npm in PATH.')
    version = (ROOT / '.node-version').read_text().strip()
    distribution = f'node-v{version}-{system}-{architecture}'
    name = distribution + '.tar.gz'
    base = f'https://nodejs.org/dist/v{version}/'
    CACHE.mkdir(exist_ok=True)
    with urllib.request.urlopen(base + 'SHASUMS256.txt', timeout=60) as response:
        checksums = response.read().decode()
    expected = next(line.split()[0] for line in checksums.splitlines() if line.split()[-1] == name)
    archive = CACHE / name
    if not archive.exists() or hashlib.file_digest(archive.open('rb'), 'sha256').hexdigest() != expected:
        part = archive.with_suffix('.part')
        print('Downloading official Node archive', name, flush=True)
        with urllib.request.urlopen(base + name, timeout=120) as source, part.open('wb') as target:
            shutil.copyfileobj(source, target)
        if hashlib.file_digest(part.open('rb'), 'sha256').hexdigest() != expected:
            part.unlink()
            raise RuntimeError('Node checksum mismatch')
        part.replace(archive)
    target = ROOT / '.toolchain/node'
    target.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        with tarfile.open(archive) as tar:
            tar.extractall(tmp, filter='data')
        if target.exists():
            raise RuntimeError('Refusing to overwrite an existing, incompatible .toolchain/node')
        shutil.move(str(Path(tmp) / distribution), target)
    (CACHE / 'node-receipt.json').write_text(json.dumps({
        'version': version, 'url': base + name, 'sha256': expected,
        'verification': 'SHA-256 from official HTTPS SHASUMS256.txt; signature not independently checked',
    }, indent=2) + '\n')
    return target / 'bin/node', 'v' + version


def normalize_python_lock() -> None:
    """Publish all artifact hashes per pinned release, not the host-selected wheel.

    Retains version pinning while avoiding disclosure of the environment through
    a platform-specific wheel hash. The exact install receipt stays private.
    """
    lock = ROOT / 'requirements.lock'
    existing = lock.read_text()
    if existing.startswith('# All published artifacts'):
        print('Python lock already includes platform-neutral artifact sets.')
        return
    import re
    rows = []
    for line in existing.splitlines():
        match = re.match(r'^([A-Za-z0-9_.-]+)==([^\s]+)', line)
        if not match:
            continue
        name, version = match.groups()
        with urllib.request.urlopen(f'https://pypi.org/pypi/{name}/{version}/json', timeout=60) as response:
            metadata = json.load(response)
        hashes = sorted({item['digests']['sha256'] for item in metadata['urls'] if not item.get('yanked')})
        if not hashes:
            raise RuntimeError('No published artifact hashes for ' + name)
        rows.append(f'{name}=={version}' + ''.join(' \\\n    --hash=sha256:' + digest for digest in hashes))
    if not rows:
        raise RuntimeError('No pinned Python releases found')
    temporary = lock.with_suffix('.tmp')
    temporary.write_text('# All published artifacts for each pinned release; no host-selected wheel disclosure.\n' + '\n'.join(rows) + '\n')
    temporary.replace(lock)
    print('Python lock normalized without changing package versions.')


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true')
    parser.add_argument('--skip-browser', action='store_true')
    parser.add_argument('--normalize-lock', action='store_true', help='Only replace host-specific Python wheel hashes with all release hashes')
    args = parser.parse_args()
    if args.normalize_lock:
        normalize_python_lock()
        return 0
    CACHE.mkdir(exist_ok=True)
    CACHE.chmod(0o700)
    env = os.environ.copy()
    env.update(PIP_CACHE_DIR=str(CACHE / 'pip'), npm_config_cache=str(CACHE / 'npm'),
               PLAYWRIGHT_BROWSERS_PATH=str(CACHE / 'playwright'), PIP_DISABLE_PIP_VERSION_CHECK='1')
    node, version = resolve_node(args.offline)
    # Resolved Node may point into a version manager; npm lives beside it.
    env['PATH'] = str(node.parent) + os.pathsep + env.get('PATH', '')
    npm = shutil.which('npm', path=env['PATH'])
    if not npm:
        raise RuntimeError('npm not found beside selected Node')
    python = ROOT / '.venv/bin/python'
    if not python.exists():
        run([sys.executable, '-m', 'venv', str(ROOT / '.venv')], env)
    lock = ROOT / 'requirements.lock'
    if not lock.exists():
        if args.offline:
            raise RuntimeError('Python lock not generated yet; initial online resolution required')
        report = CACHE / 'pip-install.json'
        run([str(python), '-m', 'pip', 'install', '--dry-run', '--ignore-installed',
             '--report', str(report), '-r', 'requirements.in'], env)
        report_data = json.loads((CACHE / 'pip-install.json').read_text())
        rows = []
        for item in report_data['install']:
            meta = item['metadata']
            digest = item['download_info']['archive_info']['hashes']['sha256']
            rows.append(f"{meta['name']}=={meta['version']} --hash=sha256:{digest}")
        if not rows:
            raise RuntimeError('No install receipts: cannot create a trustworthy Python lock')
        lock.write_text('# Resolved on this host; includes transitive package hashes.\n' + '\n'.join(sorted(rows, key=str.lower)) + '\n')
        normalize_python_lock()
    cmd = [str(python), '-m', 'pip', 'install', '--require-hashes', '-r', str(lock)]
    if args.offline:
        cmd += ['--no-index']
    run(cmd, env)
    run([str(python), '-m', 'pip', 'check'], env)
    npm_args = [npm, 'ci' if (ROOT / 'package-lock.json').exists() else 'install', '--no-fund', '--no-audit']
    if args.offline:
        npm_args.append('--offline')
    run(npm_args, env)
    if not args.skip_browser:
        run([str(node), 'node_modules/@playwright/test/cli.js', 'install', 'chromium'], env)
    (CACHE / 'toolchain.json').write_text(json.dumps({
        'node': str(node), 'node_version': version,
        'npm_version': subprocess.check_output([npm, '--version'], env=env, text=True).strip(),
        'python': str(python), 'python_version': subprocess.check_output([str(python), '--version'], text=True).strip(),
        'platform': platform.platform(),
    }, indent=2) + '\n')
    print('Toolchain prepared. Next: python3 scripts/m0/run.py --full')
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f'BOOTSTRAP BLOCKED: {type(error).__name__}: {error}', file=sys.stderr)
        raise SystemExit(1)
