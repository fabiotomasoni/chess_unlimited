#!/usr/bin/env python3
"""Privacy gate for working tree, index, complete Git objects and artifacts.

Original history/config are read-only. Public output contains categories only.
"""
from __future__ import annotations

import argparse
import gzip
import io
import json
import os
from pathlib import Path
import platform
import re
import socket
import subprocess
import tarfile
import zipfile
import hashlib

ROOT = Path(__file__).resolve().parents[2]
NEUTRAL_NAME = 'Anonymous Contributor'
NEUTRAL_EMAIL = 'anonymous@users.noreply.invalid'
PRIVATE_PARTS = {'.git', '.cache', '.toolchain', '.venv', 'node_modules', 'dist', '__pycache__', '.pytest_cache', 'test-results', 'playwright-report', '__MACOSX', '.aws', '.ssh', '.codex', '.agents', '.idea', '.vscode'}
PRIVATE_NAMES = {'.DS_Store', 'Thumbs.db', '.env', '.env.local', '.npmrc', '.pypirc'}
FORBIDDEN_KEYS = {'timestamp', 'generated_at', 'raw_run', 'user_agent', 'hostname', 'hardware', 'platform', 'machine', 'cpu_model', 'logical_cpus', 'ram_bytes', 'server', 'wall_start_ms', 'wall_end_ms', 'node_path', 'python_path', 'environment'}


def database_path(path: Path) -> bool:
    return bool(re.search(r'\.(?:sqlite3?|db)(?:-(?:wal|shm|journal))?$', path.name, re.IGNORECASE))


def git(repo: Path, *args: str, data: bytes | None = None):
    return subprocess.run(['git', '-C', str(repo), *args], input=data, capture_output=True)


def public_files(repo: Path = ROOT):
    result = git(repo, 'ls-files', '-z', '--cached', '--others', '--exclude-standard')
    if result.returncode == 0:
        return sorted({Path(os.fsdecode(raw)) for raw in result.stdout.split(b'\0') if raw and (repo / os.fsdecode(raw)).is_file()})
    # A source archive intentionally has no Git directory.
    roots = {'apps', 'scripts', 'tests', 'docs', 'third_party', 'benchmarks', '.githooks', '.github', 'contracts', 'curriculum'}
    files = []
    for path in repo.rglob('*'):
        rel = path.relative_to(repo)
        if not path.is_file() or any(p in PRIVATE_PARTS for p in rel.parts):
            continue
        if rel.parts[:2] == ('benchmarks', 'runs') or rel.parts[:3] == ('apps', 'web', 'public') and 'engine' in rel.parts:
            continue
        if len(rel.parts) == 1 or rel.parts[0] in roots:
            files.append(rel)
    return sorted(files)


def report_keys(value, prefix=''):
    found = []
    if isinstance(value, dict):
        for key, child in value.items():
            if key.lower() in FORBIDDEN_KEYS:
                found.append(prefix + key)
            found += report_keys(child, prefix + key + '.')
    elif isinstance(value, list):
        for child in value:
            found += report_keys(child, prefix)
    return found


class Scanner:
    def __init__(self, repo: Path):
        self.repo = repo
        self.identities = set()
        authors = git(repo, 'log', '--all', '--format=%an%n%ae%n%cn%n%ce').stdout.decode(errors='replace')
        for item in authors.splitlines():
            if len(item.strip()) >= 5 and item not in {NEUTRAL_NAME, NEUTRAL_EMAIL}:
                self.identities.add(item.casefold())
        self.locations = [str(repo.resolve()), str(Path.home())]
        if len(Path.home().name)>=4: self.identities.add(Path.home().name.casefold())
        self.hosts = [socket.gethostname().casefold(), platform.platform().casefold()]

    def text(self, data: bytes) -> list[str]:
        try:
            text = data.decode('utf-8')
        except UnicodeDecodeError:
            return ['UNREVIEWED_BINARY']
        folded = text.casefold()
        found = set()
        if any(value and value in text for value in self.locations): found.add('PERSONAL_ABSOLUTE_PATH')
        if any(re.search(r'(?<![\w])'+re.escape(value)+r'(?![\w])',folded) for value in self.identities): found.add('PERSONAL_IDENTITY')
        if any(len(value) >= 5 and value in folded for value in self.hosts): found.add('DEVICE_IDENTIFIER')
        patterns = {
            'USER_DIRECTORY': r'/(?:Users|home)/[A-Za-z0-9_.-]+/|[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s]+',
            'ACTUAL_OS_VERSION': r'\bmacOS[ -]+\d+\.\d+(?:\.\d+)?',
            'PRIVATE_IP': r'\b(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b',
            'PRIVATE_KEY': r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',
            'TOKEN': r'\b(?:gh[pousr]_[A-Za-z0-9]{30,}|AKIA[A-Z0-9]{16}|sk-[A-Za-z0-9_-]{24,})\b',
        }
        for category, pattern in patterns.items():
            if re.search(pattern, text): found.add(category)
        return sorted(found)

    def safe_name(self, name: str) -> str:
        return '[redacted-name]' if self.text(name.encode()) else name


