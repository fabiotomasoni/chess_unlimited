/** UCI state machine. Runs in the coordinator Worker; unit tests inject a transport. */
import type {EnginePort,EngineStatus,Profile,Pv,SearchRequest,Snapshot} from './types.ts';
import {EngineError} from './types.ts';
import {positionKey} from '../domain/position.ts';
import {Chess} from 'chess.js';
import {isUci,parseInfo,parseOption,replay,terminalScore} from './uci.ts';
export interface UciWorker{postMessage(message:string):void;terminate():void;onmessage:((event:{data:unknown})=>void)|null;onerror:((event:unknown)=>void)|null;onmessageerror:((event:unknown)=>void)|null}
type Waiter={matches:(line:string)=>boolean;resolve:(line:string)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>};
export class UciEngine implements EnginePort{
 private worker:UciWorker|null=null;private waits=new Set<Waiter>();private listeners=new Set<(line:string)=>void>();private options=new Map<string,NonNullable<ReturnType<typeof parseOption>>>();
 private configured=new Map<string,number|boolean>();private lastSession='';
 private failed:EngineError|null=null;private busy=false;private disposed=false;private initialized:Promise<EngineStatus>|null=null;
 private engineName='';private initMs:number|null=null;
 constructor(privateFactory:()=>UciWorker,privateProfile:Profile,privateEpoch=1,privateTimeouts={handshake:60000,ready:8000,stop:1500}){this.factory=privateFactory;this.profile=privateProfile;this.epoch=privateEpoch;this.timeouts=privateTimeouts;}
 private factory:()=>UciWorker;readonly profile:Profile;readonly epoch:number;private timeouts:{handshake:number;ready:number;stop:number};
 status(state:EngineStatus['state'],error:string|null=null):EngineStatus{return {state,threads:this.profile.threads,hash_mib:this.profile.hash_mib,fallback:false,init_ms:this.initMs,error};}
 private send(line:string){if(this.failed)throw this.failed;if(!this.worker||this.disposed)throw new EngineError('ENGINE_DISPOSED');this.worker.postMessage(line);}
 private failure(code:string){if(this.failed)return;this.failed=new EngineError(code);for(const w of this.waits){clearTimeout(w.timer);w.reject(this.failed);}this.waits.clear();this.worker?.terminate();this.worker=null;}
 private wait(matches:(line:string)=>boolean,timeout:number){if(this.failed)return Promise.reject(this.failed);return new Promise<string>((resolve,reject)=>{const waiter:Waiter={matches,resolve,reject,timer:setTimeout(()=>{this.waits.delete(waiter);this.failure('UCI_TIMEOUT');reject(new EngineError('UCI_TIMEOUT'));},timeout)};this.waits.add(waiter);});}
 private barrier(){const ack=this.wait(s=>s==='readyok',this.timeouts.ready);this.send('isready');return ack;}
 initialize():Promise<EngineStatus>{
  if(this.initialized)return this.initialized;
  this.initialized=(async()=>{if(this.disposed)throw new EngineError('ENGINE_DISPOSED');const start=performance.now();this.worker=this.factory();const instance=this.worker;
   instance.onmessage=event=>{if(instance!==this.worker||this.disposed||typeof event.data!=='string')return;
    for(const line of event.data.split(/\r?\n/).filter(Boolean)){if(this.failed||this.disposed)break;
     const option=parseOption(line);if(option)this.options.set(option.name,option);if(line.startsWith('id name '))this.engineName=line.slice(8);
     for(const waiter of [...this.waits])if(waiter.matches(line)){clearTimeout(waiter.timer);this.waits.delete(waiter);waiter.resolve(line);}
     for(const listener of [...this.listeners])listener(line);
    }};
   instance.onerror=()=>this.failure('WORKER_ERROR');instance.onmessageerror=()=>this.failure('WORKER_MESSAGE_ERROR');
   const ack=this.wait(line=>line==='uciok',this.timeouts.handshake);this.send('uci');await ack;this.option('Threads',this.profile.threads,this.profile.threads>1);this.option('Hash',this.profile.hash_mib);await this.barrier();
   if(!/Stockfish/i.test(this.engineName))throw new EngineError('UNEXPECTED_ENGINE');
   this.initMs=performance.now()-start;return this.status('ready');
  })().catch(error=>{this.failure(error instanceof EngineError?error.code:'ENGINE_INITIALIZATION_FAILED');throw this.failed;});return this.initialized;
 }
 private option(name:string,value:number|boolean,required=true){const option=this.options.get(name);if(!option){if(required)throw new EngineError('UCI_OPTION_UNAVAILABLE');return;}
  if(typeof value==='number'&&((option.min!==null&&value<option.min)||(option.max!==null&&value>option.max)))throw new EngineError('UCI_OPTION_OUT_OF_RANGE');
  if(this.configured.get(name)!==value){this.send(`setoption name ${name} value ${value}`);this.configured.set(name,value);}
 }
 async run(request:SearchRequest,progress:(snapshot:Snapshot)=>void,signal:AbortSignal):Promise<Snapshot>{
  await this.initialize();if(this.busy)throw new EngineError('UCI_CONCURRENT_SEARCH');
  this.busy=true;
  try{return await this.search(request,progress,signal);}finally{this.busy=false;}
 }
 private async search(request:SearchRequest,progress:(snapshot:Snapshot)=>void,signal:AbortSignal):Promise<Snapshot>{
  if(signal.aborted)throw new EngineError('CANCELLED');
  if(request.profile.threads!==this.profile.threads||request.profile.hash_mib!==this.profile.hash_mib||request.profile.engine_digest!==this.profile.engine_digest||request.profile.nnue_digest!==this.profile.nnue_digest||!Number.isInteger(request.profile.skill)||request.profile.skill<0||request.profile.skill>20)throw new EngineError('ENGINE_PROFILE_MISMATCH');
  if(request.budget.max_time_ms<10||request.budget.max_time_ms>10000||![1,3,5].includes(request.multipv))throw new EngineError('INVALID_BUDGET');
  if(await positionKey(request.position)!==request.context.position_key)throw new EngineError('POSITION_KEY_MISMATCH');
  const board=replay(request.position),terminal=terminalScore(board),start=performance.now();
  let latest:Snapshot|null=null,stable=0,previousBest='',previousDepth=-1,cancelled=false,stopTimer:ReturnType<typeof setTimeout>|null=null,completion:Promise<string>|null=null;
  const byDepth=new Map<number,Map<number,Pv>>(),rootCount=request.searchmoves_uci?.length??board.moves().length,target=Math.min(rootCount,request.multipv);
  const make=(lines:readonly Pv[],complete:boolean,reason:Snapshot['stop_reason'],bestmove:string|null=null,ponder:string|null=null):Snapshot=>Object.freeze({schema_version:1,request_id:request.request_id,context:request.context,position:request.position,worker_epoch:this.epoch,engine_name:this.engineName,profile:request.profile,multipv_requested:request.multipv,multipv_complete:complete,lines:Object.freeze([...lines]),depth:lines[0]?.depth??0,elapsed_ms:performance.now()-start,nodes:lines[0]?.nodes??null,nps:lines[0]?.nps??null,stage:complete?'refined':'preliminary',stop_reason:reason,bestmove,ponder,quality:Object.freeze({budget_ms:request.budget.max_time_ms,stable_best_depths:stable,validated:true})});
  if(terminal){const result=make([],true,'terminal');progress(result);return result;}
  if(request.searchmoves_uci){const legal=new Set(board.moves({verbose:true}).map(m=>m.from+m.to+(m.promotion??'')));if(!request.searchmoves_uci.length||request.searchmoves_uci.some(m=>!legal.has(m)))throw new EngineError('ILLEGAL_SEARCHMOVE');}
  const cancel=()=>{if(cancelled)return;cancelled=true;try{this.send('stop');stopTimer=setTimeout(()=>this.failure('STOP_TIMEOUT'),this.timeouts.stop);}catch{this.failure('STOP_FAILED');}};
  const receive=(line:string)=>{if(cancelled||!line.startsWith('info '))return;
   try{const parsed=parseInfo(line,request.position.fen);if(!parsed||parsed.rank>target)return;if(request.searchmoves_uci&&!request.searchmoves_uci.includes(parsed.root_move_uci))throw new EngineError('SEARCHMOVE_MISMATCH');
    const group=byDepth.get(parsed.depth)??new Map<number,Pv>();group.set(parsed.rank,parsed);byDepth.set(parsed.depth,group);
    const lines=[...group.values()].sort((a,b)=>a.rank-b.rank),complete=lines.length===target&&lines.every((pv,i)=>pv.rank===i+1)&&new Set(lines.map(pv=>pv.root_move_uci)).size===target;
    if(complete&&parsed.depth!==previousDepth){stable=lines[0].root_move_uci===previousBest?stable+1:1;previousBest=lines[0].root_move_uci;previousDepth=parsed.depth;}
    if(!latest||parsed.depth>=latest.depth){latest=make(lines,complete,'running');progress(latest);}
    for(const depth of byDepth.keys())if(depth<parsed.depth-3)byDepth.delete(depth);
   }catch(error){this.failure(error instanceof EngineError?error.code:'ENGINE_PARSE_ERROR');}
  };
  try{
   if(this.lastSession!==request.context.session_id){this.send('ucinewgame');this.lastSession=request.context.session_id;}
   this.option('Threads',request.profile.threads,request.profile.threads>1);this.option('Hash',request.profile.hash_mib);this.option('MultiPV',request.multipv);this.option('Skill Level',request.profile.skill,request.profile.skill!==20);this.option('UCI_LimitStrength',false,false);
   await this.barrier();if(signal.aborted)throw new EngineError('CANCELLED');
   this.listeners.add(receive);signal.addEventListener('abort',cancel,{once:true});
   completion=this.wait(line=>line.startsWith('bestmove '),request.budget.max_time_ms+this.timeouts.ready);
   this.send('position fen '+request.position.root_fen+(request.position.moves_uci.length?' moves '+request.position.moves_uci.join(' '):''));
   const budget=request.budget;this.send(`go movetime ${budget.max_time_ms}`+(budget.max_depth!==null?' depth '+budget.max_depth:'')+(budget.max_nodes!==null?' nodes '+budget.max_nodes:'')+(request.searchmoves_uci?' searchmoves '+request.searchmoves_uci.join(' '):''));
   const result=await completion;if(stopTimer!==null)clearTimeout(stopTimer);
   this.listeners.delete(receive);await this.barrier();
   if(cancelled||signal.aborted)throw new EngineError('CANCELLED');
   const match=result.match(/^bestmove (\S+)(?: ponder (\S+))?$/);if(!match||!isUci(match[1]))throw new EngineError('INVALID_BESTMOVE');
   const move=match[1];const legal=board.moves({verbose:true}).some(m=>m.from+m.to+(m.promotion??'')===move);if(!legal)throw new EngineError('ILLEGAL_BESTMOVE');
   let ponder:string|null=null;if(match[2]){const next=new Chess(request.position.fen);next.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});if(!isUci(match[2])||!next.moves({verbose:true}).some(m=>m.from+m.to+(m.promotion??'')===match[2]))throw new EngineError('ILLEGAL_PONDER');ponder=match[2];}
   const ordered=[...byDepth.entries()].sort((a,b)=>b[0]-a[0]);
   const completeGroup=(group:Map<number,Pv>)=>group.size===target&&[...group.keys()].every(k=>k>=1&&k<=target)&&new Set([...group.values()].map(p=>p.root_move_uci)).size===target;
   // A timed stop can interrupt a newer MultiPV iteration. bestmove may come
   // from that partial depth; retain its validated PV and mark it partial.
   const completed=ordered.find(([,group])=>completeGroup(group)&&(request.profile.skill!==20||group.get(1)?.root_move_uci===move));
   const partial=ordered.find(([,group])=>group.get(1)?.root_move_uci===move);
   const chosen=completed??partial;if(!chosen)throw new EngineError('NO_VALID_BESTMOVE_VARIATION');
   const lines=[...chosen[1].values()].sort((a,b)=>a.rank-b.rank);
   const final=make(lines,!!completed,'budget',move,ponder);progress(final);return final;
  }catch(error){if(error instanceof EngineError)throw error;throw new EngineError('ENGINE_SEARCH_FAILED');}
  finally{this.listeners.delete(receive);signal.removeEventListener('abort',cancel);if(stopTimer!==null)clearTimeout(stopTimer);}
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.failure('ENGINE_DISPOSED');this.listeners.clear();}
}
