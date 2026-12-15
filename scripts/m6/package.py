#!/usr/bin/env python3
"""Build a deterministic local preliminary package from the verified neutral copy."""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
import tarfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts/privacy'))
from audit import audit, public_files

VERSION = '0.1.0-rc.1'


def sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def add(archive, name, size, stream):
    item = tarfile.TarInfo('scacchi-' + VERSION + '/' + name)
    item.size = size
    item.mode = 0o755 if name.startswith('.githooks/') else 0o644
    archive.addfile(item, stream)


def package(candidate=None):
    private = ROOT / '.cache' / (candidate or 'm6')
    checks = json.loads((private / 'sanitized-checks.json').read_text())
    if not all(checks[key] for key in ('source_identical', 'build_byte_equivalent', 'tracked_files_unchanged')):
        raise RuntimeError('SANITIZED_VERIFICATION_REQUIRED')
    name = json.loads((ROOT / '.cache/sanitized-location.json').read_text())['directory']
    if Path(name).name != name or not name.startswith('sanitized-'):
        raise RuntimeError('INVALID_COPY_REFERENCE')
    copy = ROOT / '.cache' / name
    public = set(public_files(copy))
    if public != set(public_files(ROOT)) or any(sha256(copy / path) != sha256(ROOT / path) for path in public):
        raise RuntimeError('SANITIZED_SOURCE_DRIFT')
    paths = sorted(public | {path.relative_to(copy) for path in (copy / 'dist').rglob('*') if path.is_file()})
    if Path('dist/index.html') not in paths or audit(copy)['publication'] != 'PASS':
        raise RuntimeError('SANITIZED_PRIVACY_CHECK_FAILED')
    manifest = {'version': VERSION, 'candidate': candidate, 'release_status': 'preliminary_unvalidated',
                'licenses': ['LICENSE', 'third_party/npm-dependencies.json', 'third_party/python-dependencies.json',
                             'third_party/stockfish.json', 'third_party/pieces.json'],
                'files': [{'path': path.as_posix(), 'bytes': (copy / path).stat().st_size,
                           'sha256': sha256(copy / path)} for path in paths]}
    encoded = (json.dumps(manifest, indent=2) + '\n').encode()
    target = private / ('scacchi-' + VERSION + ('-' + candidate if candidate else '') + '-preliminary.tar.gz')
    temporary = target.with_name(target.name + '.part.tar.gz')
    try:
        with temporary.open('wb') as output, gzip.GzipFile(filename='', mode='wb', fileobj=output,
                                                          mtime=0, compresslevel=3) as compressed:
            with tarfile.open(fileobj=compressed, mode='w|', format=tarfile.USTAR_FORMAT) as archive:
                for record in manifest['files']:
                    with (copy / record['path']).open('rb') as source:
                        add(archive, record['path'], record['bytes'], source)
                add(archive, 'MANIFEST.json', len(encoded), io.BytesIO(encoded))
        if audit(copy, artifacts=[temporary])['publication'] != 'PASS':
            raise RuntimeError('ARCHIVE_PRIVACY_CHECK_FAILED')
        with tarfile.open(temporary, 'r|gz') as archive:
            expected = iter(manifest['files'])
            prefix = 'scacchi-' + VERSION + '/'
            for member in archive:
                source = archive.extractfile(member)
                assert source is not None
                if member.name == prefix + 'MANIFEST.json':
                    if source.read() != encoded or next(expected, None) is not None:
                        raise RuntimeError('ARCHIVE_MANIFEST_MISMATCH')
                    break
                record = next(expected, None)
                if (record is None or prefix + record['path'] != member.name or record['bytes'] != member.size or
                        hashlib.file_digest(source, 'sha256').hexdigest() != record['sha256']):
                    raise RuntimeError('ARCHIVE_FILE_MISMATCH')
            else:
                raise RuntimeError('ARCHIVE_MANIFEST_MISSING')
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)
    print(json.dumps({'file': target.name, 'bytes': target.stat().st_size, 'sha256': sha256(target),
                      'members': len(paths) + 1, 'privacy': 'PASS', 'release_status': manifest['release_status']}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate', choices=['m6-1','m6-2'])
    package(parser.parse_args().candidate)
