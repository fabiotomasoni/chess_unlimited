#!/usr/bin/env python3
"""Create a fresh, neutral, verified repository without changing the original."""
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from audit import ROOT, NEUTRAL_NAME, NEUTRAL_EMAIL, audit, public_files


def prepare(*, commit_snapshot: bool = True) -> tuple[Path, dict]:
    source = audit(ROOT)
    if source['findings']: raise RuntimeError('SOURCE_PRIVACY_GATE_FAILED')
    parent = ROOT / '.cache'
    parent.mkdir(exist_ok=True, mode=0o700)
    target = Path(tempfile.mkdtemp(prefix='sanitized-', dir=parent))
    for relative in public_files(ROOT):
        dest = target / relative
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes((ROOT / relative).read_bytes())
        dest.chmod(0o755 if relative.parts[0] == '.githooks' else 0o644)
        os.utime(dest, (0, 0))
    env = os.environ.copy() | {'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_CONFIG_NOSYSTEM': '1',
        'GIT_AUTHOR_NAME': NEUTRAL_NAME, 'GIT_AUTHOR_EMAIL': NEUTRAL_EMAIL,
        'GIT_COMMITTER_NAME': NEUTRAL_NAME, 'GIT_COMMITTER_EMAIL': NEUTRAL_EMAIL,
        'GIT_AUTHOR_DATE': '2000-01-01T00:00:00+00:00', 'GIT_COMMITTER_DATE': '2000-01-01T00:00:00+00:00'}
    def run(*args):
        result = subprocess.run(['git', '-C', str(target), *args], env=env, capture_output=True)
        if result.returncode: raise RuntimeError('SANITIZED_REPOSITORY_OPERATION_BLOCKED')
    run('init', '--initial-branch=main')
    for key, value in [('user.name', NEUTRAL_NAME), ('user.email', NEUTRAL_EMAIL), ('commit.gpgsign', 'false'), ('tag.gpgsign', 'false'), ('core.hooksPath', '.githooks')]:
        run('config', '--local', key, value)
    run('add', '--all')
    if commit_snapshot:
        # The hook performs its own strict staged/history audit.
        run('commit', '-m', 'chore: create sanitized source snapshot')
    clean = audit(target)
    if clean['publication'] != 'PASS': raise RuntimeError('SANITIZED_HISTORY_VERIFICATION_FAILED')
    (parent / 'sanitized-location.json').write_text(json.dumps({'directory': target.name}) + '\n')
    report = {'original_publication': source['publication'], 'original_preserved': True,
              'copy_publication': clean['publication'], 'copy_commit_count': int(commit_snapshot),
              'neutral_authorship': True, 'neutral_commit_time': commit_snapshot, 'remotes': 0,
              'history_rewritten': False, 'remote_modified': False, 'push_performed': False}
    return target, report


if __name__ == '__main__':
    try:
        _, report = prepare()
        print(json.dumps(report, indent=2))
    except Exception:
        print(json.dumps({'copy_publication': 'BLOCKED', 'reason': 'LOCAL_SANITIZATION_NOT_COMPLETED', 'original_preserved': True}))
        raise SystemExit(1)
