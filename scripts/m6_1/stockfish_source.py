"""Verify the pinned WASM source archive and embedded network byte identity."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
from urllib.error import HTTPError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / '.cache/m6-1'


def digest(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def download(url, dest):
    if not dest.exists():
        part = dest.with_suffix(dest.suffix + '.part')
        try:
            with urlopen(url, timeout=45) as response, part.open('wb') as target:
                shutil.copyfileobj(response, target)
            part.replace(dest)
        finally:
            part.unlink(missing_ok=True)


def leb(data, index):
    value = 0
    shift = 0
    for _ in range(5):
        byte = data[index]
        index += 1
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            return value, index
    raise ValueError('WASM_LEB_LIMIT')


def initialized_memory(data):
    """Reconstruct single-thread active data, including omitted zero ranges."""
    index = 8
    memory = bytearray()
    while index < len(data):
        section = data[index]
        length, start = leb(data, index + 1)
        index = start + length
        if section != 11:
            continue
        count, cursor = leb(data, start)
        for _ in range(count):
            flags, cursor = leb(data, cursor)
            if flags != 0 or data[cursor] != 0x41:
                raise ValueError('WASM_EXPECTED_ACTIVE_DATA')
            offset, cursor = leb(data, cursor + 1)
            if data[cursor] != 0x0b:
                raise ValueError('WASM_OFFSET_EXPRESSION')
            size, cursor = leb(data, cursor + 1)
            end = offset + size
            if end > 134217728 or cursor + size > index:
                raise ValueError('WASM_DATA_LIMIT')
            if end > len(memory):
                memory.extend(bytes(end - len(memory)))
            memory[offset:end] = data[cursor:cursor+size]
            cursor += size
        return memory
    raise ValueError('WASM_DATA_NOT_FOUND')


def embedded_network(wasm, name, known=None):
    memory = initialized_memory(wasm.read_bytes())
    if known:
        payload = known.read_bytes()
        offset = memory.find(payload)
        if offset < 0:
            raise ValueError('NETWORK_PAYLOAD_NOT_FOUND')
        return payload, offset
    # The upstream name pins the first 48 bits of SHA-256. Find the
    # original Lite file boundary by hashing the initialized byte range.
    start = memory.find(bytes.fromhex('fa8a446a'))
    if start < 0:
        raise ValueError('NNUE_HEADER_NOT_FOUND')
    sha = hashlib.sha256()
    for end in range(start, min(start + 2_000_000, len(memory))):
        sha.update(memory[end:end+1])
        if sha.copy().hexdigest().startswith(name[3:15]):
            return memory[start:end+1], start
    raise ValueError('LITE_NETWORK_DIGEST_NOT_FOUND')


def verify():
    CACHE.mkdir(parents=True, exist_ok=True)
    receipt = json.loads((ROOT / 'third_party/stockfish.json').read_text())
    archive = CACHE / 'stockfish-source.tar.gz'
    download(receipt['source_archive_url'], archive)
    with tarfile.open(archive) as source:
        prefix = source.getmembers()[0].name.rstrip('/') + '/'
        if not prefix.endswith(receipt['git_commit'] + '/'):
            raise ValueError('SOURCE_COMMIT_MISMATCH')

        def read(name):
            return source.extractfile(prefix + name).read().decode()

        package = json.loads(read('package.json'))
        if package['version'] != receipt['package_version']:
            raise ValueError('SOURCE_VERSION_MISMATCH')
        build = read('build.js')
        read('src/emscripten/wasm-makefile.mk')
        read('Copying.txt')
        nets = dict(re.findall(r'#define EvalFile(Default|Lite)Name "(nn-[a-f0-9]{12}\.nnue)"', read('src/evaluate.h')))
        toolchain = re.search(r'expectedEmscripten = "([0-9.]+)"', build)[1]

    networks = {}
    for kind, name in nets.items():
        target = CACHE / name
        if kind == 'Default':
            try:
                download('https://tests.stockfishchess.org/api/nn/' + name, target)
            except HTTPError as error:
                if error.code not in (403, 404):
                    raise
                download('https://raw.githubusercontent.com/official-stockfish/networks/master/' + name, target)
            if target.stat().st_size < 256 and target.read_bytes().startswith(b'version https://git-lfs.github.com/spec/v1'):
                pointer = target.read_text()
                sha_expected = re.search(r'oid sha256:([a-f0-9]{64})', pointer)[1]
                size_expected = int(re.search(r'size (\d+)', pointer)[1])
                payload = CACHE / (name + '.payload')
                download('https://media.githubusercontent.com/media/official-stockfish/networks/master/' + name, payload)
                if payload.stat().st_size != size_expected or digest(payload) != sha_expected:
                    raise ValueError('NETWORK_LFS_MISMATCH')
                payload.replace(target)
        asset = 'stockfish-19-lite-single.wasm' if kind == 'Lite' else 'stockfish-19-single.wasm'
        wasm = ROOT / 'apps/web/public/engine' / asset
        expected = next(row['sha256'] for row in receipt['files'] if row['name'] == asset)
        if digest(wasm) != expected:
            raise ValueError('ARTIFACT_HASH_MISMATCH')
        payload, memory_offset = embedded_network(wasm, name, target if kind == 'Default' else None)
        sha = hashlib.sha256(payload).hexdigest()
        if not sha.startswith(name[3:15]):
            raise ValueError('NETWORK_HASH_MISMATCH')
        if kind == 'Lite':
            target.write_bytes(payload)
        networks[kind] = dict(name=name, sha256=sha, bytes=len(payload), single_memory_offset=memory_offset,
                              independent_upstream_payload=kind == 'Default')
    artifacts = []
    for entry in receipt['files']:
        name = entry['name']
        path = ROOT / 'apps/web/public/engine' / name
        if not path.exists():
            continue
        if digest(path) != entry['sha256']:
            raise ValueError('ARTIFACT_HASH_MISMATCH')
        if not name.endswith('.wasm'):
            continue
        net = networks['Lite' if '-lite' in name else 'Default']
        if '-single' in name:
            offset = net['single_memory_offset']
        else:
            run = subprocess.run(['node', 'scripts/m6_1/wasm_network.mjs', path,
                                  path.with_suffix('.js'), CACHE / net['name']],
                                 cwd=ROOT, capture_output=True, text=True, check=True, timeout=60)
            offset = int(run.stdout)
        artifacts.append(dict(name=name, sha256=entry['sha256'], nnue=net['name'],
                              initialized_memory_offset=offset, proof='complete_network_in_initialized_memory'))

    if not artifacts:
        raise ValueError('NO_WASM_ARTIFACTS')
    return dict(version=package['version'], commit=receipt['git_commit'], source_sha256=digest(archive),
                emscripten=toolchain, networks=networks, wasm=artifacts, reproducible_upstream_rebuild='NOT_VERIFIED')


if __name__ == '__main__':
    print(json.dumps(verify(), indent=2))
