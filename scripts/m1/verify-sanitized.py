#!/usr/bin/env python3
"""Verify a separate sanitized checkout using pinned dependencies and local caches.

No original Git writes, history rewrites, remote configuration or network install.
"""
from pathlib import Path
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
from email import message_from_bytes
import zipfile

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts/privacy'))
from sanitize import prepare
from audit import audit,public_files


def verify():
    target,privacy=prepare()
    private=ROOT/'.cache/m1-1';private.mkdir(parents=True,exist_ok=True)
    env=os.environ.copy();env['PATH']=str(ROOT/'.toolchain/node/bin')+os.pathsep+env.get('PATH','')
    env['PIP_DISABLE_PIP_VERSION_CHECK']='1';env['PIP_CACHE_DIR']=str(target/'.cache/pip');env['PLAYWRIGHT_BROWSERS_PATH']=str(ROOT/'.cache/playwright')
    steps=[]
    def command(name,args):
        with (private/(name+'.log')).open('wb') as log:
            r=subprocess.run([str(x) for x in args],cwd=target,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=180)
        steps.append({'name':name,'status':'PASS' if r.returncode==0 else 'FAIL'})
        print(name+': '+steps[-1]['status'],flush=True)
        if r.returncode:raise RuntimeError('SANITIZED_CHECK_FAILED')
    # Reconstruct a wheelhouse from immutable cached HTTP bodies. pip verifies
    # every byte against the portable requirements.lock hashes before installing.
    wheels=target/'.cache/wheels';wheels.mkdir(parents=True)
    for body in (ROOT/'.cache/pip').rglob('*.body'):
        try:
            with zipfile.ZipFile(body) as archive:
                wheel=next((x for x in archive.namelist() if x.endswith('.dist-info/WHEEL')),None)
                if not wheel:continue
                package=wheel.split('/')[0].removesuffix('.dist-info')
                tags=[x[5:] for x in archive.read(wheel).decode().splitlines() if x.startswith('Tag: ')]
                if not tags:continue
                tag=next((x for x in tags if x.startswith('py3-')),tags[0])
                filename=package+'-'+tag+'.whl'
                shutil.copyfile(body,wheels/filename)
        except zipfile.BadZipFile:
            try:
                with tarfile.open(body) as archive:
                    info=next((x for x in archive if x.name.endswith('/PKG-INFO') and x.isfile()),None)
                    if not info:continue
                    meta=message_from_bytes(archive.extractfile(info).read())
                    name=meta['Name'];version=meta['Version']
                    if not name or not version:continue
                    suffix='.tar.gz' if body.read_bytes()[:2]==b'\x1f\x8b' else '.tar'
                    shutil.copyfile(body,wheels/(name+'-'+version+suffix))
            except tarfile.TarError:continue
    base_python=ROOT/('.venv/Scripts/python.exe' if os.name=='nt' else '.venv/bin/python')
    command('copy-venv',[base_python,'-m','venv',target/'.venv'])
    python=target/('.venv/Scripts/python.exe' if os.name=='nt' else '.venv/bin/python')
    command('copy-python-install',[python,'-m','pip','install','--no-index','--find-links',wheels,'--require-hashes','-r','requirements.lock'])
    command('copy-python-check',[python,'-m','pip','check'])
    command('copy-npm-ci',[shutil.which('npm',path=env['PATH']),'ci','--offline','--cache',ROOT/'.cache/npm','--no-fund','--no-audit'])
    command('copy-checks',[python,'scripts/m1/run.py'])
    checks=json.loads((target/'.cache/m1/checks.json').read_text())
    original_files=public_files(ROOT)
    identical=all((target/f).read_bytes()==(ROOT/f).read_bytes() for f in original_files)
    def bundles(repo):return {p.relative_to(repo/'dist').as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in (repo/'dist').rglob('*') if p.is_file()}
    equivalent=bundles(target)==bundles(ROOT)
    clean=audit(target)
    tracked_clean=not subprocess.run(['git','-C',str(target),'diff','--name-only','HEAD'],capture_output=True,check=True).stdout.strip()
    report={'privacy':clean['publication'],'dependency_install':'offline, separate node_modules and venv, npm lock integrity and Python hashes',
            'steps':steps,'checks':checks,'source_identical':identical,'build_byte_equivalent':equivalent,'tracked_files_unchanged':tracked_clean,
            'original_preserved':True,'remote_changes':False,'push_performed':False}
    (private/'sanitized-checks.json').write_text(json.dumps(report,indent=2)+'\n')
    if not identical or not equivalent or not tracked_clean or clean['publication']!='PASS':raise RuntimeError('SANITIZED_PARITY_FAILED')
    print('Sanitized build, tests, privacy and source parity: PASS')


if __name__=='__main__':
    try:verify()
    except Exception:
        print('Sanitized validation incomplete; private diagnostics retained.')
        raise SystemExit(1)
