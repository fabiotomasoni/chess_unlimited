/** Setup-time acquisition only. Runtime requests stay on the local origin. */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
const hash = data => createHash('sha256').update(data).digest('hex');
const write = async (target, value) => {
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, JSON.stringify(value, null, 2) + '\n');
};
async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'ai-chess-coach-m0' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  return Buffer.from(await response.arrayBuffer());
}
async function exists(file) { try { await fs.access(file); return true; } catch { return false; } }

await fs.mkdir(path.join(root, 'third_party/licenses'), { recursive: true });
const stockfishPackage = JSON.parse(await fs.readFile(path.join(root, 'node_modules/stockfish/package.json'), 'utf8'));
if (stockfishPackage.version !== '19.0.1') throw new Error('Unapproved Stockfish package version');
const finder = require('stockfish').findEngine;
if (typeof finder !== 'function') throw new Error('Installed Stockfish package does not provide findEngine');
const selected = { 'full-single': finder('single'), 'full-multi': finder('full') };
const target = path.join(root, 'apps/web/public/engine');
await fs.mkdir(target, { recursive: true });
const files = [];
const directories = new Set(Object.values(selected).map(value => path.dirname(value)));
for (const directory of directories) {
  for (const name of await fs.readdir(directory)) {
    if (!/\.(?:js|wasm|nnue)$/.test(name)) continue;
    const bytes = await fs.readFile(path.join(directory, name));
    await fs.writeFile(path.join(target, name), bytes);
    files.push({ name, bytes: bytes.length, sha256: hash(bytes) });
  }
}
const sfManifestFile = path.join(root, 'third_party/stockfish.json');
let previousSf = await exists(sfManifestFile) ? JSON.parse(await fs.readFile(sfManifestFile, 'utf8')) : null;
if (!previousSf || previousSf.package_version !== stockfishPackage.version) {
  const metadata = JSON.parse(await download(`https://registry.npmjs.org/stockfish/${stockfishPackage.version}`));
  let commit = metadata.gitHead;
  let reference = 'npm registry gitHead';
  if (!/^[a-f0-9]{40}$/.test(commit ?? '')) {
    const tag = JSON.parse(await download(`https://api.github.com/repos/nmrugg/stockfish.js/git/ref/tags/v${stockfishPackage.version}`));
    let object = tag.object;
    for (let depth = 0; object?.type === 'tag' && depth < 5; depth++) {
      object = JSON.parse(await download(`https://api.github.com/repos/nmrugg/stockfish.js/git/tags/${object.sha}`)).object;
    }
    if (object?.type !== 'commit' || !/^[a-f0-9]{40}$/.test(object.sha)) throw new Error('Cannot resolve immutable release commit');
    commit = object.sha;
    const sourcePackage = JSON.parse(await download(`https://raw.githubusercontent.com/nmrugg/stockfish.js/${commit}/package.json`));
    if (sourcePackage.version !== stockfishPackage.version) throw new Error('Source/package release version mismatch');
    reference = 'GitHub release tag resolved to commit; source package version matched (npm gitHead absent)';
  }
  const release = JSON.parse(await download(`https://api.github.com/repos/nmrugg/stockfish.js/releases/tags/v${stockfishPackage.version}`));
  const comparisons = [];
  for (const file of files) {
    const asset = release.assets.find(asset => asset.name === file.name);
    if (!asset || asset.size !== file.bytes) throw new Error('Installed/release asset size mismatch: ' + file.name);
    const digest = typeof asset.digest === 'string' && asset.digest.startsWith('sha256:') ? asset.digest.slice(7) : null;
    if (digest && digest !== file.sha256) throw new Error('Installed/release asset digest mismatch: ' + file.name);
    comparisons.push({ name: file.name, size_matches: true, release_sha256_checked: Boolean(digest) });
  }
  previousSf = { package_version: stockfishPackage.version, git_commit: commit,
    source_reference: reference, release_asset_checks: comparisons,
    source_url: `https://github.com/nmrugg/stockfish.js/tree/${commit}`,
    source_archive_url: `https://github.com/nmrugg/stockfish.js/archive/${commit}.tar.gz`,
    npm_integrity: metadata.dist.integrity, license: metadata.license,
    note: 'Unmodified npm JS/WASM matched to the published release. Immutable source commit and npm integrity are preserved.' };
}
const manifest = { ...previousSf, files, variants: Object.fromEntries(Object.entries(selected).map(([key, file]) =>
  [key, { worker_url: '/engine/' + path.basename(file), threads: key === 'full-multi' ? 2 : 1 }])) };