def file_metadata(path: Path) -> list[str]:
    if path.is_symlink(): return ['SYMLINK']
    if database_path(path): return ['PRIVATE_DATABASE_FILE']
    if path.name in PRIVATE_NAMES or path.name.startswith('.env') and path.name!='.env.example' or '__MACOSX' in path.parts: return ['SYSTEM_METADATA_FILE']
    if hasattr(os, 'listxattr'):
        try:
            if os.listxattr(path): return ['EXTENDED_FILE_METADATA']
        except OSError: return ['UNREADABLE_FILE_METADATA']
    if path.suffix.lower() in {'.png', '.jpg', '.jpeg', '.pdf', '.docx'}: return ['UNREVIEWED_METADATA_FORMAT']
    return []


def inspect_bytes(path: Path, data: bytes, scanner: Scanner) -> list[str]:
    if database_path(path) or data.startswith(b'SQLite format 3\0'): return ['PRIVATE_DATABASE_FILE']
    categories = scanner.text(data)
    if path.suffix.lower() == '.pgn':
        text = data.decode('utf-8', errors='replace')
        metadata = re.findall(r'^\s*\[(?:White|Black|Site|Annotator)\s+"([^"\n]*)"\]', text, re.M | re.I)
        neutral = {'?', '-', 'Synthetic White', 'Synthetic Black', 'Synthetic Study'}
        if any(value not in neutral for value in metadata):
            categories.append('PGN_HEADER_REVIEW')
    if path.suffix == '.wasm' and categories == ['UNREVIEWED_BINARY']:
        receipt = scanner.repo / 'third_party/stockfish.json'
        if receipt.exists():
            manifest = json.loads(receipt.read_text())
            if any(row['name'] == path.name and row['sha256'] == hashlib.sha256(data).hexdigest() for row in manifest.get('files', [])):
                return []  # Immutable upstream bytes; cannot encode this development environment.
    return categories


