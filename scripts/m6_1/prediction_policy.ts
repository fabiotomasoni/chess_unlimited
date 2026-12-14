import type {Snapshot} from '../../apps/web/src/engine/types.ts';

/** Select engine continuations only when the comparable leading PVs are stable. */
export function predictionCandidates(snapshot: Snapshot, idleMs: number, queued: number) {
    if (queued !== 0 || !snapshot.multipv_complete || snapshot.quality.stable_best_depths < 3) return [];
    const [first, second] = snapshot.lines;
    if (!first || idleMs < 400) return [];
    if (idleMs >= 1100 && snapshot.quality.stable_best_depths >= 4 &&
        first.score.kind === 'cp' && first.score.bound === 'exact' &&
        second?.score.kind === 'cp' && second.score.bound === 'exact' &&
        first.depth === second.depth && Math.abs(first.score.value - second.score.value) <= 16) {
        return [first, second];
    }
    return [first];
}
