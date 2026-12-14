#!/usr/bin/env python3
"""Run M0–M5 regression suites. Raw diagnostics stay in the private cache."""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
milestone = Path(__file__).parent.name
PRIVATE = ROOT/'.cache'/milestone
PRIVATE.mkdir(parents=True,exist_ok=True)
env = os.environ.copy()
env['PATH'] = str(ROOT/'.toolchain/node/bin')+os.pathsep+env.get('PATH','')
venv = ROOT/('.venv/Scripts/python.exe' if os.name=='nt' else '.venv/bin/python')
python = str(venv if venv.exists() else sys.executable)
steps = []
for name, command in [
    ('catalog',[python,'scripts/m5/catalog.py','--check']),
    ('assets',['node','scripts/m0/assets.mjs']),
    ('licenses',[python,'scripts/m0/licenses.py']),
    ('build',['npm','run','build']),
    ('python',[python,'-m','pytest','-q','tests/m0','tests/privacy','tests/m1','tests/m2','tests/m3','tests/m4','tests/m5']),
    ('node',['npm','test']),
    ('privacy',[python,'scripts/privacy/audit.py']),
]:
    with (PRIVATE/(name+'.log')).open('wb') as log:
        try:
            result = subprocess.run(command,cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=180)
            status = 'PASS' if result.returncode==0 else 'FAIL'
        except (OSError,subprocess.TimeoutExpired):
            status = 'BLOCKED'
    steps.append({'name':name,'status':status})
    print(name+': '+status,flush=True)
(PRIVATE/'checks.json').write_text(json.dumps({'steps':steps},indent=2)+'\n')
raise SystemExit(any(step['status']!='PASS' for step in steps))
