import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {importPgn} from '../../apps/web/src/domain/pgn.ts';
import {Chess} from 'chess.js';
import {GameSession} from '../../apps/web/src/domain/game.ts';
import {ReviewEngine,coachReviewPayload} from '../../apps/web/src/features/review/engine.ts';
import {captureGame,classify,lineEvidence,positionScore,reviewId,reviewPlan,statistics,RULE_VERSION,type ReviewGame} from '../../apps/web/src/features/review/model.ts';
import {SearchScheduler} from '../../apps/web/src/engine/scheduler.ts';
import {profile} from '../../apps/web/src/engine/profile.ts';
import {EngineError,type EnginePort,type SearchRequest,type Snapshot,type Delivery,type Score} from '../../apps/web/src/engine/types.ts';
import corpus from './fixtures/games.json' with {type:'json'};

const p=profile(1,64);
const score=(value:number):Score=>({kind:'cp',value,pov:'white',bound:'exact'});
function synthetic(query:SearchRequest,value=0,depth=query.budget.max_depth??8):Snapshot{
    const board=new Chess(query.position.fen);
    const eligible=board.moves({verbose:true}).filter(move=>!query.searchmoves_uci||query.searchmoves_uci.includes(move.lan));
    const lines=eligible.slice(0,query.multipv).map((move,i)=>({rank:i+1,root_move_uci:move.lan,moves_uci:[move.lan],san:[move.san],
        score:score(value),depth,seldepth:depth,nodes:10,nps:1000,replay_validated:true as const}));
    return {schema_version:1,request_id:query.request_id,context:query.context,position:query.position,profile:query.profile,
        engine_name:'Synthetic fixture',worker_epoch:1,multipv_requested:query.multipv,multipv_complete:true,lines,
        depth,elapsed_ms:1,nodes:10,nps:1000,stage:'refined',stop_reason:'budget',bestmove:lines[0]?.root_move_uci??null,ponder:null,
        quality:{budget_ms:query.budget.max_time_ms,stable_best_depths:3,validated:true}};
}
const wrap=(snapshot:Snapshot):Delivery=>({request_id:snapshot.request_id,context:snapshot.context,analysis:snapshot,source:'engine'});
const getGame=(id:string)=>corpus.games.find(game=>game.id===id)! as ReviewGame;
function transport():EnginePort{
    return {async initialize(){return {state:'ready',threads:1,hash_mib:64,fallback:false,init_ms:0,error:null};},
        async run(request,progress,signal){if(signal.aborted)throw new EngineError('CANCELLED');const value=synthetic(request);progress(value);return value;},dispose(){}};
}

test('112 independent positions agree with Chess.js legality, SAN, FEN and terminal status',async()=>{
    assert.equal(new Set(corpus.cases.map(c=>c.before)).size,corpus.cases.length);
    assert.ok(corpus.cases.length>=80);
    const imported=importPgn(readFileSync('tests/m4/fixtures/fools-mate.pgn','utf8'));
    assert.deepEqual(captureGame(imported).moves,getGame('fools-mate').moves);
    assert.equal(captureGame(imported).result,'0-1');
    for(const game of corpus.games){
        const plan=await reviewPlan(game as ReviewGame);
        for(const c of corpus.cases.filter(c=>c.game===game.id)){
            const ply=plan[c.index];
            assert.equal(ply.position.fen,c.before);
            assert.equal(ply.after.fen,c.after);
            assert.equal(ply.move.lan,c.uci);
            assert.equal(ply.move.san,c.san);
            assert.equal(ply.forced,c.legal_count===1);
            assert.equal(!!ply.terminal,!!c.terminal);
        }
    }
});

test('captures the live line independently of the viewed branch and does not mutate it',async()=>{
    const session=new GameSession();
    const first=session.play('e4'),second=session.play('e5');
    session.navigate(first.id);
    const before=session.serialize();
    const game=captureGame(session);
    assert.deepEqual(game.moves,['e2e4','e7e5']);
    const plan=await reviewPlan(game);
    assert.equal(plan[1].after.fen,second.fen);
    assert.deepEqual(session.serialize(),before);
});

