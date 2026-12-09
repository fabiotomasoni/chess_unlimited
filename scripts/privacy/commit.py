#!/usr/bin/env python3
"""Neutral repository-scoped commit wrapper; fails on any publication leak."""
import os
import subprocess
import sys
from audit import ROOT, NEUTRAL_NAME, NEUTRAL_EMAIL, audit

env = os.environ.copy() | {'GIT_AUTHOR_NAME': NEUTRAL_NAME, 'GIT_AUTHOR_EMAIL': NEUTRAL_EMAIL,
                           'GIT_COMMITTER_NAME': NEUTRAL_NAME, 'GIT_COMMITTER_EMAIL': NEUTRAL_EMAIL,
                           'GIT_AUTHOR_DATE': '2000-01-01T00:00:00+00:00', 'GIT_COMMITTER_DATE': '2000-01-01T00:00:00+00:00'}
result = audit(ROOT)
if result['publication'] != 'PASS':
    print('COMMIT_BLOCKED_BY_PRIVACY_GATE')
    raise SystemExit(1)
raise SystemExit(subprocess.run(['git', '-c', 'core.hooksPath=.githooks', '-c', 'commit.gpgsign=false', 'commit', *sys.argv[1:]], cwd=ROOT, env=env).returncode)
