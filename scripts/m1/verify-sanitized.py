#!/usr/bin/env python3
"""Verify a separate sanitized checkout using pinned dependencies and local caches.

No original Git writes, history rewrites, remote configuration or network install.
"""
from pathlib import Path
import argparse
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
from audit import audit,export_source,public_files


def verify(milestone="m1", candidate=None):
    commit_snapshot = milestone == 'm1'
    target,privacy=prepare(commit_snapshot=commit_snapshot)
    private=ROOT/(f'.cache/{candidate or milestone}' if milestone!='m1' else '.cache/m1-1');private.mkdir(parents=True,exist_ok=True)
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
    command('copy-checks',[python,f'scripts/{milestone}/run.py',*(['--independent'] if milestone == 'm6' else [])])
    checks=json.loads((target/f'.cache/{milestone}/checks.json').read_text())
    original_files=public_files(ROOT)
    identical=public_files(target)==original_files and all((target/f).read_bytes()==(ROOT/f).read_bytes() for f in original_files)
    def bundles(repo):return {p.relative_to(repo/'dist').as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in (repo/'dist').rglob('*') if p.is_file()}
    equivalent=bundles(target)==bundles(ROOT)
    clean=audit(target)
    comparison = ['HEAD'] if commit_snapshot else []
    tracked_clean=not subprocess.run(['git','-C',str(target),'diff','--name-only',*comparison],capture_output=True,check=True).stdout.strip()
    if not commit_snapshot:
        archive = export_source(target)
        archive_audit = audit(target, artifacts=[target/'dist', archive])
        if archive_audit['publication'] != 'PASS':
            raise RuntimeError('SANITIZED_ARCHIVE_PRIVACY_FAILED')
        steps.append({'name':'copy-source-archive','status':'PASS'})
    report={'privacy':clean['publication'],'dependency_install':'offline, separate node_modules and venv, npm lock integrity and Python hashes',
            'steps':steps,'checks':checks,'source_identical':identical,'build_byte_equivalent':equivalent,'tracked_files_unchanged':tracked_clean,
            'copy_commit_count':privacy['copy_commit_count'],'original_preserved':True,'remote_changes':False,'push_performed':False}
    (private/'sanitized-checks.json').write_text(json.dumps(report,indent=2)+'\n')
    if not identical or not equivalent or not tracked_clean or clean['publication']!='PASS':raise RuntimeError('SANITIZED_PARITY_FAILED')
    print('Sanitized build, tests, privacy and source parity: PASS')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--milestone',choices=['m1','m2','m3','m4','m5','m6'],default='m1');parser.add_argument('--candidate', choices=['m6-1','m6-2']);args=parser.parse_args()
    if args.candidate and args.milestone != 'm6':parser.error('Candidate verification uses the M6 runner')
    try:verify(args.milestone, args.candidate)
    except Exception:
        print('Sanitized validation incomplete; private diagnostics retained.')
        raise SystemExit(1)