test('pause, restore, deep refinement, terminal graph and cache reuse with an injected transport',async()=>{
    const scheduler=new SearchScheduler(transport());
    try{
        const header={game:getGame('fools-mate'),engine:p,preset:'standard' as const,version:RULE_VERSION};
        const id=await reviewId(header);
        const engine=await ReviewEngine.restore(id,header,scheduler);
        const stop=engine.subscribe(()=>{
            if(engine.snapshot().rows.length===1&&engine.snapshot().state==='running')engine.pause();
        });
        await engine.run();
        stop();
        assert.equal(engine.snapshot().state,'paused');
        assert.equal(engine.snapshot().rows.length,1);
        const resumed=await ReviewEngine.restore(id,header,scheduler,engine.snapshot());
        await resumed.run();
        assert.equal(resumed.snapshot().state,'complete');
        assert.equal(resumed.snapshot().rows.length,4);
        assert.equal(positionScore(4,resumed.snapshot().rows,resumed.plies)?.kind,'terminal');
        assert.equal(resumed.snapshot().rows[0].index,0);
        const packed=await coachReviewPayload(header,id,resumed.plies[0],resumed.snapshot().rows[0],resumed.snapshot().rows[1].best,3);
        assert.equal(packed.packet.position.moves_uci[0],'f2f3');
        assert.equal(packed.parent.context.revision,packed.packet.context.revision);
        assert.equal(packed.parent.position.moves_uci.length,0);
        const repeat=await ReviewEngine.restore(id,header,scheduler);
        const before=scheduler.cache.metrics.hits;
        await repeat.run();
        assert.ok(scheduler.cache.metrics.hits>before);
        assert.ok(statistics(resumed.plies,resumed.snapshot().rows).find(group=>group.key==='w'));
    }finally{scheduler.dispose();}
});

test('in-flight cancellation never commits a row',async()=>{
    const base=transport();
    let started:()=>void=()=>{};
    const entered=new Promise<void>(resolve=>{started=resolve;});
    const hanging:EnginePort={...base,run(_request,_progress,signal){
        started();
        return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new EngineError('CANCELLED')),{once:true}));
    }};
    const scheduler=new SearchScheduler(hanging);
    try{
        const header={game:getGame('fools-mate'),engine:p,preset:'quick' as const,version:RULE_VERSION};
        const engine=await ReviewEngine.restore(await reviewId(header),header,scheduler);
        const running=engine.run();
        await entered;
        engine.cancel();
        await running;
        assert.equal(engine.snapshot().rows.length,0);
        assert.equal(engine.snapshot().state,'cancelled');
    }finally{scheduler.dispose();}
});

test('evaluates centipawn impact relative to the starting position and rejects mismatched depths and bounds',async()=>{
    const [ply]=await reviewPlan(getGame('fools-mate'));
    const q:SearchRequest={schema_version:1,request_id:'review',position:ply.position,profile:p,context:{
        session_id:'fixture',game_id:'fixture',node_id:'0',revision:0,position_key:'a'.repeat(64)},
        budget:{max_depth:10,max_time_ms:200,max_nodes:null},multipv:1,purpose:'review',searchmoves_uci:['e2e4']};
    const played={...q,searchmoves_uci:[ply.move.lan]};
    const sample=(a:number,b:number)=>classify(ply,wrap(synthetic(q,a)),wrap(synthetic(played,b)),'deep','standard');
    assert.equal(sample(0,-300).grade,'Grave errore');
    assert.notEqual(sample(1000,700).grade,'Grave errore');
    assert.notEqual(sample(-700,-1000).grade,'Grave errore');
    assert.equal(classify(ply,wrap(synthetic(q,0)),wrap(synthetic(played,-300,9)),'deep','standard').confirmed,false);
    assert.equal(classify({...ply,forced:true},wrap(synthetic(q,0)),null,'scan','quick').grade,'Mossa forzata');
    const actual=synthetic(played,-300);
    const bound={...actual,lines:[{...actual.lines[0],score:{kind:'cp',value:-300,bound:'lower',pov:'white'} as const}]};
    assert.equal(classify(ply,wrap(synthetic(q,0)),wrap(bound),'deep','standard').grade,'Indeterminata');
});

test('line evidence separates double check, real promotion and mating positions from geometrical assumptions',()=>{
    const double=lineEvidence('4k3/8/8/8/8/3B4/4R3/4K3 w - - 0 1',[]);
    assert.equal(double.motifs.length,0);
    const promotion=getGame('promotion');
    assert.ok(lineEvidence(promotion.root,promotion.moves).motifs.some(item=>item.name.startsWith('Promozione')));
    const mate=getGame('fools-mate');
    assert.ok(lineEvidence(mate.root,mate.moves).motifs.some(item=>item.name.startsWith('Matto')));
});
