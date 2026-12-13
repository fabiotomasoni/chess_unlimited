"""Synthetic adversarial fixtures: no real user/device data is recorded."""
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import zipfile

SPEC = importlib.util.spec_from_file_location('privacy_gate', Path(__file__).resolve().parents[2] / 'scripts/privacy/audit.py')
gate = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(gate)


def command(repo, *args, data=None):
    env = os.environ.copy() | {'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_CONFIG_NOSYSTEM':'1',
        'GIT_AUTHOR_NAME':gate.NEUTRAL_NAME,'GIT_AUTHOR_EMAIL':gate.NEUTRAL_EMAIL,
        'GIT_COMMITTER_NAME':gate.NEUTRAL_NAME,'GIT_COMMITTER_EMAIL':gate.NEUTRAL_EMAIL,
        'GIT_AUTHOR_DATE':'2000-01-01T00:00:00+00:00','GIT_COMMITTER_DATE':'2000-01-01T00:00:00+00:00'}
    return subprocess.run(['git','-C',str(repo),*args],input=data,env=env,capture_output=True,check=True).stdout


def repository(tmp_path):
    command(tmp_path,'init','--initial-branch=main')
    for key,value in [('user.name',gate.NEUTRAL_NAME),('user.email',gate.NEUTRAL_EMAIL)]: command(tmp_path,'config',key,value)
    (tmp_path/'README.md').write_text('Portable source\n')
    (tmp_path/'.gitignore').write_text('.cache/\ndist/\n')
    command(tmp_path,'add','README.md','.gitignore');command(tmp_path,'commit','-m','chore: initial snapshot')
    return tmp_path


def leak():
    return '/'+ 'home' + '/synthetic-person/private-project'


def test_clean_neutral_history(tmp_path):
    result=gate.audit(repository(tmp_path))
    assert result['publication']=='PASS'


def test_staged_blob_checked_independently(tmp_path):
    repo=repository(tmp_path)
    (repo/'README.md').write_text(leak());command(repo,'add','README.md')
    (repo/'README.md').write_text('Safe working tree')
    result=gate.audit(repo)
    assert any(x['scope']=='index' for x in result['findings'])
    assert leak() not in json.dumps(result)


def test_untracked_files_and_build_source_maps(tmp_path):
    repo=repository(tmp_path)
    (repo/'note.md').write_text(leak())
    (repo/'dist').mkdir();(repo/'dist/app.js.map').write_text(json.dumps({'sources':[leak()]}))
    result=gate.audit(repo)
    assert {'worktree','artifact'} <= {x['scope'] for x in result['findings']}
    assert any(x['category']=='ABSOLUTE_SOURCE_MAP' for x in result['findings'])


def test_historical_and_unreachable_content(tmp_path):
    repo=repository(tmp_path)
    command(repo,'hash-object','-w','--stdin',data=leak().encode())
    result=gate.audit(repo)
    assert result['publication']=='BLOCKED'
    assert any(x.get('object')=='unattached-blob' for x in result['history_findings'])
    (repo/'README.md').write_text(leak());command(repo,'add','.');command(repo,'commit','-m','test: fixture')
    (repo/'README.md').write_text('safe');command(repo,'add','.');command(repo,'commit','-m','test: clean tree')
    assert any(x.get('commit') for x in gate.audit(repo)['history_findings'])


def test_commit_metadata_is_not_echoed(tmp_path):
    repo=repository(tmp_path)
    command(repo,'config','user.name','Synthetic Identity')
    result=gate.audit(repo,commit=True)
    assert any(x['category']=='NON_NEUTRAL_COMMIT_IDENTITY' for x in result['findings'])
    assert 'Synthetic Identity' not in json.dumps(result)


def test_system_metadata_and_unknown_binary_fail_closed(tmp_path):
    repo=repository(tmp_path)
    (repo/'.DS_Store').write_bytes(b'fixture')
    (repo/'picture.png').write_bytes(b'\x89PNG\xff')
    reasons={x['category'] for x in gate.audit(repo)['findings']}
    assert 'SYSTEM_METADATA_FILE' in reasons and 'UNREVIEWED_BINARY' in reasons


def test_archives_are_scanned_and_export_is_neutral(tmp_path):
    repo=repository(tmp_path)
    source=gate.export_source(repo)
    assert not gate.scan_archive(source,gate.Scanner(repo))
    with tarfile.open(source) as archive:
        assert all(m.uid==m.gid==m.mtime==0 and not m.pax_headers for m in archive)
    archive=repo/'.cache/leak.zip'
    with zipfile.ZipFile(archive,'w') as stream: stream.writestr('note.md',leak())
    result=gate.scan_archive(archive,gate.Scanner(repo))
    assert any(x['category']=='USER_DIRECTORY' for x in result)
    assert any(x['category']=='ZIP_METADATA' for x in result)
    assert leak() not in json.dumps(result)


def test_staged_metadata_file_is_rejected_even_when_deleted_in_worktree(tmp_path):
    repo=repository(tmp_path)
    metadata=repo/'.DS_Store';metadata.write_text('synthetic fixture')
    command(repo,'add','-f','.DS_Store');metadata.unlink()
    result=gate.audit(repo)
    assert any(x['scope']=='index' and x['category']=='PRIVATE_INDEX_FILE' for x in result['findings'])


def test_source_snapshot_without_git_includes_ci_workflow_in_audit(tmp_path):
    workflow=tmp_path/'.github/workflows/validate.yml'
    workflow.parent.mkdir(parents=True)
    workflow.write_text('name: portable-validation\n')
    assert Path('.github/workflows/validate.yml') in gate.public_files(tmp_path)
    workflow.write_text(leak())
    assert gate.audit(tmp_path)['current_tree']=='FAIL'


def test_contracts_in_source_snapshot_privacy_gate(tmp_path):
    contract=tmp_path/'contracts/evidence.json';contract.parent.mkdir()
    contract.write_text(leak())
    assert Path('contracts/evidence.json') in gate.public_files(tmp_path)
    assert gate.audit(tmp_path)['current_tree']=='FAIL'


def test_pgn_headers_are_checked_without_echoing_player_names(tmp_path):
    repo=repository(tmp_path)
    fixture=repo/'review.pgn'
    value='Unreviewed Fixture Player'
    fixture.write_text(f'[White "{value}"]\n[Black "Synthetic Black"]\n\n1. e4 *\n')
    command(repo,'add','review.pgn')
    result=gate.audit(repo)
    assert {finding['scope'] for finding in result['findings'] if finding['category']=='PGN_HEADER_REVIEW'}=={'worktree','index'}
    assert value not in str(result)
