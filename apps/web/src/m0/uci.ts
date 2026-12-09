/** M0 measurement adapter; not the production scheduler/EnginePort of M2. */
import { Chess } from 'chess.js';

export type ParsedInfo = {
  depth: number | null;
  nodes: number | null;
  nps: number | null;
  multipv: number;
  score: { kind: 'cp' | 'mate'; value: number; pov: 'root_side_to_move'; bound: 'exact' | 'lower' | 'upper' } | null;
  pv: string[];
};

export function parseInfo(line: string): ParsedInfo | null {
  if (!line.startsWith('info ') || line.startsWith('info string ')) return null;
  const integer = (name: string) => {
    const found = line.match(new RegExp(`(?:^| )${name} (-?\\d+)(?: |$)`));
    return found ? Number(found[1]) : null;
  };
  const score = line.match(/\bscore (cp|mate) (-?\d+)(?: (lowerbound|upperbound))?/);
  const pv = line.match(/\bpv (.+)$/);
  return { depth: integer('depth'), nodes: integer('nodes'), nps: integer('nps'), multipv: integer('multipv') ?? 1,
    score: score ? { kind: score[1] as 'cp' | 'mate', value: Number(score[2]), pov: 'root_side_to_move',
      bound: score[3] === 'lowerbound' ? 'lower' : score[3] === 'upperbound' ? 'upper' : 'exact' } : null,
    pv: pv ? pv[1].trim().split(/\s+/) : [] };
}

export function validatePv(fen: string, moves: string[]) {
  const board = new Chess(fen);
  for (const uci of moves) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) throw new Error('Invalid UCI: ' + uci);
    board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  }
  return { final_fen: board.fen(), checkmate: board.isCheckmate(), terminal: board.isGameOver() };
}

type Listener = (line: string) => void;
type Waiter = { predicate: (line: string) => boolean; resolve: (line: string) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };

export class UciProbe {
  private worker: Worker;
  private listeners = new Set<Listener>();
  private waiters = new Set<Waiter>();
  private active = false;
  private failure: Error | null = null;
  readonly options: string[] = [];
  readonly messages: string[] = [];
  engineName = '';
  initMs = 0;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    this.worker = new Worker(url);
    this.worker.onmessage = event => {
      if (typeof event.data !== 'string') return;
      for (const line of event.data.split(/\r?\n/).filter(Boolean)) {
        if (line.startsWith('option name ')) this.options.push(line);
        if (line.startsWith('id name ')) this.engineName = line.slice(8);
        if (line.startsWith('info string ') && this.messages.length < 50) this.messages.push(line);
        for (const waiter of [...this.waiters]) if (waiter.predicate(line)) {
          clearTimeout(waiter.timer); this.waiters.delete(waiter); waiter.resolve(line);
        }
        for (const listener of this.listeners) listener(line);
      }
    };
    this.worker.onerror = event => this.fail(new Error(event.message || 'Stockfish Worker failed'));
    this.worker.onmessageerror = () => this.fail(new Error('Invalid Worker message'));
  }
  private fail(error: Error) {
    this.failure = error;
    for (const waiter of this.waiters) { clearTimeout(waiter.timer); waiter.reject(error); }
    this.waiters.clear();
  }
  private wait(predicate: (line: string) => boolean, timeout = 30000): Promise<string> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      const waiter: Waiter = { predicate, resolve, reject, timer: setTimeout(() => {
        this.waiters.delete(waiter); reject(new Error('UCI timeout'));
      }, timeout) };
      this.waiters.add(waiter);
    });
  }
  private send(line: string) { if (this.failure) throw this.failure; this.worker.postMessage(line); }
  async initialize() {
    const started = performance.now();
    const ack = this.wait(line => line === 'uciok', 60000);
    this.send('uci'); await ack;
    await this.ready();
    this.initMs = performance.now() - started;
    return { init_ms: this.initMs, engine_name: this.engineName, options: this.options, worker_url: this.url };
  }
  async ready() { const ack = this.wait(line => line === 'readyok'); this.send('isready'); await ack; }
  async configure(multipv: number, threads: number, hash: number) {
    if (this.active) throw new Error('Cannot configure during a search');
    for (const [name, value] of [['MultiPV', multipv], ['Hash', hash]] as const) {
      if (!this.options.some(line => line.startsWith(`option name ${name} `))) throw new Error('Missing UCI option ' + name);
      this.send(`setoption name ${name} value ${value}`);
    }
    const hasThreads = this.options.some(line => line.startsWith('option name Threads '));
    if (threads > 1 && (!hasThreads || !crossOriginIsolated)) throw new Error('Multithreading unavailable');
    if (hasThreads) this.send(`setoption name Threads value ${threads}`);
    this.send('ucinewgame');
    if (this.options.some(line => line.startsWith('option name Clear Hash '))) this.send('setoption name Clear Hash');
    await this.ready();
  }
  async search(fen: string, movetime: number, cancelAfter: number | null = null) {
    if (this.active) throw new Error('M0 probe accepts one active search');
    const board = new Chess(fen);
    if (board.isGameOver()) throw new Error('Benchmark position is terminal');
    this.active = true;
    const started = performance.now(), wallStart = Date.now();
    let firstEval: number | null = null, firstPv: number | null = null, stopTime: number | null = null;
    let samples = 0, latest: ParsedInfo | null = null;
    const progress: Array<ParsedInfo & { elapsed_ms: number }> = [];
    const lines = new Map<number, ParsedInfo>();
    const listener = (line: string) => {
      const info = parseInfo(line);
      if (!info) return;
      samples++;
      if (info.score && firstEval === null) firstEval = performance.now() - started;
      if (info.pv.length && firstPv === null) firstPv = performance.now() - started;
      if (info.pv.length && info.score) {
        lines.set(info.multipv, info); latest = info;
        if (progress.length < 2000) progress.push({ ...info, elapsed_ms: performance.now() - started });
      }
    };
    this.listeners.add(listener);
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const completion = this.wait(line => line.startsWith('bestmove '), Math.max(movetime + 15000, 30000));
      this.send('position fen ' + fen);
      this.send(cancelAfter === null ? `go movetime ${movetime}` : 'go infinite');
      if (cancelAfter !== null) timer = setTimeout(() => { stopTime = performance.now(); this.send('stop'); }, cancelAfter);
      const bestline = await completion;
      const finished = performance.now();
      const bestmove = bestline.split(' ')[1];
      validatePv(fen, [bestmove]);
      const finalLines = [...lines.values()].sort((a, b) => a.multipv - b.multipv).map(info => ({ ...info, validation: validatePv(fen, info.pv) }));
      if (!finalLines.length) throw new Error('No useful principal variation');
      return { ok: true, fen, bestmove, engine_name: this.engineName, init_ms: this.initMs,
        wall_start_ms: wallStart, wall_end_ms: wallStart + finished - started,
        search_ms: finished - started, first_eval_ms: firstEval, first_pv_ms: firstPv,
        cancel_ms: stopTime === null ? null : finished - stopTime, info_messages: samples,
        final_lines: finalLines, progress,
        last_depth: (latest as ParsedInfo | null)?.depth ?? null,
        last_nps: (latest as ParsedInfo | null)?.nps ?? null,
        last_nodes: (latest as ParsedInfo | null)?.nodes ?? null,
        multipv_same_depth: new Set(finalLines.map(line => line.depth)).size === 1,
        nnue_messages: this.messages.filter(line => /nnue|network|evalfile/i.test(line)) };
    } finally {
      if (timer !== null) clearTimeout(timer);
      this.listeners.delete(listener);
      this.active = false;
    }
  }
  dispose() {
    this.fail(new Error('Worker disposed'));
    this.worker.terminate();
    this.listeners.clear();
  }
}