await write(sfManifestFile, manifest);
await write(path.join(target, 'manifest.json'), manifest);

// Use the exact classic Cburnett SVGs already shipped in the pinned dependency.
// This avoids a mutable asset download and retains the package's integrity chain.
const chessgroundDirectory = path.join(root, 'node_modules/@lichess-org/chessground');
const css = await fs.readFile(path.join(chessgroundDirectory, 'assets/chessground.cburnett.css'), 'utf8');
const pieceDirectory = path.join(root, 'apps/web/public/pieces/classic');
await fs.mkdir(pieceDirectory, { recursive: true });
const roles = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' };
const pieceFiles = [];
const matches = [...css.matchAll(/piece\.(pawn|bishop|knight|rook|queen|king)\.(white|black)\s*\{[^}]*url\(['"]data:image\/svg\+xml;base64,([^'"]+)['"]\)/g)];
if (matches.length !== 12) throw new Error('Expected exactly twelve bundled Cburnett SVGs');
for (const [, role, side, encoded] of matches) {
  const name = (side === 'white' ? 'w' : 'b') + roles[role] + '.svg';
  const bytes = Buffer.from(encoded, 'base64');
  const svg = bytes.toString('utf8');
  if (!/<svg\b/.test(svg) || /<script\b|\bon\w+\s*=|https?:\/\/(?!www\.w3\.org)/i.test(svg)) throw new Error('Unexpected active/external SVG content');
  await fs.writeFile(path.join(pieceDirectory, name), bytes);
  pieceFiles.push({ name, sha256: hash(bytes), bytes: bytes.length });
}
const packageLock = JSON.parse(await fs.readFile(path.join(root, 'package-lock.json'), 'utf8'));
await write(path.join(root, 'third_party/pieces.json'), {
  set: 'cburnett', author: 'Colin M. L. Burnett', source_package: '@lichess-org/chessground',
  source_version: '10.1.1', source_asset: 'assets/chessground.cburnett.css',
  source_asset_sha256: hash(Buffer.from(css)),
  npm_integrity: packageLock.packages['node_modules/@lichess-org/chessground'].integrity,
  source_url: 'https://www.npmjs.com/package/@lichess-org/chessground/v/10.1.1',
  original_declared_license: 'GPL-2.0-or-later (Cburnett attribution in Lichess COPYING)',
  distributed_license: 'GPL-3.0-or-later (pinned Chessground distribution)',
  modifications: 'Only base64 decoding from the bundled CSS; SVG bytes unchanged.', files: pieceFiles,
});
await fs.copyFile(path.join(chessgroundDirectory, 'LICENSE'), path.join(root, 'third_party/licenses/pieces-LICENSE.txt'));
const { spawnSync } = await import('node:child_process');
const svgCheck = spawnSync(process.env.M0_PYTHON || path.join(root, '.venv/bin/python'), ['scripts/m0/svg_check.py'], { cwd: root, encoding: 'utf8' });
if (svgCheck.status !== 0) throw new Error('SVG fill validation failed: ' + svgCheck.stdout + svgCheck.stderr);
console.log(svgCheck.stdout.trim());

const lock = JSON.parse(await fs.readFile(path.join(root, 'package-lock.json'), 'utf8'));
const inventory = [];
for (const [location, entry] of Object.entries(lock.packages)) {
  if (!location) continue;
  const directory = path.join(root, location);
  const packageName = location.split('node_modules/').at(-1);
  inventory.push({ name: packageName, version: entry.version, license: entry.license ?? null,
    integrity: entry.integrity ?? null, resolved: entry.resolved ?? null });
  let pkg;
  try { pkg = JSON.parse(await fs.readFile(path.join(directory, 'package.json'), 'utf8')); } catch { continue; }
  if (['react', 'react-dom', '@lichess-org/chessground', 'chess.js', 'stockfish', 'vite', 'typescript', '@playwright/test'].includes(pkg.name)) {
    for (const name of await fs.readdir(directory)) {
      if (!/^(license|copying)(\..*)?$/i.test(name)) continue;
      const source = path.join(directory, name);
      if ((await fs.stat(source)).isFile()) await fs.copyFile(source, path.join(root, 'third_party/licenses', pkg.name.replaceAll('/', '_').replaceAll('@', '') + '-' + name));
    }
  }
}
await write(path.join(root, 'third_party/npm-dependencies.json'), { scope: 'Lockfile including optional packages for every supported environment; not an inventory of this device.', packages: inventory });
console.log(JSON.stringify({ stockfish: stockfishPackage.version, workers: manifest.variants, pieces: pieceFiles.length, npm_packages: inventory.length }, null, 2));
