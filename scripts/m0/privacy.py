#!/usr/bin/env python3
"""Audit publishable files; export source without Git/host/archive metadata.

No history rewriting, Git configuration changes or network publication.
"""
from __future__ import annotations

import argparse
import gzip
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import socket
import platform

from common import ROOT

PRIVATE_PARTS = {'.git', '.cache', '.toolchain', '.venv', 'node_modules', 'dist', '__pycache__',
                 '.pytest_cache', 'test-results', 'playwright-report', '__MACOSX'}
PRIVATE_NAMES = {'.DS_Store', 'Thumbs.db', '.env', '.env.local'}
FORBIDDEN_REPORT_KEYS = {'timestamp', 'generated_at', 'raw_run', 'user_agent', 'hostname', 'hardware',
                         'platform', 'machine', 'cpu_model', 'logical_cpus', 'ram_bytes', 'server',
                         'wall_start_ms', 'wall_end_ms', 'node_path', 'python_path', 'environment'}


def public_files():
    result = subprocess.run(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
                            cwd=ROOT, capture_output=True, check=True)
    files = []
    for raw in result.stdout.split(b'\0'):
        if not raw:
            continue
        relative = Path(os.fsdecode(raw))
        path = ROOT / relative
        if path.is_file() and relative not in files:
            files.append(relative)
    return sorted(files)


def report_keys(value, prefix=''):
    findings = []
    if isinstance(value, dict):
        for key, child in value.items():
            if key.lower() in FORBIDDEN_REPORT_KEYS:
                findings.append(prefix + key)
            findings += report_keys(child, prefix + key + '.')
    elif isinstance(value, list):
        for child in value:
            findings += report_keys(child, prefix)
    return findings


def audit() -> dict:
    findings = []
    absolute_patterns = [str(ROOT), str(Path.home())]
    # Kept in memory only, never printed or written to public artifacts.
    author_data = subprocess.run(['git', 'log', '--all', '--format=%an <%ae>%n%cn <%ce>'],
                                cwd=ROOT, capture_output=True, text=True, check=True).stdout
    identities = []
    for line in author_data.splitlines():
        match = re.match(r'(.+) <([^>]+)>$', line.strip())
        if match and line.strip() != 'Anonymous Contributor <anonymous@users.noreply.invalid>':
            identities.extend(value.casefold() for value in match.groups() if len(value) >= 5)
    host_identifiers = [socket.gethostname().casefold(), platform.platform().casefold()]
    for relative in public_files():
        path = ROOT / relative
        if any(part in PRIVATE_PARTS for part in relative.parts) or path.name in PRIVATE_NAMES or relative.parts[:2] == ('benchmarks', 'runs'):
            findings.append({'file': relative.as_posix(), 'reason': 'private or generated artifact is publishable'})
            continue
        if any(re.fullmatch(r'\d{8}T\d{6}Z-[a-f0-9]+', part) for part in relative.parts):
            findings.append({'file': relative.as_posix(), 'reason': 'execution identifier in public name'})
        if path.is_symlink():
            findings.append({'file': relative.as_posix(), 'reason': 'symlink may disclose external location'})
            continue
        data = path.read_bytes()
        if len(data) > 1024 * 1024:
            findings.append({'file': relative.as_posix(), 'reason': 'unexpected large public artifact'})
        try:
            text = data.decode('utf-8')
        except UnicodeDecodeError:
            # Only SVG/text source and manifests belong to this M0 public snapshot.
            findings.append({'file': relative.as_posix(), 'reason': 'unexpected binary or metadata-bearing file'})
            continue
        if any(pattern and pattern in text for pattern in absolute_patterns):
            findings.append({'file': relative.as_posix(), 'reason': 'personal absolute path'})
        if any(value in text.casefold() for value in identities):
            findings.append({'file': relative.as_posix(), 'reason': 'personal author name or email'})
        if any(len(value) >= 5 and value in text.casefold() for value in host_identifiers):
            findings.append({'file': relative.as_posix(), 'reason': 'device identifier'})
        if re.search(r'/(?:Users|home)/[A-Za-z0-9_.-]+/', text):
            findings.append({'file': relative.as_posix(), 'reason': 'home-directory path'})
        if relative.parts[:2] == ('benchmarks', 'reports') and path.suffix == '.json':
            for key in report_keys(json.loads(text)):
                findings.append({'file': relative.as_posix(), 'reason': 'private report field: ' + key})
    lock = ROOT / 'requirements.lock'
    if lock.exists() and not lock.read_text().startswith('# All published artifacts'):
        findings.append({'file': 'requirements.lock', 'reason': 'host-selected wheel hashes; normalize to all release artifacts'})
    history = subprocess.run(['git', 'log', '--all', '-p', '--format=%an%n%ae%n%cn%n%ce', '--max-count=100'],
                             cwd=ROOT, capture_output=True, text=True, check=True).stdout
    history_details = any(value in history for value in absolute_patterns) or bool(re.search(r'macOS-\d', history))
    author_metadata = any(line.strip() != 'Anonymous Contributor <anonymous@users.noreply.invalid>'
                          for line in author_data.splitlines() if line.strip())
    return {'current_tree': 'PASS' if not findings else 'FAIL', 'findings': findings,
            'history_requires_replacement_before_publication': history_details or author_metadata,
            'history_audit_scope': 'up to 100 commits for content; all commits for author identities',
            'note': 'A clean export excludes all Git history, remotes, authors, reflogs and file-system metadata. Original history is not changed.'}


def export_source() -> Path:
    result = audit()
    if result['findings']:
        raise RuntimeError('Privacy audit failed; export refused. Run privacy.py for file/reason list.')
    directory = ROOT / '.cache'
    directory.mkdir(exist_ok=True)
    target = directory / 'public-source.tar.gz'
    with target.open('wb') as raw:
        with gzip.GzipFile(fileobj=raw, filename='', mode='wb', mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode='w', format=tarfile.PAX_FORMAT) as archive:
                for relative in public_files():
                    payload = (ROOT / relative).read_bytes()
                    info = tarfile.TarInfo('ai-chess-coach/' + relative.as_posix())
                    info.size = len(payload)
                    info.mtime = 0
                    info.uid = info.gid = 0
                    info.uname = info.gname = ''
                    info.mode = 0o644
                    info.pax_headers = {}
                    archive.addfile(info, io.BytesIO(payload))
    print('Clean source export created; no Git history or host/archive metadata.')
    return target


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--export', action='store_true')
    args = parser.parse_args()
    result = audit()
    print(json.dumps(result, indent=2))
    if args.export and not result['findings']:
        export_source()
    raise SystemExit(1 if result['findings'] else 0)
