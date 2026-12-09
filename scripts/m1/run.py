#!/usr/bin/env python3
"""Run M1 checks locally, keeping environmental diagnostics private."""
from pathlib import Path
import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request

ROOT=Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser',action='store_true',help='Also run the full real browser suite')
args=parser.parse_args()
private=ROOT/'.cache/m1';private.mkdir(parents=True,exist_ok=True)
env=os.environ.copy();env['PATH']=str(ROOT/'.toolchain/node/bin')+os.pathsep+env.get('PATH','')
env['PLAYWRIGHT_BROWSERS_PATH']=str(ROOT/'.cache/playwright')
python=ROOT/('.venv/Scripts/python.exe' if os.name=='nt' else '.venv/bin/python')
if not python.exists(): python=Path(sys.executable)
steps=[]
def run(name,cmd,timeout=120):
    with (private/(name+'.log')).open('wb') as log:
        try: result=subprocess.run([str(x) for x in cmd],cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=timeout);ok=result.returncode==0
        except (OSError,subprocess.TimeoutExpired):ok=False
    status='PASS' if ok else 'FAIL'
    if name=='browser' and not ok:
        try:
            observed=json.loads((private/'browser/results.json').read_text())
            if any(row['status']=='BLOCKED' for row in observed['results']): status='BLOCKED'
        except (OSError,ValueError,KeyError): pass
    steps.append({'name':name,'status':status})
    print(name+': '+steps[-1]['status'],flush=True)
    return ok
run('python',[python,'-m','pytest','-q','tests/m0','tests/privacy','tests/m1'])
run('node',[shutil.which('node',path=env['PATH']),'--test','tests/m0/*.test.ts','tests/m1/*.test.ts'])
# Node expands test globs directly; no shell or personal environment dump.
run('build',[shutil.which('npm',path=env['PATH']),'run','build'])
run('assets',[shutil.which('node',path=env['PATH']),'scripts/m0/assets.mjs'])
run('licenses',[python,'scripts/m0/licenses.py'])
if args.browser and all(x['status']=='PASS' for x in steps):
    server=None
    try:
        sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
        with (private/'server.log').open('wb') as log:
            server=subprocess.Popen([str(python),'-m','uvicorn','chess_coach.app:app','--app-dir','apps/backend/src','--host','127.0.0.1','--port',str(port),'--no-access-log'],cwd=ROOT,env=env,stdout=log,stderr=log)
            base='http://127.0.0.1:'+str(port)
            for _ in range(50):
                try:
                    with urllib.request.urlopen(base+'/health',timeout=.5):break
                except OSError:
                    if server.poll() is not None:raise RuntimeError('LOCAL_SERVER_BLOCKED')
                    time.sleep(.1)
            run('browser',[shutil.which('node',path=env['PATH']),'scripts/m1/browser.mjs','--base',base],180)
    except (OSError,RuntimeError):steps.append({'name':'browser','status':'BLOCKED'})
    finally:
        if server:server.terminate();server.wait(timeout=10)
else:steps.append({'name':'browser','status':'NOT_RUN'})
(private/'checks.json').write_text(json.dumps({'steps':steps},indent=2)+'\n')
raise SystemExit(1 if any(x['status'] in {'FAIL','BLOCKED'} for x in steps) else 0)
