/** Real Chromium + Worker benchmarks. Node is only the browser controller. */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const arg = (key, fallback) => args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const output = path.resolve(arg('--output-dir', path.join(root, 'benchmarks/runs/browser')));
const mode = arg('--mode', 'stockfish');
const base = arg('--base', 'http://127.0.0.1:8766');
const iterations = Number(arg('--iterations', '5'));
if (!Number.isInteger(iterations) || iterations < 1) throw new Error('Invalid iterations');
const config = JSON.parse(await fs.readFile(path.join(root, 'benchmarks/config.json'), 'utf8'));
const positions = JSON.parse(await fs.readFile(path.join(root, 'benchmarks/positions.json'), 'utf8'));
await fs.mkdir(output, { recursive: true });
const save = (name, value) => fs.writeFile(path.join(output, name), JSON.stringify(value, null, 2) + '\n');
const append = (name, value) => fs.appendFile(path.join(output, name), JSON.stringify(value) + '\n');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const externalRequests = [], browserErrors = [];
let failures = 0;
let finalizing = false;
const browser = await chromium.launch({ headless: !args.includes('--headed') });
browser.on('disconnected', () => { if (!finalizing) browserErrors.push('Browser disconnected before completion; manual interruption or process failure must be distinguished.'); });
const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
await context.route('**/*', route => {
  const url = route.request().url();
  if (new URL(url).origin === new URL(base).origin || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
  externalRequests.push(url); return route.abort();
});
const page = await context.newPage();
page.on('pageerror', error => browserErrors.push(String(error)));
page.on('crash', () => browserErrors.push('Renderer crash observed'));
page.on('websocket', socket => {
  if (!socket.url().startsWith(base.replace(/^http/, 'ws'))) externalRequests.push(socket.url());
});

async function exercise(spec, labels, filename) {
  try {
    let active = true;
    const task = page.evaluate(spec => window.m0.runCase(spec), spec).finally(() => { active = false; });
    // Actual Playwright input events while the page is processing Worker messages.
    const interaction = (async () => {
      let n = 0;
      while (active) {
        await page.locator('#responsiveness').fill(String(n++), { timeout: 5000 });
        await pause(100);
      }
    })();
    const outcome = await Promise.allSettled([task, interaction]);
    if (outcome[0].status === 'rejected') throw outcome[0].reason;
    if (outcome[1].status === 'rejected') throw outcome[1].reason;
    const result = outcome[0].value;
    const row = { ...labels, ...spec, ...result, timestamp: new Date().toISOString(), browser: browser.version() };
    if (result.final_lines.length !== Math.min(spec.multipv, new (await import('chess.js')).Chess(spec.fen).moves().length)) {
      row.ok = false; row.error = 'Missing requested MultiPV ranks';
    }
    if (labels.expected_mate && !result.final_lines.some(line => line.score?.kind === 'mate')) {
      row.ok = false; row.error = 'No mate score returned for mate fixture';
    }
    if (spec.cancel_after_ms != null && result.cancel_ms == null) {
      row.ok = false; row.error = 'Cancellation was not exercised';
    }
    if (!row.ok) failures++;
    await append(filename, row);
    console.log(JSON.stringify({ mode, variant: labels.variant, position: labels.position_id, multipv: spec.multipv,
      movetime_ms: spec.movetime_ms, iteration: labels.iteration, ok: row.ok, first_eval_ms: result.first_eval_ms, depth: result.last_depth }));
    return row;
  } catch (error) {
    failures++;
    await append(filename, { ...labels, ...spec, ok: false, error: String(error), timestamp: new Date().toISOString() });
    throw error; // Abort variant: do not reuse an undrained UCI engine after failure.
  }
}

async function initialize(variant, iteration = 0) {
  const result = await page.evaluate(variant => window.m0.open(variant), variant);
  await append('initializations.jsonl', { ...result, variant, iteration, browser: browser.version() });
  if (!/Stockfish/i.test(result.engine_name)) throw new Error('Unexpected engine identity');
  return result;
}

async function gemmaWindow(directory, marker, phase) {
  await fs.mkdir(directory, { recursive: true });
  const python = process.env.M0_PYTHON || path.join(root, '.venv/bin/python');
  const parameters = [path.join(root, 'scripts/m0/ollama_bench.py'), '--output-dir', directory,
    '--single', '--iterations', '1', '--window-seconds', '7', '--phase', phase, '--copies', '16',
    '--num-predict', String(config.concurrency.num_predict), '--marker', marker];
  const evidence = arg('--evidence-file', '');
  if (evidence) parameters.push('--evidence-file', evidence);
  const child = spawn(python, parameters, { cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', data => { log += data; }); child.stderr.on('data', data => { log += data; });
  // Attach exit/error handlers immediately, including while waiting for marker.
  let exited = false;
  const done = new Promise((resolve, reject) => {
    child.on('error', error => { exited = true; reject(error); });
    child.on('exit', code => { exited = true; resolve(code); });
  });
  try {
    const deadline = Date.now() + 45000;
    while (true) {
      try { await fs.access(marker); break; } catch { /* waiting for actual request marker */ }
      if (exited || Date.now() > deadline) throw new Error('Gemma did not start a measured request: ' + log.slice(-1500));
      await pause(50);
    }
  } catch (error) {
    child.kill('SIGTERM'); await done.catch(() => {}); await fs.writeFile(path.join(directory, 'process.log'), log); throw error;
  }
  return { done: done.then(async code => { await fs.writeFile(path.join(directory, 'process.log'), log); return code; }) };
}

try {
  await page.goto(base + '/m0.html', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.m0 && document.querySelectorAll('cg-board piece').length === 32);
  const probe = await page.evaluate(() => window.m0.contractsProbe());
  await save('browser-capabilities.json', { ...probe, browser: browser.version() });
  if (!probe.illegal_rejected || !probe.pgn_roundtrip || probe.light !== '#EBECD0' || probe.dark !== '#779556') throw new Error('Dependency/palette probe failed');
  const images = await page.locator('cg-board piece').evaluateAll(elements => elements.map(element => getComputedStyle(element).backgroundImage));
  if (images.some(image => !image.includes('/pieces/classic/'))) throw new Error('Classic local SVG pieces not applied');
  await page.evaluate(async () => {
    const sources = [...new Set([...document.querySelectorAll('cg-board piece')].map(element => {
      const value = getComputedStyle(element).backgroundImage;
      return value.slice(4, -1).replace(/^['"]|['"]$/g, '');
    }))];
    if (sources.length !== 12) throw new Error('Expected twelve distinct piece resources');
    await Promise.all(sources.map(async source => { const image = new Image(); image.src = source; await image.decode(); }));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.screenshot({ path: path.join(output, 'dependency-probe.png') });
  // A read-only mobile dependency check, not a finished mobile product test.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.screenshot({ path: path.join(output, 'dependency-probe-mobile.png') });
  await page.setViewportSize({ width: 1100, height: 900 });

  if (mode === 'smoke') {
    for (const variant of config.stockfish.variants) {
      try {
        await initialize(variant);
        const threads = variant === 'full-multi' ? config.stockfish.multi_threads : 1;
        for (const position of positions) {
          await exercise({ fen: position.fen, multipv: 3, movetime_ms: 200, threads, hash_mib: config.stockfish.hash_mib },
            { phase: 'smoke_excluded', variant, position_id: position.id, expected_mate: position.expected_mate ?? false, iteration: 0 }, 'smoke.jsonl');
        }
      } catch (error) {
        failures++; await append('variant-errors.jsonl', { variant, error: String(error) });
      } finally { if (!page.isClosed()) await page.evaluate(() => window.m0.close()); }
    }
  } else if (mode === 'stockfish') {
    for (const variant of config.stockfish.variants) {
      try {
        // Separate JS/WASM initialization from search. Browser HTTP cache is warm
        // after the first observation; OS/page cache is not forcefully purged.
        for (let iteration = 0; iteration < iterations; iteration++) await initialize(variant, iteration);
        const threads = variant === 'full-multi' ? config.stockfish.multi_threads : 1;
        for (const position of positions) for (const multipv of config.stockfish.multipv)
          for (const movetime of config.stockfish.movetime_ms) for (let iteration = 0; iteration < iterations; iteration++) {
            await exercise({ fen: position.fen, multipv, movetime_ms: movetime, threads, hash_mib: config.stockfish.hash_mib },
              { phase: 'stockfish_isolated', variant, position_id: position.id, category: position.category, expected_mate: position.expected_mate ?? false, iteration }, 'stockfish.jsonl');
          }
        for (let iteration = 0; iteration < iterations; iteration++) {
          await exercise({ fen: positions[1].fen, multipv: 3, movetime_ms: 10000, threads, hash_mib: config.stockfish.hash_mib,
            cancel_after_ms: config.stockfish.cancel_after_ms }, { phase: 'cancel', variant, position_id: positions[1].id, iteration }, 'stockfish.jsonl');
          await exercise({ fen: positions[0].fen, multipv: 1, movetime_ms: 150, threads, hash_mib: config.stockfish.hash_mib },
            { phase: 'after_cancel', variant, position_id: positions[0].id, iteration }, 'stockfish.jsonl');
        }
      } catch (error) {
        failures++; await append('variant-errors.jsonl', { variant, error: String(error) });
      } finally { if (!page.isClosed()) await page.evaluate(() => window.m0.close()); }
    }
  } else if (mode === 'concurrent') {
    const position = positions.find(position => position.id === config.concurrency.position_id);
    for (const variant of config.stockfish.variants) {
      try {
        await initialize(variant);
        const threads = variant === 'full-multi' ? config.stockfish.multi_threads : 1;
        const spec = { fen: position.fen, multipv: config.concurrency.multipv,
          movetime_ms: config.concurrency.movetime_ms, threads, hash_mib: config.stockfish.hash_mib };
        for (let iteration = 0; iteration < iterations; iteration++) {
          // Warm-up conditions are saved but excluded from headline distributions.
          const warmDir = path.join(output, `${variant}-${iteration}-warmup`);
          const warm = await gemmaWindow(warmDir, path.join(warmDir, 'started.json'), 'warmup_excluded');
          if (await warm.done !== 0) throw new Error('Gemma warmup failed');
          const isolatedDir = path.join(output, `${variant}-${iteration}-gemma-isolated`);
          const isolated = await gemmaWindow(isolatedDir, path.join(isolatedDir, 'started.json'), 'gemma_isolated');
          if (await isolated.done !== 0) throw new Error('Isolated Gemma failed');
          // Alternate order of paired SF cases to reduce systematic order bias.
          const sfOnly = () => exercise(spec, { phase: 'stockfish_pair_isolated', variant, position_id: position.id, iteration }, 'concurrency.jsonl');
          if (iteration % 2 === 0) await sfOnly();
          const concurrentDir = path.join(output, `${variant}-${iteration}-concurrent`);
          const simultaneous = await gemmaWindow(concurrentDir, path.join(concurrentDir, 'started.json'), 'concurrent');
          const row = await exercise(spec, { phase: 'concurrent', variant, position_id: position.id, iteration }, 'concurrency.jsonl');
          if (await simultaneous.done !== 0) throw new Error('Concurrent Gemma failed');
          const llmRows = (await fs.readFile(path.join(concurrentDir, 'gemma.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
          const intervals = llmRows.filter(item => item.ok).map(item => [Math.max(row.wall_start_ms, item.wall_start_ms), Math.min(row.wall_end_ms, item.wall_end_ms)]).filter(([a,b]) => b > a).sort((a,b) => a[0]-b[0]);
          let covered = 0, end = -Infinity;
          for (const [a,b] of intervals) { covered += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); }
          await append('overlap.jsonl', { variant, iteration, stockfish_ms: row.search_ms,
            observed_request_overlap_ms: covered, overlap_fraction: covered / row.search_ms,
            comparable: covered / row.search_ms >= .8,
            note: 'Request interval overlap; not proof of continuous GPU execution.' });
          if (iteration % 2 !== 0) await sfOnly();
        }
      } catch (error) {
        failures++; await append('concurrency-errors.jsonl', { variant, error: String(error) });
      } finally { if (!page.isClosed()) await page.evaluate(() => window.m0.close()); }
    }
  } else throw new Error('Unknown benchmark mode');
} catch (error) {
  failures++; await save('browser-failed.json', { error: String(error) });
} finally {
  finalizing = true;
  await save('network-audit.json', { external_requests: externalRequests, browser_errors: browserErrors,
    note: 'Off-origin page requests were aborted. Chromium background services are outside this page-level audit.' });
  if (externalRequests.length || browserErrors.length) failures++;
  await save('browser-outcome.json', { ok: failures === 0, failures, mode, iterations });
  await context.close(); await browser.close();
}
process.exitCode = failures ? 1 : 0;
