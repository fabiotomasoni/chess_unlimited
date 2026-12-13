import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {UciEngine,type UciWorker} from '../../apps/web/src/engine/transport.ts';
import {SearchScheduler} from '../../apps/web/src/engine/scheduler.ts';
import {profile} from '../../apps/web/src/engine/profile.ts';
import {ReviewEngine} from '../../apps/web/src/features/review/engine.ts';
import {PRESETS,RULE_VERSION,reviewId,statistics,lineEvidence,type Preset,type ReviewGame} from '../../apps/web/src/features/review/model.ts';
import corpus from '../../tests/m4/fixtures/games.json' with {type:'json'};

function cli():UciWorker{
    const processHandle=spawn(process.execPath,['node_modules/stockfish/bin/stockfish-19-single.js'],{stdio:['pipe','pipe','ignore']});
    const lines=createInterface({input:processHandle.stdout});
    const worker:UciWorker={
        onmessage:null,onerror:null,onmessageerror:null,
        postMessage(command){processHandle.stdin.write(command+'\n');},
        terminate(){lines.close();processHandle.kill();},
    };
    lines.on('line',data=>worker.onmessage?.({data}));
    processHandle.on('error',error=>worker.onerror?.(error));
    processHandle.stdin.on('error',error=>worker.onerror?.(error));
    return worker;
}
function dist(values:number[]){
    const sorted=[...values].sort((a,b)=>a-b);
    const n=sorted.length;
    return n?{n,min:sorted[0],median:(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2,
        p95:sorted[Math.ceil(n*.95)-1],max:sorted.at(-1)}:null;
}
const config=profile(1,64);
const raw=new UciEngine(cli,config);
const scheduler=new SearchScheduler(raw);
const groups=[];
const references=[];
try{
    await raw.initialize();
    const plan:[string,Preset][]=process.argv.includes('--smoke')?
        [['fools-mate','quick'],['promotion','standard'],['stalemate','quick'],['castle','quick'],['en-passant','quick']]:
        [['synthetic-40','quick'],['synthetic-40','standard'],['synthetic-40','deep'],
         ['synthetic-80','quick'],['synthetic-120','quick'],['synthetic-192','quick']];
    for(const [id,preset] of plan){
        const descriptor=corpus.games.find(g=>g.id===id)! as ReviewGame;
        const header={game:descriptor,preset,engine:config,version:RULE_VERSION};
        const key=await reviewId(header);
        scheduler.cache.clear();
        for(const cache of (process.argv.includes('--smoke')?['cold']:['cold','warm'])){
            const engine=await ReviewEngine.restore(key,header,scheduler);
            const started=performance.now();
            let first=0, verified=0, scan=0, count=0, previous=started;
            const intervals:number[]=[];
            const off=engine.subscribe(()=>{
                const value=engine.snapshot(),now=performance.now();
                if(value.rows.length>count){intervals.push(now-previous);previous=now;count=value.rows.length;first ||= now-started;}
                if(!verified&&value.rows.some(row=>row.confirmed))verified=now-started;
                if(value.phase==='deep')scan ||= now-started;
            });
            const initial={...scheduler.cache.metrics};
            await engine.run();
            const elapsed=performance.now()-started;
            off();
            const result=engine.snapshot();
            assert.equal(result.state,'complete',result.error??undefined);
            assert.equal(result.rows.length,descriptor.moves.length);
            const summaryStart=performance.now();
            statistics(engine.plies,result.rows);
            const summary=performance.now()-summaryStart;
            const extraction=[];
            for(const [index,row] of result.rows.entries()){
                const line=row.played?.alternatives[0]??row.best.alternatives[0];
                if(line){
                    const start=performance.now();
                    lineEvidence(engine.plies[index].position.fen,line.moves_uci);
                    extraction.push(performance.now()-start);
                }
            }
            const hits=scheduler.cache.metrics.hits-initial.hits,misses=scheduler.cache.metrics.misses-initial.misses;
            groups.push({id,preset,cache,plies:result.rows.length,first_ms:first,first_confirmed_ms:verified||null,scan_ms:scan,complete_ms:elapsed,
                plies_per_s:result.rows.length*1000/elapsed,scan_intervals_ms:dist(intervals),
                depths:dist(result.rows.map(row=>row.depth)),confirmed:result.rows.filter(row=>row.confirmed).length,
                refined:result.deepDone.length,hits,misses,hit_rate:hits/(hits+misses),summary_ms:summary,evidence_replay_ms:dist(extraction)});
            if(id==='synthetic-40'&&preset==='standard'&&cache==='cold'){
                for(const [i,row] of result.rows.entries()){
                    references.push({index:i,fen:engine.plies[i].position.fen,played:descriptor.moves[i],best:row.best.alternatives[0],
                        constrained:row.played?.alternatives[0]??null,depth:row.depth,grade:row.grade,confirmed:row.confirmed});
                }
            }
            process.stderr.write(`${id} ${preset} ${cache}: ${Math.round(elapsed)} ms\n`);
        }
    }
    const cancelGame=corpus.games[0] as ReviewGame;
    const resumeHeader={game:cancelGame,preset:'quick' as const,engine:config,version:RULE_VERSION};
    const canceled=await ReviewEngine.restore(await reviewId(resumeHeader),resumeHeader,scheduler);
    const interrupted:number[]=[];
    const resumed:number[]=[];
    const drain:number[]=[];
    scheduler.cache.clear();
    for(let i=0;i<3;i++){
        const pending=await ReviewEngine.restore(await reviewId(resumeHeader),resumeHeader,scheduler);
        const running=pending.run();
        while(!scheduler.activePurpose&&pending.busy)await new Promise(resolve=>setTimeout(resolve,1));
        const start=performance.now();
        pending.cancel();
        await running;
        while(scheduler.activePurpose)await new Promise(resolve=>setTimeout(resolve,1));
        drain.push(performance.now()-start);
        assert.equal(pending.snapshot().rows.length,0);
    }
    for(let i=0;i<3;i++){
        const before=canceled.snapshot().rows.length;
        const start=performance.now();
        let stop=0;
        const off=canceled.subscribe(()=>{
            if(canceled.snapshot().state==='running'&&canceled.snapshot().rows.length>before){
                stop=performance.now();
                canceled.pause();
            }
        });
        await canceled.run();
        off();
        assert.equal(canceled.snapshot().state,'paused');
        interrupted.push(performance.now()-stop);
        resumed.push(stop-start);
    }
    console.log(JSON.stringify({method:'Stockfish WASM via UCI process, production scheduler and review engine, one thread Hash 64 MiB',
        presets:PRESETS,groups,references,cancellation_ms:dist(interrupted),resume_first_row_ms:dist(resumed),inflight_drain_ms:dist(drain)},null,2));
}finally{scheduler.dispose();}
