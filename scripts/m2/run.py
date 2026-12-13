#!/usr/bin/env python3
"""M2 regression runner. Diagnostics stay private; no host inventory is exported."""
from pathlib import Path
import argparse,json,os,shutil,subprocess,sys,socket,time,urllib.request
ROOT=Path(__file__).resolve().parents[2]
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--browser',action='store_true');p.add_argument('--base',default=None);args=p.parse_args()
private=ROOT/'.cache/m2';private.mkdir(parents=True,exist_ok=True)
env=os.environ.copy();env['PATH']=str(ROOT/'.toolchain/node/bin')+os.pathsep+env.get('PATH','');env.setdefault('PLAYWRIGHT_BROWSERS_PATH',str(ROOT/'.cache/playwright'))
python=ROOT/('.venv/Scripts/python.exe' if os.name=='nt' else '.venv/bin/python');python=python if python.exists() else Path(sys.executable)
steps=[]
def run(name,cmd,timeout=180):
    with (private/(name+'.log')).open('wb') as log:
        try:r=subprocess.run([str(x) for x in cmd],cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=timeout);ok=r.returncode==0
        except (OSError,subprocess.TimeoutExpired):ok=False
    status='PASS' if ok else 'FAIL'
    if name=='browser' and not ok:
        try:status=json.loads((private/'browser/results.json').read_text())['status']
        except (OSError,ValueError,KeyError):pass
    steps.append({'name':name,'status':status});print(name+': '+status,flush=True)
node=shutil.which('node',path=env['PATH']);npm=shutil.which('npm',path=env['PATH'])
run('assets',[node,'scripts/m0/assets.mjs'])
run('licenses',[python,'scripts/m0/licenses.py'])
# Server integration tests need a real build even in a fresh checkout.
run('build',[npm,'run','build'])
run('python',[python,'-m','pytest','-q','tests/m0','tests/privacy','tests/m1','tests/m2'])
run('node',[npm,'test'])
run('privacy',[python,'scripts/privacy/audit.py'])
if args.browser:
    server=None
    try:
        base=args.base
        if base is None:
            sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
            log=(private/'server.log').open('wb')
            server=subprocess.Popen([str(python),'-m','uvicorn','chess_coach.app:app','--app-dir','apps/backend/src','--host','127.0.0.1','--port',str(port),'--no-access-log'],cwd=ROOT,env=env,stdout=log,stderr=log)
            log.close();base='http://127.0.0.1:'+str(port)
            for _ in range(50):
                try:
                    with urllib.request.urlopen(base+'/health',timeout=.5):break
                except OSError:
                    if server.poll() is not None:raise RuntimeError('LOCAL_SERVER_BLOCKED')
                    time.sleep(.1)
        run('browser',[node,'scripts/m2/browser.mjs','--base',base],240)
    except (OSError,RuntimeError):steps.append({'name':'browser','status':'BLOCKED'})
    finally:
        if server:server.terminate();server.wait(timeout=10)
else:steps.append({'name':'browser','status':'NOT_RUN'})
(private/'checks.json').write_text(json.dumps({'steps':steps},indent=2)+'\n')
raise SystemExit(1 if any(x['status'] in {'FAIL','BLOCKED'} for x in steps) else 0)
