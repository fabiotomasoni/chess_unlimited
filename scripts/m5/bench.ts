import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {UciEngine,type UciWorker} from '../../apps/web/src/engine/transport.ts';
import {SearchScheduler} from '../../apps/web/src/engine/scheduler.ts';
import {profile} from '../../apps/web/src/engine/profile.ts';
import {positionKey,type PositionContext} from '../../apps/web/src/domain/position.ts';
import {curriculum,exercises,fromPosition,outcome,replayExercise,solution,transition,type Attempt} from '../../apps/web/src/features/learning/model.ts';
import {plan,recommendations,summarize} from '../../apps/web/src/features/learning/adaptive.ts';
import type {SearchRequest} from '../../apps/web/src/engine/types.ts';

function cli():UciWorker{
    const child=spawn(process.execPath,['node_modules/stockfish/bin/stockfish-19-single.js'],{stdio:['pipe','pipe','ignore']});
    const lines=createInterface({input:child.stdout});
    const port:UciWorker={onmessage:null,onerror:null,onmessageerror:null,
        postMessage(message){child.stdin.write(message+'\n');},terminate(){lines.close();child.kill();}};
    lines.on('line',data=>port.onmessage?.({data}));
    child.on('error',error=>port.onerror?.(error));
    child.stdin.on('error',error=>port.onerror?.(error));
    return port;
}

function dist(values:number[]){
    const sorted=values.sort((a,b)=>a-b);
    const n=sorted.length;
    const round=(number:number)=>Number(number.toFixed(4));
    return {n,min:round(sorted[0]),median:round((sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2),
        p95:round(sorted[Math.ceil(n*.95)-1]),max:round(sorted[n-1])};
}

const local={open:[] as number[],verify:[] as number[],generate:[] as number[],profile:[] as number[],
    next:[] as number[],plan:[] as number[]};
const portfolio:Attempt[]=[];
for(let i=0;i<300;i++){
    const exercise=curriculum.exercises[i%curriculum.exercises.length];
    const start=performance.now();
    const {moves}=solution(exercise);
    const board=replayExercise(exercise);
    if(!board.moves({verbose:true}).some(move=>move.lan===moves[0]))throw new Error('INVALID_HEAD');
    local.open.push(performance.now()-start);
    const verify=performance.now();
    const actions=moves.filter((_,ply)=>ply%2===0).map(uci=>({kind:'move' as const,uci}));
    if(transition(exercise,outcome(exercise,[]),actions[0]).phase==='attempt')throw new Error('VALIDATION_FAILED');
    local.verify.push(performance.now()-verify);
    portfolio.push({id:'sample-'+i,exercise:exercise.id,started:i,updated:i,actions});
    const arrange=performance.now();
    const state=summarize(portfolio,300);
    local.profile.push(performance.now()-arrange);
    const choose=performance.now();
    recommendations(state,2);
    local.next.push(performance.now()-choose);
    const schedule=performance.now();
    plan(state,2,15);
    local.plan.push(performance.now()-schedule);
    const generate=performance.now();
    fromPosition('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',[],'w');
    local.generate.push(performance.now()-generate);
}
const engine=profile(1,64);
const scheduler=new SearchScheduler(new UciEngine(cli,engine));
const stockfish=[];
const cache:{cold:number[];warm:number[]}={cold:[],warm:[]};
const started=performance.now();
try{
    const requests:SearchRequest[]=[];
    for(const lesson of curriculum.concepts){
        const exercise=exercises.get(lesson.exercises[0])!;
        const fen=replayExercise(exercise).fen({forceEnpassantSquare:true});
        const position:PositionContext={variant:'standard',root_fen:exercise.root,moves_uci:exercise.history,
            history_complete:false,fen:exercise.history.length?fen:exercise.root};
        const context={session_id:'learning-reference',game_id:null,node_id:exercise.id,revision:0,position_key:await positionKey(position)};
        requests.push({schema_version:1,request_id:exercise.id,context,position,profile:engine,budget:{max_time_ms:250,max_depth:8,max_nodes:null},multipv:3,searchmoves_uci:null});
    }
    for(const sample of ['cold','warm'] as const){
        for(const item of requests){
            const at=performance.now();
            const value=await scheduler.submit({...item,request_id:sample+item.request_id}).completed;
            cache[sample].push(performance.now()-at);
            if(sample==='cold')stockfish.push({exercise:item.request_id,depth:value.analysis.depth,
                fen:item.position.fen,lines:value.analysis.lines.map(line=>({uci:line.moves_uci,san:line.san,score:line.score}))});
        }
    }
    const cancel=[];
    for(let i=0;i<10;i++){
        const at=performance.now();
        const ticket=scheduler.submit({...requests[i],request_id:'cancel-'+i});
        ticket.cancel();
        await ticket.completed.catch(()=>undefined);
        cancel.push(performance.now()-at);
    }
    console.log(JSON.stringify({method:'Node, real Stockfish WASM via UCI, 1 thread, Hash 64 MiB, depth cap 8, MultiPV 3',
        curriculumIterations:300,local:Object.fromEntries(Object.entries(local).map(([key,values])=>[key,dist(values)])),
        stockfish,engineMs:performance.now()-started,cache:{hits:scheduler.cache.metrics.hits,misses:scheduler.cache.metrics.misses,
            cold:dist(cache.cold),warm:dist(cache.warm)},cancel:dist(cancel)},null,2));
}finally{scheduler.dispose();}
