/** Real WASM integration/benchmark page. Does not spoof UCI or input events. */
import {GameSession} from '../domain/game.ts';
import {EngineClient} from '../engine/client.ts';
import {SearchScheduler} from '../engine/scheduler.ts';
import {profile} from '../engine/profile.ts';
import {childPosition,replay} from '../engine/uci.ts';
import {positionKey,type PositionContext} from '../domain/position.ts';
import type {SearchRequest,Snapshot} from '../engine/types.ts';
const progress=document.getElementById('progress')!,output=document.getElementById('results')!;
const cases=[{name:'opening',fen:new GameSession().node().fen},{name:'middlegame',fen:'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 6'},{name:'endgame',fen:'8/5pk1/6p1/3K4/8/5P2/6P1/8 w - - 0 40'}];
let client:EngineClient|null=null,scheduler:SearchScheduler|null=null,stopped=false,running=false;
const assert=(x:unknown)=>{if(!x)throw new Error('VERIFICATION_FAILED');};
const distribution=(values:(number|null)[])=>{const xs=values.filter((x):x is number=>x!==null&&Number.isFinite(x)).sort((a,b)=>a-b);return {n:xs.length,median:xs.length?(xs[Math.floor((xs.length-1)/2)]+xs[Math.ceil((xs.length-1)/2)])/2:null,p95:xs.length?xs[Math.ceil(xs.length*.95)-1]:null,min:xs[0]??null,max:xs.at(-1)??null};};
const results:Record<string,unknown>={kind:'REAL_STOCKFISH_WASM_WORKERS'};
function publish(){output.textContent=JSON.stringify(results,null,2);}
async function open(threads:1|2){client?.dispose();client=new EngineClient(threads,64);const status=await client.initialize();return status;}
async function spec(position:PositionContext,multipv:1|3|5,time:number,purpose:SearchRequest['purpose']='current'):Promise<SearchRequest>{const status=client!.getStatus();return {schema_version:1,request_id:crypto.randomUUID(),context:{session_id:crypto.randomUUID(),game_id:null,node_id:'root',revision:0,position_key:await positionKey(position)},position,profile:profile(status.threads===2?2:1,64),budget:{max_time_ms:time,max_depth:null,max_nodes:null},multipv,searchmoves_uci:null,purpose};}
function alive(){if(stopped)throw new Error('INTERRUPTED');}
async function measured(request:SearchRequest){alive();let first:number|null=null,firstBest:number|null=null;const start=performance.now();const value=await client!.run(request,s=>{if(s.lines.length){first??=performance.now()-start;if(s.lines.some(p=>p.rank===1))firstBest??=performance.now()-start;}},new AbortController().signal);assert(value.lines.length>0&&value.lines.every(p=>p.replay_validated));return {first_eval_ms:first,first_pv_ms:first,first_best_candidate_ms:firstBest,completed_ms:performance.now()-start,depth:value.depth,nps:value.nps,nodes:value.nodes,multipv_complete:value.multipv_complete,bestmove:value.bestmove,snapshot:value};}
async function smoke(){
 const status=await open(2);results.initialization={requested_threads:2,actual_threads:status.threads,hash_mib:status.hash_mib,fallback:status.fallback,init_ms:status.init_ms};
 const checks=[];
 for(const c of cases){progress.textContent='Verifica '+c.name;const value=await measured(await spec(new GameSession(c.fen,false).context(),3,500));checks.push({case:c.name,status:'PASS',depth:value.depth,bestmove:value.bestmove,multipv_complete:value.multipv_complete});}
 results.smoke=checks;publish();
}
async function matrix(){
 const groups:unknown[]=[],initializations:unknown[]=[];let count=0;
 for(const threads of [1,2] as const){
  const init:number[]=[];let actual=threads;
  for(let n=0;n<5;n++){alive();progress.textContent=`Inizializzazione ${threads} thread · ${n+1}/5`;const status=await open(threads);actual=status.threads as 1|2;init.push(status.init_ms!);if(actual!==threads)break;}
  initializations.push({requested_threads:threads,actual_threads:actual,status:actual===threads?'PASS':'BLOCKED',init_ms:distribution(init)});results.initialization=initializations;publish();
  if(actual!==threads)continue;
  for(const c of cases)for(const multipv of [1,3,5] as const)for(const time of [200,700]){
   const samples=[];
   for(let iteration=0;iteration<5;iteration++){alive();progress.textContent=`Campione ${++count}/180 · ${threads} thread · ${c.name} · PV ${multipv} · ${time} ms`;const req=await spec(new GameSession(c.fen,false).context(),multipv,time);samples.push(await measured(req));}
   groups.push({threads,case:c.name,multipv,budget_ms:time,n:5,first_eval_ms:distribution(samples.map(s=>s.first_eval_ms)),first_pv_ms:distribution(samples.map(s=>s.first_pv_ms)),first_best_candidate_ms:distribution(samples.map(s=>s.first_best_candidate_ms)),completed_ms:distribution(samples.map(s=>s.completed_ms)),depth:distribution(samples.map(s=>s.depth)),nps:distribution(samples.map(s=>s.nps)),nodes:distribution(samples.map(s=>s.nodes)),complete_samples:samples.filter(s=>s.multipv_complete).length});results.matrix=groups;publish();
  }
 }
}
async function cache(){
 await open(2);scheduler=new SearchScheduler(client!);const cold:number[]=[],hits:number[]=[],predictionHits:number[]=[],predictionMisses:number[]=[];let speculativeRequests=0,speculativeReused=0;
 for(let i=0;i<5;i++){
  alive();progress.textContent=`Cache e prediction · ${i+1}/5`;scheduler.cache.clear();
  const root=new GameSession().context(),req=await spec(root,1,200);let start=performance.now();const result=await scheduler.submit(req).completed;cold.push(performance.now()-start);
  start=performance.now();const hit=await scheduler.submit({...req,request_id:crypto.randomUUID(),context:{...req.context,revision:1}}).completed;hits.push(performance.now()-start);assert(hit.source==='cache');
  const future=childPosition(root,result.analysis.bestmove!);const speculative=await spec(future,1,250,'prediction');await scheduler.submit(speculative).completed;
  const next=await spec(future,1,200);start=performance.now();const reused=await scheduler.submit(next).completed;const duration=performance.now()-start;speculativeRequests++;if(reused.source==='prediction'){predictionHits.push(duration);speculativeReused++;}else predictionMisses.push(duration);
  // Deliberate off-candidate next position provides a measured miss denominator.
  const other=replay(root).moves({verbose:true}).find(m=>m.from+m.to+(m.promotion??'')!==result.analysis.bestmove)!;
  const miss=await spec(childPosition(root,other.from+other.to+(other.promotion??'')),1,200);start=performance.now();const missResult=await scheduler.submit(miss).completed;predictionMisses.push(performance.now()-start);speculativeRequests++;if(missResult.source==='prediction')speculativeReused++;
 }
 results.cache={uncached_completed_ms:distribution(cold),cache_completed_ms:distribution(hits),speculative_hit_completed_ms:distribution(predictionHits),speculative_miss_completed_ms:distribution(predictionMisses),speculative_requests:speculativeRequests,speculative_reused:speculativeReused,reuse_percent:100*speculativeReused/speculativeRequests,method:'Controlled five predicted next positions and five deliberate misses. Not a probability of human moves.',metrics:scheduler.cache.metrics};publish();scheduler.dispose();scheduler=null;client=null;
}
async function cancellation(){
 await open(2);const samples:number[]=[];
 for(let n=0;n<5;n++){alive();progress.textContent=`Cancellazione · ${n+1}/5`;const abort=new AbortController(),req=await spec(new GameSession().context(),3,3000);let stop=0;
  const pending=client!.run(req,()=>{},abort.signal);await new Promise(r=>setTimeout(r,80));stop=performance.now();abort.abort();let code='';try{await pending;}catch(e){code=e instanceof Error?e.message:'ERROR';}assert(code==='CANCELLED');samples.push(performance.now()-stop);
  const next=await measured(await spec(new GameSession().context(),1,200));assert(next.bestmove);}
 const preempt:number[]=[];scheduler=new SearchScheduler(client!);
 for(let n=0;n<5;n++){
  scheduler.cache.clear();let started:()=>void=()=>{};const seen=new Promise<void>(resolve=>{started=resolve;});const low=await spec(new GameSession().context(),3,3000,'prediction');const ticket=scheduler.submit(low,()=>started());await seen;
  const urgent=await spec(new GameSession().context(),1,200,'play');const begin=performance.now();const result=await scheduler.submit(urgent).completed;preempt.push(performance.now()-begin);assert(result.request_id===urgent.request_id&&result.analysis.bestmove);ticket.cancel();await ticket.completed.catch(()=>{});
 }
 assert(scheduler.metrics.preemptions===5);
 results.cancellation={cancel_ms:distribution(samples),consecutive_searches:5,preemption_to_play_result_ms:distribution(preempt),real_preemptions:scheduler.metrics.preemptions,status:'PASS'};publish();
}
async function execute(name:string,fn:()=>Promise<void>){if(running)return;running=true;stopped=false;for(const b of document.querySelectorAll<HTMLButtonElement>('button:not(#stop)'))b.disabled=true;
 try{await fn();progress.textContent='Completato';results[name+'_status']='PASS';}catch(error){progress.textContent=stopped?'Interrotto':'Verifica fallita';results[name+'_status']=stopped?'PARTIAL':'FAIL';results.error=error instanceof Error?error.message:'UNKNOWN_ERROR';}
 finally{scheduler?.dispose();scheduler=null;client?.dispose();client=null;running=false;for(const b of document.querySelectorAll<HTMLButtonElement>('button'))b.disabled=false;publish();}}
for(const [id,fn] of Object.entries({smoke,matrix,cache,cancel:cancellation}))document.getElementById(id)!.addEventListener('click',()=>void execute(id,fn));
document.getElementById('stop')!.addEventListener('click',()=>{stopped=true;scheduler?.dispose();client?.dispose();});
window.addEventListener('pagehide',()=>{stopped=true;scheduler?.dispose();client?.dispose();});
publish();
