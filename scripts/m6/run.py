#!/usr/bin/env python3
"""Unified checks. Independent mode is for offline source/build parity only."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
PRIVATE = ROOT / '.cache/m6'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--independent', action='store_true')
    parser.add_argument('--advisories', action='store_true', help='Query public package advisory databases')
    args = parser.parse_args()
    PRIVATE.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env['PATH'] = str(ROOT / '.toolchain/node/bin') + os.pathsep + env.get('PATH', '')
    env.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.cache/playwright'))
    python, npm = sys.executable, shutil.which('npm', path=env['PATH']) or 'npm'
    browser_env = {**env, 'SCACCHI_DATA_DIR': str(PRIVATE / 'browser-data')}
    checks = []

    def run(name, command, *, capability=False, timeout=240):
        with (PRIVATE / (name + '.log')).open('wb') as log:
            try:
                result = subprocess.run(command, cwd=ROOT, env=browser_env, stdout=log,
                                        stderr=subprocess.STDOUT, timeout=timeout)
                result_status = {0: 'PASS', 2: 'BLOCKED' if capability else 'FAIL'}.get(result.returncode, 'FAIL')
            except (OSError, subprocess.TimeoutExpired):
                result_status = 'BLOCKED'
        record(name, result_status)
        return result_status

    def record(name, result_status):
        checks.append({'name': name, 'status': result_status})
        print(name + ' ' + result_status, flush=True)

    run('catalog', [python, 'scripts/m5/catalog.py', '--check'])
    run('assets', ['node', 'scripts/m0/assets.mjs'])
    run('licenses', [python, 'scripts/m0/licenses.py'])
    run('dependency-integrity', [python, '-m', 'pip', 'check'])
    run('build', [npm, 'run', 'build'])
    run('node', [npm, 'test'])
    run('python', [python, '-m', 'pytest', '-q', 'tests/m0', 'tests/privacy',
                   *(f'tests/m{index}' for index in range(1, 7)), 'tests/m6_1'])
    run('privacy', [python, 'scripts/privacy/audit.py'])
    independent_ok = all(row['status'] == 'PASS' for row in checks)

    if args.independent:
        for name in ('browser-matrix', 'gemma-release-gate', 'dependency-advisories', 'release-gates'):
            record(name, 'SKIPPED')
    else:
        run('launcher-http', [python, 'scripts/m6/http_smoke.py'], capability=True)
        if run('browser-preflight', ['node', 'scripts/m1/browser-preflight.mjs'], capability=True) == 'PASS':
            for name in ('m1', 'm2', 'm3', 'm4', 'm5'):
                run('browser-' + name, ['node', f'scripts/{name}/browser.mjs'])
        else:
            record('browser-matrix', 'BLOCKED')
        record('gemma-release-gate', 'NOT_VERIFIED')
        if args.advisories:
            run('python-advisories', [python, 'scripts/m6/python_audit.py'], capability=True)
            run('npm-advisories', [npm, 'audit', '--json', '--fetch-retries=0', '--fetch-timeout=8000'])
        else:
            record('dependency-advisories', 'SKIPPED')
        record('release-gates', 'NOT_VERIFIED')
    summary = {'steps': checks, 'independent': 'PASS' if independent_ok else 'FAIL', 'release': 'NOT_VERIFIED'}
    (PRIVATE / 'checks.json').write_text(json.dumps(summary, indent=2) + '\n')
    return 0 if args.independent and independent_ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
