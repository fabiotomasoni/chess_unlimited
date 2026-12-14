import assert from 'node:assert/strict';
import {GameSession} from '../../apps/web/src/domain/game.ts';
import {positionKey} from '../../apps/web/src/domain/position.ts';
import {BUDGETS, PREDICTION_CANDIDATES, profile} from '../../apps/web/src/engine/profile.ts';
import {SearchScheduler} from '../../apps/web/src/engine/scheduler.ts';
import {UciEngine} from '../../apps/web/src/engine/transport.ts';
import {childPosition, replay, terminalScore} from '../../apps/web/src/engine/uci.ts';
import type {SearchRequest} from '../../apps/web/src/engine/types.ts';
import corpus from '../../tests/m4/fixtures/games.json' with {type:'json'};
import {predictionCandidates} from '../m6_1/prediction_policy.ts';
import {cli} from './stockfish-cli.ts';

function distribution(values: number[]) {
    const sorted = [...values].sort((a,b) => a-b);
    const n = sorted.length;
    return n ? {n, min: sorted[0], median: (sorted[(n-1)>>1]+sorted[n>>1])/2,
        p95: sorted[Math.ceil(.95*n)-1], max: sorted.at(-1)} : null;
}

const engineProfile = profile(1,64);
const engine = new UciEngine(cli,engineProfile);
const scheduler = new SearchScheduler(engine);
const game = new GameSession();
const policy = process.argv.includes('--adaptive') ? 'adaptive' :
    process.argv.includes('--two') ? 'two' : process.argv.includes('--off') ? 'off' : 'one';
const candidateCount = policy === 'two' ? 2 : policy === 'off' ? 0 : PREDICTION_CANDIDATES;
const gameId = process.argv.find(argument => argument.startsWith('--game='))?.slice(7) ?? 'synthetic-40';
const sample = corpus.games.find(game => game.id === gameId);
assert.ok(sample);
const quickHit: number[] = [], quickMiss: number[] = [], first: number[] = [], depths: number[] = [], nps: number[] = [];
const unused: number[] = [], used: number[] = [];
let completed = 0;
try {
    const init = await engine.initialize();
    for (const move of sample.moves) {
        const ref = await game.identity();
        const base: SearchRequest = {schema_version: 1, request_id: crypto.randomUUID(), context: ref,
            position: ref.position, profile: engineProfile, multipv: 3, searchmoves_uci: null,
            purpose: 'current', budget: {max_time_ms: BUDGETS.quick, max_depth: null, max_nodes: null}};
        const start = performance.now();
        let firstLine = 0;
        const quick = await scheduler.submit(base, value => {
            if (!firstLine && value.analysis.lines.length) firstLine = performance.now()-start;
        }).completed;
        if (firstLine) first.push(firstLine);
        if (completed > 0) (quick.source === 'prediction' ? quickHit : quickMiss).push(firstLine);
        const deep = (await scheduler.submit({...base, request_id: crypto.randomUUID(),
            budget: {...base.budget, max_time_ms: BUDGETS.deep}}).completed).analysis;
        depths.push(deep.depth);
        if (deep.nps !== null) nps.push(deep.nps);
        const candidates = policy === 'adaptive' ? predictionCandidates(deep, 1100, 0) : deep.lines.slice(0,candidateCount);
        for (const candidate of candidates) {
            const position = childPosition(ref.position,candidate.root_move_uci);
            if (terminalScore(replay(position))) continue;
            const specStart = performance.now();
            await scheduler.submit({...base, request_id: crypto.randomUUID(), position,
                context: {...ref, position_key: await positionKey(position), node_id: null},
                purpose: 'prediction', budget: {...base.budget, max_time_ms: BUDGETS.prediction}}).completed;
            (candidate.root_move_uci === move ? used : unused).push(performance.now()-specStart);
        }
        assert.ok(game.play(move));
        completed++;
    }
    console.log(JSON.stringify({method:'Existing review corpus, fixed independently of prediction; deliberate full idle windows, CLI',
        init, completed, gameId, policy, first_pv_ms: distribution(first), hit_ms: distribution(quickHit), miss_ms: distribution(quickMiss),
        speculative_matching_ms: distribution(used), speculative_unused_ms: distribution(unused),
        unused_total_ms: unused.reduce((sum, value) => sum+value, 0),
        depths: distribution(depths), nps: distribution(nps), cache: scheduler.cache.metrics},null,2));
} finally {
    scheduler.dispose();
}