def scan_archive(path: Path, scanner: Scanner):
    findings = []
    try:
        if path.name.endswith(('.tar.gz', '.tgz', '.tar')):
            if path.name.endswith(('.gz', '.tgz')):
                header = path.read_bytes()[:10]
                if int.from_bytes(header[4:8], 'little') != 0 or header[3] & 8:
                    findings.append({'scope': 'archive', 'category': 'ARCHIVE_HEADER_METADATA'})
            with tarfile.open(path) as archive:
                for member in archive:
                    name = scanner.safe_name(member.name)
                    if member.uid or member.gid or member.uname or member.gname or member.mtime or member.pax_headers:
                        findings.append({'scope': 'archive', 'file': name, 'category': 'ARCHIVE_MEMBER_METADATA'})
                    if member.issym() or member.islnk() or member.name.startswith('/') or '..' in Path(member.name).parts:
                        findings.append({'scope': 'archive', 'file': name, 'category': 'UNSAFE_ARCHIVE_MEMBER'})
                    if member.isfile():
                        stream = archive.extractfile(member)
                        if any(p in PRIVATE_PARTS - {'dist'} for p in Path(member.name).parts) or Path(member.name).name in PRIVATE_NAMES:
                            findings.append({'scope': 'archive', 'file': name, 'category': 'PRIVATE_ARCHIVE_MEMBER'})
                        for category in inspect_bytes(Path(member.name), stream.read(), scanner): findings.append({'scope': 'archive', 'file': name, 'category': category})
        else:
            with zipfile.ZipFile(path) as archive:
                for member in archive.infolist():
                    if member.extra or member.comment or archive.comment or member.date_time != (1980, 1, 1, 0, 0, 0):
                        findings.append({'scope': 'archive', 'category': 'ZIP_METADATA'})
                    if member.filename.startswith('/') or '..' in Path(member.filename).parts or any(p in PRIVATE_PARTS for p in Path(member.filename).parts) or Path(member.filename).name in PRIVATE_NAMES:
                        findings.append({'scope':'archive','category':'PRIVATE_ARCHIVE_MEMBER'})
                    for category in inspect_bytes(Path(member.filename), archive.read(member), scanner):
                        findings.append({'scope': 'archive', 'file': scanner.safe_name(member.filename), 'category': category})
    except (OSError, tarfile.TarError, zipfile.BadZipFile):
        findings.append({'scope': 'archive', 'category': 'UNREADABLE_ARCHIVE'})
    return findings


