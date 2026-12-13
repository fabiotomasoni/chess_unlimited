import assert from 'node:assert/strict';
import test from 'node:test';
import {GameSession} from '../../apps/web/src/domain/game.ts';
import {AnalysisService} from '../../apps/web/src/engine/service.ts';
import type {EngineStatus,SearchRequest} from '../../apps/web/src/engine/types.ts';
import {snapshot} from '../m2/helpers.ts';

const ready:EngineStatus={state:'ready',threads:1,hash_mib:64,init_ms:0,fallback:false,error:null};

test('coach alternative requests a legal SAN move through the existing scheduler',async()=>{
    const service=new AnalysisService(1);
    const game=new GameSession();
    const calls:SearchRequest[]=[];
    service.client.initialize=async()=>ready;
    service.client.run=async request=>{
        calls.push(request);
        return snapshot(request);
    };
    try {
        service.attach(game);
        assert.equal(await service.coachAlternative('Qh8'),null);
        const result=await service.coachAlternative('e4');
        assert.equal(result?.context.position_key,(await game.identity()).position_key);
        assert.equal(result?.alternatives[0].san[0],'e4');
        assert.deepEqual(calls.find(request=>request.purpose==='selected')?.searchmoves_uci,['e2e4']);
        assert.equal(game.getSnapshot().view,'root');
    } finally {
        service.dispose();
    }
});

test('coach alternative drops a waiting request when the board revision changes',async()=>{
    const service=new AnalysisService(1);
    const game=new GameSession();
    let resolved:(status:EngineStatus)=>void=()=>{};
    const initializing=new Promise<EngineStatus>(resolve=>{resolved=resolve;});
    service.client.initialize=()=>initializing;
    const calls:SearchRequest[]=[];
    service.client.run=async request=>{calls.push(request);return snapshot(request);};
    try {
        service.attach(game);
        const pending=service.coachAlternative('e2e4');
        game.play('d4');
        resolved(ready);
        assert.equal(await pending,null);
        assert.equal(calls.some(request=>request.purpose==='selected'),false);
    } finally {
        service.dispose();
    }
});
