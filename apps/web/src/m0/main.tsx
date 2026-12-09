/** Diagnostic lab only. No M1 gameplay, analysis UI or coaching functionality. */
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import '@lichess-org/chessground/assets/chessground.base.css';
import './style.css';
import { UciProbe } from './uci.ts';

type Manifest = { variants: Record<string, { worker_url: string; threads: number }> };
type Case = { fen: string; multipv: number; movetime_ms: number; hash_mib: number; threads: number; cancel_after_ms?: number };
let probe: UciProbe | null = null;
let manifest: Manifest | null = null;
const inputLags: number[] = [];

async function open(variant: string) {
  probe?.dispose(); probe = null;
  const loaded = manifest ?? await fetch('/engine/manifest.json').then(response => {
    if (!response.ok) throw new Error('Engine assets not prepared');
    return response.json() as Promise<Manifest>;
  });
  if (!loaded) throw new Error('Empty engine manifest');
  manifest = loaded;
  const entry = loaded.variants[variant];
  if (!entry) throw new Error('Unknown engine variant');
  if (entry.threads > 1 && (!crossOriginIsolated || typeof SharedArrayBuffer === 'undefined')) throw new Error('Cross-origin isolation unavailable');
  probe = new UciProbe(entry.worker_url);
  return probe.initialize();
}

async function runCase(spec: Case) {
  if (!probe) throw new Error('Engine not initialized');
  await probe.configure(spec.multipv, spec.threads, spec.hash_mib);
  const frameGaps: number[] = [], longTasks: number[] = [];
  let running = true, previous = performance.now(), frameId = 0;
  const tick = (time: number) => {
    frameGaps.push(time - previous); previous = time;
    if (running) frameId = requestAnimationFrame(tick);
  };
  frameId = requestAnimationFrame(tick);
  let observer: PerformanceObserver | null = null;
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    observer = new PerformanceObserver(list => { for (const entry of list.getEntries()) longTasks.push(entry.duration); });
    observer.observe({ type: 'longtask' });
  }
  inputLags.length = 0;
  try {
    const result = await probe.search(spec.fen, spec.movetime_ms, spec.cancel_after_ms ?? null);
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory;
    return { ...result, frame_gaps_ms: frameGaps, long_tasks_ms: longTasks,
      input_to_frame_ms: [...inputLags],
      memory: heap ? { used_js_heap_bytes: heap.usedJSHeapSize, total_js_heap_bytes: heap.totalJSHeapSize,
        scope: 'JS heap only; excludes WASM/native/unified memory' } : null };
  } finally {
    running = false; cancelAnimationFrame(frameId); observer?.disconnect();
  }
}

function contractsProbe() {
  const board = new Chess();
  const illegalBefore = board.fen();
  let illegalRejected = false;
  try { board.move({ from: 'e2', to: 'e5' }); } catch { illegalRejected = board.fen() === illegalBefore; }
  const pgn = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6';
  board.loadPgn(pgn);
  const exported = board.pgn();
  const again = new Chess(); again.loadPgn(exported);
  const rootStyle = getComputedStyle(document.documentElement);
  return { illegal_rejected: illegalRejected, pgn_roundtrip: again.fen() === board.fen(),
    fen: board.fen(), light: rootStyle.getPropertyValue('--square-light').trim(),
    dark: rootStyle.getPropertyValue('--square-dark').trim(),
    pieces: document.querySelectorAll('cg-board piece').length,
    cross_origin_isolated: crossOriginIsolated, shared_array_buffer: typeof SharedArrayBuffer !== 'undefined',
    user_agent: navigator.userAgent, hardware_concurrency: navigator.hardwareConcurrency,
    wasm: typeof WebAssembly !== 'undefined' };
}

const m0 = { open, runCase, contractsProbe, close: () => { probe?.dispose(); probe = null; } };
declare global { interface Window { m0: typeof m0 } }
window.m0 = m0;

function App() {
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    if (!ref.current) return;
    const ground = Chessground(ref.current, { fen: new Chess().fen(), viewOnly: true,
      coordinates: true, animation: { enabled: false } });
    return () => ground.destroy();
  }, []);
  return <main>
    <h1>Laboratorio tecnologico M0</h1>
    <p>Verifica delle dipendenze e dei motori locali. L’interfaccia del prodotto sarà sviluppata in M1.</p>
    <div className="probe-board" ref={ref} aria-label="Scacchiera diagnostica in posizione iniziale" />
    <label htmlFor="responsiveness">Prova di reattività</label>
    <input id="responsiveness" value={value} onInput={event => {
      const started = performance.now(); setValue(event.currentTarget.value);
      requestAnimationFrame(() => inputLags.push(performance.now() - started));
    }} />
    <output>{value}</output>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
