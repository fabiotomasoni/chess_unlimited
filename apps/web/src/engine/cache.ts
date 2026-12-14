import type {SearchRequest, Snapshot} from './types.ts';

export function analysisKey(request: SearchRequest) {
    return JSON.stringify([
        request.context.position_key, request.profile.engine_digest, request.profile.nnue_digest,
        request.profile.id, request.profile.threads, request.profile.hash_mib, request.profile.skill,
        request.multipv, request.budget.max_depth, request.budget.max_nodes,
        request.searchmoves_uci ? [...request.searchmoves_uci].sort() : null,
    ]);
}

type Entry = {snapshot: Snapshot; bytes: number; speculative: boolean};
type Pool = {entries: Map<string, Entry>; bytes: number; maxBytes: number; maxEntries: number};

function pool(maxBytes: number, maxEntries: number): Pool {
    return {entries: new Map(), bytes: 0, maxBytes, maxEntries};
}

export class AnalysisCache {
    private readonly immediate: Pool;
    private readonly review: Pool;
    private readonly encoder = new TextEncoder();
    readonly metrics = {hits: 0, misses: 0, evictions: 0, speculative_hits: 0, speculative_stored: 0};

    constructor(maxBytes = 16 * 1024 * 1024, maxEntries = 128, reviewEntries = maxEntries === 128 ? 640 : 0) {
        const reviewBytes = reviewEntries ? Math.floor(maxBytes / 2) : 0;
        this.immediate = pool(maxBytes - reviewBytes, maxEntries);
        this.review = pool(reviewBytes, reviewEntries);
    }

    private owner(key: string) {
        return this.review.entries.has(key) ? this.review : this.immediate;
    }

    get(request: SearchRequest, allowPreliminary = false) {
        const key = analysisKey(request);
        const owner = this.owner(key);
        const entry = owner.entries.get(key);
        if (!entry || (!allowPreliminary && entry.snapshot.quality.budget_ms < request.budget.max_time_ms)) {
            this.metrics.misses++;
            return null;
        }
        owner.entries.delete(key);
        owner.entries.set(key, entry);
        this.metrics.hits++;
        if (entry.speculative) this.metrics.speculative_hits++;
        return {snapshot: entry.snapshot, speculative: entry.speculative};
    }

    put(request: SearchRequest, snapshot: Snapshot, speculative = false) {
        if (snapshot.context.position_key !== request.context.position_key ||
            snapshot.profile.id !== request.profile.id || snapshot.stop_reason !== 'budget' ||
            !snapshot.multipv_complete || !snapshot.lines.length || snapshot.lines.some(line => !line.replay_validated)) return;
        const key = analysisKey(request);
        const owner = this.owner(key);
        const old = owner.entries.get(key);
        if (old && old.snapshot.depth > snapshot.depth && old.snapshot.quality.budget_ms >= snapshot.quality.budget_ms) return;
        const background = request.purpose === 'review' || request.purpose === 'review_deep';
        const target = background && this.review.maxEntries ? this.review : this.immediate;
        const bytes = this.encoder.encode(JSON.stringify(snapshot)).length;
        if (bytes > target.maxBytes) return;
        if (old) {
            owner.entries.delete(key);
            owner.bytes -= old.bytes;
        }
        target.entries.set(key, {snapshot, bytes, speculative});
        target.bytes += bytes;
        if (speculative) this.metrics.speculative_stored++;
        while (target.entries.size > target.maxEntries || target.bytes > target.maxBytes) {
            const first = target.entries.keys().next().value!;
            target.bytes -= target.entries.get(first)!.bytes;
            target.entries.delete(first);
            this.metrics.evictions++;
        }
    }

    clear() {
        for (const target of [this.immediate, this.review]) {
            target.entries.clear();
            target.bytes = 0;
        }
    }

    get size() { return this.immediate.entries.size + this.review.entries.size; }
    get estimatedBytes() { return this.immediate.bytes + this.review.bytes; }
}