def audit(repo: Path = ROOT, artifacts: list[Path] | None = None, commit: bool = False) -> dict:
    scanner = Scanner(repo)
    findings, history_findings = [], []
    objects = git(repo, 'cat-file', '--batch-all-objects', '--batch-check=%(objectname) %(objecttype)')
    commit_ids, blob_categories = {}, {}
    if (repo / '.git').exists() and objects.returncode != 0:
        history_findings.append({'scope':'history','category':'UNREADABLE_GIT_OBJECTS'})
    if objects.returncode == 0:
        for line in objects.stdout.decode().splitlines():
            sha, kind = line.split()
            data = git(repo, 'cat-file', kind, sha).stdout
            if kind == 'blob':
                categories = ['PRIVATE_DATABASE_FILE'] if data.startswith(b'SQLite format 3\0') else scanner.text(data)
                if categories: blob_categories[sha] = categories
            elif kind == 'tree':
                for entry in git(repo,'ls-tree','-r','-z',sha).stdout.split(b'\0'):
                    if not entry or b'\t' not in entry: continue
                    meta,name=entry.split(b'\t',1)
                    categories=scanner.text(name)
                    if Path(os.fsdecode(name)).name in PRIVATE_NAMES or database_path(Path(os.fsdecode(name))): categories.append('PRIVATE_HISTORICAL_FILE')
                    for category in categories: history_findings.append({'scope':'history','object':'tree','category':category})
            elif kind in {'commit', 'tag'}:
                label = f'C{len(commit_ids)+1:04d}'
                commit_ids[sha] = label
                categories = scanner.text(data)
                for header in data.split(b'\n\n', 1)[0].decode(errors='replace').splitlines():
                    if header.startswith(('author ', 'committer ', 'tagger ')):
                        if f'{NEUTRAL_NAME} <{NEUTRAL_EMAIL}>' not in header: categories.append('COMMIT_IDENTITY')
                        if not header.endswith('946684800 +0000'): categories.append('COMMIT_TIMESTAMP')
                    if header.startswith('gpgsig '): categories.append('PERSONAL_SIGNATURE')
                for category in sorted(set(categories)):
                    history_findings.append({'scope': 'history', 'commit': label, 'category': category})
        for sha, label in commit_ids.items():
            tree = git(repo, 'ls-tree', '-r', '-z', sha)
            for entry in tree.stdout.split(b'\0'):
                if not entry or b'\t' not in entry: continue
                meta, name = entry.split(b'\t', 1)
                blob = meta.split()[-1].decode()
                historical_name = Path(os.fsdecode(name))
                name_categories = scanner.text(name)
                if historical_name.name in PRIVATE_NAMES or database_path(historical_name) or any(p in PRIVATE_PARTS for p in historical_name.parts): name_categories.append('PRIVATE_HISTORICAL_FILE')
                if historical_name.suffix.lower() == '.pgn':
                    name_categories += inspect_bytes(historical_name, git(repo,'cat-file','blob',blob).stdout,scanner)
                if meta.split()[0] == b'120000': name_categories.append('HISTORICAL_SYMLINK')
                for category in name_categories: history_findings.append({'scope':'history','commit':label,'file':scanner.safe_name(os.fsdecode(name)),'category':category})
                for category in blob_categories.get(blob, []):
                    history_findings.append({'scope': 'history', 'commit': label, 'file': scanner.safe_name(os.fsdecode(name)), 'category': category})
        mapped = set()
        for sha in commit_ids:
            for entry in git(repo, 'ls-tree', '-r', '-z', sha).stdout.split(b'\0'):
                if entry and b'\t' in entry: mapped.add(entry.split(b'\t')[0].split()[-1].decode())
        for sha in set(blob_categories) - mapped:
            for category in blob_categories[sha]: history_findings.append({'scope': 'history', 'object': 'unattached-blob', 'category': category})
        reachable = {row.split(' ', 1)[0] for row in git(repo, 'rev-list', '--objects', '--all', '--reflog').stdout.decode().splitlines()}
        for sha, label in commit_ids.items():
            if sha not in reachable:
                history_findings.append({'scope': 'history', 'commit': label, 'category': 'UNREACHABLE_OBJECT_RETAINED'})
    refs = git(repo, 'for-each-ref', '--format=%(refname) %(objectname)').stdout.decode().splitlines()
    refs_summary = []
    for index, value in enumerate(refs):
        name, sha = value.split(' ', 1)
        for category in scanner.text(name.encode()): history_findings.append({'scope':'refs','ref':f'R{index+1:04d}','category':category})
        kind = 'tag' if name.startswith('refs/tags/') else 'remote' if name.startswith('refs/remotes/') else 'branch'
        refs_summary.append({'ref': f'R{index+1:04d}', 'kind': kind, 'target': commit_ids.get(sha, 'object')})
    reflog = git(repo, 'reflog', 'show', '--all', '--format=%gn <%ge> %gs').stdout
    for category in scanner.text(reflog): history_findings.append({'scope':'reflog','category':category})
    config = git(repo, 'config', '--local', '--list').stdout
    config_findings = scanner.text(config)
    for category in config_findings: history_findings.append({'scope':'local-config','category':category})
    for relative in public_files(repo):
        path = repo / relative
        categories = file_metadata(path)
        if any(part in PRIVATE_PARTS for part in relative.parts) or relative.parts[:2] == ('benchmarks', 'runs'):
            categories.append('PRIVATE_GENERATED_FILE')
        data = path.read_bytes()
        categories += inspect_bytes(relative, data, scanner)
        if relative.parts[:2] == ('benchmarks', 'reports') and path.suffix == '.json':
            if report_keys(json.loads(data)): categories.append('PRIVATE_REPORT_FIELDS')
        for category in sorted(set(categories)):
            findings.append({'scope': 'worktree', 'file': scanner.safe_name(relative.as_posix()), 'category': category})
    # Index contents can differ from the working tree; inspect staged blobs independently.
    staged = git(repo, 'ls-files', '--stage', '-z')
    for entry in staged.stdout.split(b'\0'):
        if not entry or b'\t' not in entry: continue
        meta, name = entry.split(b'\t', 1)
        sha = meta.split()[1].decode()
        relative = Path(os.fsdecode(name))
        categories = inspect_bytes(relative, git(repo, 'cat-file', 'blob', sha).stdout, scanner) + scanner.text(name)
        if relative.name in PRIVATE_NAMES or relative.name.startswith('.env') and relative.name!='.env.example' or any(part in PRIVATE_PARTS for part in relative.parts): categories.append('PRIVATE_INDEX_FILE')
        if meta.split()[0] == b'120000': categories.append('INDEX_SYMLINK')
        for category in categories:
            findings.append({'scope': 'index', 'file': scanner.safe_name(os.fsdecode(name)), 'category': category})
    # Inspect untracked build output and source maps explicitly, despite ignore rules.
    for artifact in artifacts if artifacts is not None else [repo / 'dist']:
        if not artifact.exists(): continue
        if artifact.is_file() and artifact.name.endswith(('.tar.gz', '.tgz', '.zip', '.tar')):
            findings += scan_archive(artifact, scanner); continue
        for file in artifact.rglob('*') if artifact.is_dir() else [artifact]:
            if not file.is_file(): continue
            name = scanner.safe_name(file.relative_to(artifact.parent).as_posix())
            categories = file_metadata(file) + inspect_bytes(file, file.read_bytes(), scanner)
            if file.suffix == '.map':
                try:
                    sm = json.loads(file.read_text())
                    if str(sm.get('sourceRoot', '')).startswith(('/', 'file:')) or any(str(x).startswith(('/', 'file:')) for x in sm.get('sources', [])):
                        categories.append('ABSOLUTE_SOURCE_MAP')
                except (ValueError, UnicodeDecodeError): categories.append('UNREADABLE_SOURCE_MAP')
            for category in sorted(set(categories)):
                findings.append({'scope': 'artifact', 'file': name, 'category': category})
    if commit:
        for key in ['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT']:
            ident = git(repo, 'var', key).stdout.decode(errors='replace')
            if not ident.startswith(f'{NEUTRAL_NAME} <{NEUTRAL_EMAIL}> '):
                findings.append({'scope': 'commit', 'category': 'NON_NEUTRAL_COMMIT_IDENTITY'})
            if not ident.strip().endswith('946684800 +0000'):
                findings.append({'scope':'commit','category':'NON_NEUTRAL_COMMIT_TIMESTAMP'})
    lock = repo / 'requirements.lock'
    if lock.exists() and not lock.read_text().startswith('# All published artifacts'):
        findings.append({'scope': 'lockfile', 'category': 'HOST_SELECTED_WHEEL'})
    return {'current_tree': 'PASS' if not findings else 'FAIL', 'findings': findings,
            'history_requires_replacement_before_publication': bool(history_findings),
            'history_audit_scope': 'all stored commit/tag/blob objects, including unreachable objects; index and all refs/reflogs',
            'history_findings': history_findings, 'refs': refs_summary,
            'publication': 'BLOCKED' if findings or history_findings else 'PASS',
            'note': 'No matched values, original object IDs, author values or private ref names are included. Original repository is unchanged.'}


