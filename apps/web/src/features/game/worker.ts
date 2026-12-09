export function taskWorker(): Worker {
    return new Worker(new URL('./pgn.worker.ts', import.meta.url), { type: 'module' });
}
