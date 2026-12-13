import {classify,reviewPlan,type ReviewGame} from '../../apps/web/src/features/review/model.ts';
import {profile} from '../../apps/web/src/engine/profile.ts';
import type {Delivery,Pv,Snapshot} from '../../apps/web/src/engine/types.ts';
import fixture from '../../tests/m4/fixtures/games.json' with {type:'json'};
import reference from '../../benchmarks/reports/m4/references.json' with {type:'json'};

const game=fixture.games.find(entry=>entry.id==='synthetic-40')! as ReviewGame;
const plan=await reviewPlan(game);
const cases=reference.rows.map(row=>{
    const ply=plan[row.index];
    const p=profile(1,64);
    const context={session_id:'synthetic',game_id:null,node_id:null,revision:0,position_key:'0'.repeat(64)};
    const delivery=(line:Pv):Delivery=>{
        const analysis:Snapshot={schema_version:1,request_id:'reference',context,position:ply.position,
            worker_epoch:1,engine_name:'Stockfish reference',profile:p,multipv_requested:1,multipv_complete:true,
            lines:[line],depth:line.depth,elapsed_ms:0,nodes:line.nodes,nps:line.nps,stage:'refined',
            stop_reason:'budget',bestmove:line.root_move_uci,ponder:null,
            quality:{budget_ms:750,stable_best_depths:3,validated:true}};
        return {request_id:'reference',context,analysis,source:'engine'};
    };
    return {ply,best:delivery(row.best as Pv),played:row.constrained?delivery(row.constrained as Pv):null};
});
const samples=[];
for(let run=0;run<20;run++)for(const {ply,best,played} of cases){
    const start=performance.now();
    classify(ply,best,played,'deep','standard');
    samples.push(performance.now()-start);
}
samples.sort((a,b)=>a-b);
const n=samples.length;
console.log(JSON.stringify({method:'Classifier and line evidence with recorded Stockfish PV and reconstructed metadata',
    n,min:samples[0],median:(samples[n/2-1]+samples[n/2])/2,p95:samples[Math.ceil(n*.95)-1],max:samples.at(-1)},null,2));
