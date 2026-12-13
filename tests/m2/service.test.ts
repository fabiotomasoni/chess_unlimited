import assert from 'node:assert/strict';
import test from 'node:test';
import {GameSession} from '../../apps/web/src/domain/game.ts';
import {AnalysisService} from '../../apps/web/src/engine/service.ts';
import {snapshot} from './helpers.ts';

test('computer moves exactly once with automatic analysis disabled', {timeout: 2000}, async () => {
    const service = new AnalysisService(1, 64, false);
    const game = new GameSession();
    let unsubscribe = () => {};
    const moved = new Promise<void>(resolve => { unsubscribe = game.subscribe(resolve); });
    const calls: string[] = [];
    service.client.initialize = async () => ({
        state: 'ready', threads: 1, hash_mib: 64, fallback: false, init_ms: 0, error: null,
    });
    service.client.run = async request => {
        calls.push(request.purpose);
        return snapshot(request);
    };
    try {
        service.configure({human: 'b'});
        service.setMode('computer');
        service.attach(game);
        await moved;
        await new Promise<void>(resolve => setImmediate(resolve));
        assert.deepEqual(calls, ['play']);
        assert.equal(game.node().san, 'e4');
        assert.equal(game.turn(), 'b');
        assert.equal(service.getSnapshot().delivery, null);
    } finally {
        unsubscribe();
        service.dispose();
    }
});