def export_source(repo: Path = ROOT) -> Path:
    result = audit(repo)
    if result['findings']: raise RuntimeError('PRIVACY_GATE_FAILED')
    files = public_files(repo)
    target = repo / '.cache/public-source.tar.gz'
    target.parent.mkdir(exist_ok=True, mode=0o700)
    with target.open('wb') as stream, gzip.GzipFile(fileobj=stream, filename='', mode='wb', mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode='w', format=tarfile.PAX_FORMAT) as archive:
            for relative in files:
                data = (repo / relative).read_bytes()
                item = tarfile.TarInfo('ai-chess-coach/' + relative.as_posix())
                item.size = len(data); item.mtime = item.uid = item.gid = 0
                item.uname = item.gname = ''; item.mode = 0o755 if relative.parts[0] == '.githooks' else 0o644
                archive.addfile(item, io.BytesIO(data))
    checked = audit(repo, artifacts=[target])
    if any(x['scope'] == 'archive' for x in checked['findings']): raise RuntimeError('ARCHIVE_PRIVACY_GATE_FAILED')
    return target


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=ROOT)
    parser.add_argument('--strict', action='store_true')
    parser.add_argument('--commit', action='store_true')
    parser.add_argument('--export', action='store_true')
    args = parser.parse_args()
    try:
        result = audit(args.repo, commit=args.commit)
        print(json.dumps(result, indent=2))
        if args.export and not result['findings']: export_source(args.repo)
        code = 1 if result['findings'] or args.strict and result['history_requires_replacement_before_publication'] else 0
    except Exception:
        print(json.dumps({'current_tree':'BLOCKED','publication':'BLOCKED','reason':'PRIVACY_CHECK_NOT_COMPLETED'}))
        code = 1
    raise SystemExit(code)
