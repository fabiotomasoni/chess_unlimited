"""Assemble and verify a local sidecar for the pinned Stockfish.js source inputs."""
import gzip
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[2]
INPUT = ROOT / '.cache/m6-1'
OUTPUT = ROOT / '.cache/m6-2'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    current = json.loads((ROOT / 'third_party/stockfish-source.json').read_text())
    distribution = json.loads((ROOT / 'third_party/stockfish.json').read_text())
    source = INPUT / 'stockfish-source.tar.gz'
    if digest(source.read_bytes()) != current['source_sha256']:
        raise ValueError('SOURCE_CHECKSUM_MISMATCH')
    assets = ROOT / 'apps/web/public/engine'
    for entry in distribution['files']:
        if digest((assets / entry['name']).read_bytes()) != entry['sha256']:
            raise ValueError('DISTRIBUTED_ENGINE_CHECKSUM_MISMATCH')
    asm = 'stockfish-19-asm.js'
    npm_asm = ROOT / 'node_modules/stockfish/bin' / asm
    if digest(npm_asm.read_bytes()) != digest((assets / asm).read_bytes()):
        raise ValueError('ASM_INSTALLED_DISTRIBUTED_MISMATCH')
    run = subprocess.run(['node', 'scripts/m6_2/asm_probe.mjs', str(npm_asm)],
                         text=True, capture_output=True, cwd=ROOT, timeout=12, check=True)
    offset = re.search(r'^verified_nnue_memory_offset (\d+)$', run.stdout, re.M)
    if not offset or not all(marker in run.stdout for marker in (
            'Stockfish 19 Lite ASM.JS', 'nn-61e7af4bb97d.nnue', 'uciok', 'readyok', 'bestmove ')):
        raise ValueError('ASM_COMPARISON_FAILED')
    entries = {}
    links = {}
    with tarfile.open(source) as archive:
        for member in archive:
            path = PurePosixPath(member.name)
            if member.isdir():
                continue
            if path.is_absolute() or '..' in path.parts:
                raise ValueError('UNSAFE_UPSTREAM_SOURCE_ENTRY')
            name = PurePosixPath(*path.parts[1:]).as_posix()
            if member.issym() and name == 'examples/src' and member.linkname == '../src':
                links[name] = member.linkname
                continue
            if not member.isfile():
                raise ValueError('UNKNOWN_UPSTREAM_SOURCE_ENTRY')
            entries[name] = (archive.extractfile(member).read(), 0o755 if member.mode & 0o111 else 0o644)
    for item in current['networks'].values():
        data = (INPUT / item['name']).read_bytes()
        if digest(data) != item['sha256'] or len(data) != item['bytes']:
            raise ValueError('NETWORK_CHECKSUM_MISMATCH')
        entries['src/' + item['name']] = (data, 0o644)
    hashes = {name: digest(data) for name, (data, _) in sorted(entries.items())}
    entries['SOURCE-SHA256.json'] = (json.dumps({'files': hashes, 'symlinks': links}, indent=2).encode() + b'\n', 0o644)
    target = OUTPUT / 'stockfish-19.0.1-source-inputs.tar.gz'
    with target.open('wb') as stream, gzip.GzipFile(filename='', fileobj=stream, mtime=0) as zipper:
        with tarfile.open(fileobj=zipper, mode='w', format=tarfile.USTAR_FORMAT) as archive:
            for name, (data, mode) in sorted(entries.items()):
                item = tarfile.TarInfo('stockfish-19.0.1/' + name)
                item.size, item.mode = len(data), mode
                archive.addfile(item, io.BytesIO(data))
            for name, link in links.items():
                item = tarfile.TarInfo('stockfish-19.0.1/' + name)
                item.type, item.linkname, item.mode = tarfile.SYMTYPE, link, 0o777
                archive.addfile(item)
    with tarfile.open(target) as archive:
        for member in archive:
            name = member.name.split('/', 1)[1]
            if member.uid or member.gid or member.mtime or member.uname or member.gname:
                raise ValueError('SOURCE_SIDECAR_METADATA_FAILED')
            if member.issym() and links.get(name) == member.linkname:
                continue
            if not member.isfile() or digest(archive.extractfile(member).read()) != digest(entries[name][0]):
                raise ValueError('SOURCE_SIDECAR_VERIFICATION_FAILED')
    print(json.dumps({'asm_memory_offset': int(offset[1]), 'asm_sha256': next(
        row['sha256'] for row in distribution['files'] if row['name'] == asm),
        'source_archive': target.name, 'sha256': digest(target.read_bytes()), 'files': len(entries), 'symlinks': len(links)}))


if __name__ == '__main__':
    main()
