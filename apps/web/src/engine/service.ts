import {EngineClient} from './client.ts';
import {SearchScheduler,type Ticket} from './scheduler.ts';
import {BUDGETS,LEVELS,PREDICTION_CANDIDATES,profile,type Level} from './profile.ts';
import {childPosition,terminalScore,replay} from './uci.ts';
import {positionKey,type PositionContext} from '../domain/position.ts';
import {GameSession,type Shape} from '../domain/game.ts';
import {compareAssessments,type Assessment} from './assessment.ts';
import type {ContextRef,Delivery,EngineStatus,Profile,Purpose,Score,SearchRequest,Snapshot} from './types.ts';
import {contextRef} from './types.ts';
import {evidencePacket} from './evidence.ts';
export type Mode='analysis'|'training'|'computer';
export type Prediction=Readonly<{move:string;position_key:string;analysis:Snapshot;source:Delivery['source']}>;
export type AnalysisView=Readonly<{engine:EngineStatus;enabled:boolean;mode:Mode;human:'w'|'b';level:Level;multipv:1|3|5;assistance:boolean;arrows:boolean;predictionEnabled:boolean;phase:'waiting'|'quick'|'deep'|'idle'|'done'|'terminal'|'error';delivery:Delivery|null;score:Score|null;predictions:readonly Prediction[];assessment:Assessment|null;assessmentProof:Readonly<{parent:Delivery;played:Delivery|null}>|null;computerThinking:boolean;historyPaused:boolean;error:string|null;revision:number;metrics:Readonly<{first_eval_ms:number|null;first_pv_ms:number|null;first_best_ms:number|null;cache_hits:number;cache_misses:number;prediction_hits:number;prediction_stored:number;queue:number}>}>;
const EMPTY:readonly Shape[]=Object.freeze([]);
export class AnalysisService{
 readonly client:EngineClient;readonly scheduler:SearchScheduler;
 private game:GameSession|null=null;private unsubscribe:(()=>void)|null=null;private listeners=new Set<()=>void>();private generation=0;private tickets=new Set<Ticket>();private idle:ReturnType<typeof setTimeout>|null=null;private publishTimer:ReturnType<typeof setTimeout>|null=null;private disposed=false;private updateQueued=false;private started=0;
 private value:AnalysisView;private shapes:readonly Shape[]=EMPTY;private shapeKey='';
 constructor(threads:1|2=2,hash:32|64=64,enabled=true){
  this.client=new EngineClient(threads,hash);this.scheduler=new SearchScheduler(this.client);
  this.value={engine:this.client.getStatus(),enabled,mode:'analysis',human:'w',level:'club',multipv:3,assistance:false,arrows:true,predictionEnabled:true,phase:'waiting',delivery:null,score:null,predictions:[],assessment:null,assessmentProof:null,computerThinking:false,historyPaused:false,error:null,revision:0,metrics:{first_eval_ms:null,first_pv_ms:null,first_best_ms:null,cache_hits:0,cache_misses:0,prediction_hits:0,prediction_stored:0,queue:0}};
  this.client.subscribe(()=>{const engine=this.client.getStatus();this.patch({engine,...(engine.state==='error'?{error:engine.error,phase:'error' as const}:{})});});
 }
 getSnapshot=()=>this.value;subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn);};};
 private patch(patch:Partial<AnalysisView>,immediate=false){if(this.disposed)return;const cache=this.scheduler.cache.metrics;
  this.value=Object.freeze({...this.value,...patch,revision:this.value.revision+1,metrics:Object.freeze({...this.value.metrics,...patch.metrics,cache_hits:cache.hits,cache_misses:cache.misses,prediction_hits:cache.speculative_hits,prediction_stored:cache.speculative_stored,queue:this.scheduler.queued})});
  if(immediate){if(this.publishTimer!==null){clearTimeout(this.publishTimer);this.publishTimer=null;}for(const fn of this.listeners)fn();}
  else if(this.publishTimer===null)this.publishTimer=setTimeout(()=>{this.publishTimer=null;for(const fn of this.listeners)fn();},32);
 }
 attach(game:GameSession){this.unsubscribe?.();this.game=game;this.unsubscribe=game.subscribe(()=>this.changed());this.changed();return()=>{if(this.game===game){this.unsubscribe?.();this.unsubscribe=null;this.game=null;this.cancel();}};}
 private cancel(){this.generation++;for(const ticket of this.tickets)ticket.cancel();this.tickets.clear();if(this.idle!==null)clearTimeout(this.idle);this.idle=null;this.shapes=EMPTY;this.shapeKey='';}
 private changed(){this.cancel();this.started=performance.now();this.patch({delivery:null,score:null,predictions:[],assessment:null,assessmentProof:null,error:null,phase:'waiting',computerThinking:false,metrics:{...this.value.metrics,first_eval_ms:null,first_pv_ms:null,first_best_ms:null}},true);
  if(!this.updateQueued){this.updateQueued=true;queueMicrotask(()=>{this.updateQueued=false;void this.analyze(this.generation);});}
 }
 setEnabled(enabled:boolean){this.patch({enabled},true);this.changed();}
 setMode(mode:Mode){this.patch({mode},true);this.changed();}
 configure(options:Partial<Pick<AnalysisView,'human'|'level'|'multipv'|'assistance'|'arrows'|'predictionEnabled'>>){const reanalyze=options.human!==undefined||options.level!==undefined||options.multipv!==undefined||options.predictionEnabled!==undefined;this.patch(options,true);if(reanalyze)this.changed();else this.updateShapes();}
 private current(gen:number,ref:ContextRef){const game=this.game,snapshot=game?.getSnapshot();return !this.disposed&&gen===this.generation&&game?.sessionId===ref.session_id&&snapshot?.revision===ref.revision&&snapshot.view===ref.node_id;}
 private async spec(context:PositionContext,ref:ContextRef,purpose:Purpose,time:number,multipv:1|3|5,config:Profile,searchmoves:string[]|null=null,maxDepth:number|null=null):Promise<SearchRequest>{return {schema_version:1,request_id:crypto.randomUUID(),context:{...contextRef(ref),position_key:await positionKey(context)},position:context,profile:config,budget:{max_time_ms:time,max_depth:maxDepth,max_nodes:null},multipv,searchmoves_uci:searchmoves,purpose};}
 private async run(request:SearchRequest,progress:(value:Delivery)=>void=()=>{},signal?:AbortSignal){
  signal?.throwIfAborted();
  const ticket=this.scheduler.submit(request,progress);
  this.tickets.add(ticket);
  signal?.addEventListener('abort',ticket.cancel,{once:true});
  try{return await ticket.completed;}finally{
   signal?.removeEventListener('abort',ticket.cancel);
   this.tickets.delete(ticket);
  }
 }
 private async analyze(gen:number){const game=this.game;if(!game)return;
  const snapshot=game.getSnapshot(),computer=this.value.mode==='computer',history=snapshot.view!==snapshot.live;
  const computerTurn=computer&&!history&&game.turn()!==this.value.human;
  this.patch({historyPaused:computer&&history});
  if(!this.value.enabled&&!computerTurn)return;
  const identity=await game.identity();if(!this.current(gen,identity))return;
  const terminal=game.status();if(terminal.terminal){this.patch({phase:'terminal',score:{kind:'terminal',outcome:terminal.result==='1/2-1/2'?'draw':terminal.result==='1-0'?'white_win':'black_win',reason:terminal.reason},historyPaused:false},true);return;}
  try{
   const engine=await this.client.initialize();if(!this.current(gen,identity))return;
   const config=profile(engine.threads===2?2:1,engine.hash_mib===32?32:64);
   if(computerTurn){await this.computerMove(gen,identity,config);return;}
   const apply=(delivery:Delivery)=>{if(!this.current(gen,identity)||delivery.context.position_key!==identity.position_key||delivery.analysis.context.position_key!==identity.position_key)return;
    const score=delivery.analysis.lines.find(p=>p.rank===1)?.score??this.value.score;const first=delivery.analysis.lines.length?performance.now()-this.started:null;
    this.patch({delivery,score,metrics:{...this.value.metrics,first_eval_ms:this.value.metrics.first_eval_ms??(score?first:null),first_pv_ms:this.value.metrics.first_pv_ms??first,first_best_ms:this.value.metrics.first_best_ms??(delivery.analysis.lines.some(p=>p.rank===1)?first:null)}});this.updateShapes();
   };
   this.patch({phase:'quick'});const purpose=history?'selected':'current';
   const quick=await this.spec(identity.position,identity,purpose,BUDGETS.quick,this.value.multipv,config);if(!this.current(gen,identity))return;await this.run(quick,apply);if(!this.current(gen,identity))return;
   this.patch({phase:'deep'});const deep=await this.spec(identity.position,identity,purpose,BUDGETS.deep,this.value.multipv,config);if(!this.current(gen,identity))return;const result=await this.run(deep,apply);if(!this.current(gen,identity))return;
   this.patch({phase:'done'});if(this.value.mode!=='analysis')void this.evaluateMove(gen,identity,config);if(!history&&this.value.predictionEnabled)void this.predict(gen,identity,result.analysis,config);
   this.idle=setTimeout(()=>{if(!this.current(gen,identity))return;this.patch({phase:'idle'});void this.spec(identity.position,identity,'refine',BUDGETS.idle,this.value.multipv,config).then(request=>this.current(gen,identity)?this.run(request,apply):null).then(()=>{if(this.current(gen,identity))this.patch({phase:'done'});}).catch(()=>{});},750);
  }catch(error){if(!this.current(gen,identity))return;const code=error instanceof Error?error.message:'ENGINE_ERROR';if(code==='CANCELLED'||code==='BACKPRESSURE')return;this.patch({phase:'error',error:code,computerThinking:false},true);}
 }
 private async computerMove(gen:number,ref:Awaited<ReturnType<GameSession['identity']>>,config:Profile){const game=this.game!;const level=LEVELS[this.value.level],mode=this.value.mode;
  this.patch({computerThinking:true,phase:'quick'});const request=await this.spec(ref.position,ref,'play',level.budget.max_time_ms,1,profile(config.threads,config.hash_mib,level.skill),null,level.budget.max_depth);
  if(!this.current(gen,ref))return;
  const result=await this.run(request);if(!this.current(gen,ref)||this.value.mode!==mode||game.getSnapshot().view!==game.getSnapshot().live||game.status().terminal||game.turn()===this.value.human)return;
  const best=result.analysis.bestmove;if(!best)throw new Error('COMPUTER_MOVE_UNAVAILABLE');game.play(best);
 }
 private async predict(gen:number,ref:Awaited<ReturnType<GameSession['identity']>>,snapshot:Snapshot,config:Profile){
  for(const candidate of snapshot.lines.slice(0,PREDICTION_CANDIDATES)){
   if(!this.current(gen,ref))return;try{
    const position=childPosition(ref.position,candidate.root_move_uci);if(terminalScore(replay(position)))continue;
    const request=await this.spec(position,{...ref,node_id:null},'prediction',BUDGETS.prediction,this.value.multipv,config);if(!this.current(gen,ref))return;
    const result=await this.run(request);if(!this.current(gen,ref))return;
    const prediction={move:candidate.root_move_uci,position_key:request.context.position_key,analysis:result.analysis,source:result.source};
    this.patch({predictions:[...this.value.predictions.filter(p=>p.move!==prediction.move),prediction]});
   }catch(error){if(error instanceof Error&&error.message==='CANCELLED')return;}
  }
 }
 private async evaluateMove(gen:number,ref:Awaited<ReturnType<GameSession['identity']>>,config:Profile,signal?:AbortSignal){
  const game=this.game!,node=game.node();
  if(!node.parent||signal?.aborted)return;
  const current=()=>this.current(gen,ref)&&!signal?.aborted;
  const parentPosition={...ref.position,moves_uci:ref.position.moves_uci.slice(0,-1),fen:game.node(node.parent).fen};const parentRef={...ref,node_id:node.parent};const bestDepths=new Map<number,Snapshot>(),playedDepths=new Map<number,Snapshot>();
  const collect=(map:Map<number,Snapshot>)=>(delivery:Delivery)=>{if(!current()||!delivery.analysis.multipv_complete)return;map.set(delivery.analysis.depth,delivery.analysis);if(this.value.assessmentProof)return;const result=compareAssessments(bestDepths,playedDepths,node.uci,node.move!.color as 'w'|'b');if(result)this.patch({assessment:result});};
  try{
   const unrestricted=await this.spec(parentPosition,parentRef,'assessment',BUDGETS.assessment,1,config);if(!current())return;const best=await this.run(unrestricted,collect(bestDepths),signal);if(best.analysis.multipv_complete)bestDepths.set(best.analysis.depth,best.analysis);
   const restricted=await this.spec(parentPosition,parentRef,'assessment',BUDGETS.assessment,1,config,[node.uci]);if(!current())return;const played=await this.run(restricted,collect(playedDepths),signal);if(played.analysis.multipv_complete)playedDepths.set(played.analysis.depth,played.analysis);
   if(!current())return;const result=compareAssessments(bestDepths,playedDepths,node.uci,node.move!.color as 'w'|'b');const parentAnalysis=result?.depth==null?null:bestDepths.get(result.depth);const playedAnalysis=result?.depth==null?null:playedDepths.get(result.depth);
   this.patch({assessmentProof:{parent:parentAnalysis?{...best,analysis:parentAnalysis}:best,played:playedAnalysis?{...played,analysis:playedAnalysis}:null},assessment:result??{state:'provisional',label:'Valutazione provvisoria',loss_cp:null,before:best.analysis.lines[0]?.score??null,played:played.analysis.lines[0]?.score??null,after:this.value.score,depth:null,reason:'Nessuna profondità completata comune disponibile; punteggi non sottratti.',evidence_ids:[best.analysis.request_id,played.analysis.request_id]}});
  }catch{if(current())this.patch({assessment:{state:'unavailable',label:'Confronto non disponibile',loss_cp:null,before:null,played:null,after:null,depth:null,reason:'Ricerca cancellata o non affidabile.',evidence_ids:[]}});}
 }

 async coachComparison(signal:AbortSignal){
  const game=this.game,gen=this.generation;
  if(!game||!this.value.enabled||this.value.computerThinking||signal.aborted)return;
  const identity=await game.identity();
  if(!this.current(gen,identity)||signal.aborted||this.value.assessmentProof)return;
  const engine=await this.client.initialize();
  if(!this.current(gen,identity)||signal.aborted||this.value.computerThinking)return;
  await this.evaluateMove(gen,identity,profile(engine.threads===2?2:1,engine.hash_mib===32?32:64),signal);
 }
 async coachAlternative(notation:string,signal?:AbortSignal){
  const game=this.game,gen=this.generation;
  if(!game||!this.value.enabled||signal?.aborted)return null;
  const normalized=notation.replace(/0/g,'O').replace(/[+#]$/,'');
  const move=game.legalMoves().find(candidate=>candidate.san.replace(/[+#]$/,'')===normalized||candidate.from+candidate.to+(candidate.promotion??'')===normalized);
  if(!move)return null;
  const uci=move.from+move.to+(move.promotion??'');
  const identity=await game.identity();
  if(!this.current(gen,identity)||this.value.computerThinking||signal?.aborted)return null;
  const status=await this.client.initialize();
  if(!this.current(gen,identity)||this.value.computerThinking||signal?.aborted)return null;
  const request=await this.spec(identity.position,identity,'selected',BUDGETS.assessment,1,
   profile(status.threads===2?2:1,status.hash_mib===32?32:64),[uci]);
  if(!this.current(gen,identity)||signal?.aborted)return null;
  const result=await this.run(request,undefined,signal);
  return this.current(gen,identity)&&!signal?.aborted?evidencePacket(result):null;
 }
 get inputDisabled(){const game=this.game;if(!game)return false;return this.value.mode==='computer'&&(game.getSnapshot().view!==game.getSnapshot().live||game.turn()!==this.value.human);}
 get assistanceVisible(){return this.value.mode!=='computer'||this.value.assistance;}
 private updateShapes(){
  const lines=this.value.delivery?.analysis.lines??[];const shapes:Shape[]=[];
  if(this.value.arrows&&this.assistanceVisible){for(const line of lines.slice(0,2))shapes.push({orig:line.root_move_uci.slice(0,2),dest:line.root_move_uci.slice(2,4),brush:line.rank===1?'engineBest':'engineAlt'});const reply=lines[0]?.moves_uci[1];if(reply)shapes.push({orig:reply.slice(0,2),dest:reply.slice(2,4),brush:'engineReply'});}
  const key=JSON.stringify(shapes);if(key!==this.shapeKey){this.shapeKey=key;this.shapes=Object.freeze(shapes);}
 }
 get autoShapes(){return this.shapes;}
 explore(moves:readonly string[]){if(!this.game)return;const copy=GameSession.fromStudy(this.game.serialize());
  for(const move of moves)copy.play(move);return copy;
 }
 undo(){const game=this.game;if(!game)return;this.cancel();if(this.value.mode==='computer'&&game.node(game.getSnapshot().live).move?.color!==this.value.human)game.undo();game.undo();}
 async restart(threads:1|2=2,hash:32|64=64){this.cancel();this.scheduler.cancelAll();await this.client.restart(threads,hash);this.changed();}
 dispose(){if(this.disposed)return;this.disposed=true;this.cancel();this.unsubscribe?.();this.unsubscribe=null;if(this.publishTimer!==null)clearTimeout(this.publishTimer);this.publishTimer=null;this.scheduler.dispose();this.disposed=true;this.listeners.clear();}
}
