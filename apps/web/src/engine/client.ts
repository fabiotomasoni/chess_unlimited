import type {EnginePort,EngineStatus,EngineEvent,SearchRequest,Snapshot} from './types.ts';
import {EngineError} from './types.ts';
export class EngineClient implements EnginePort{
 private worker:Worker|null=null;private initializing:Promise<EngineStatus>|null=null;private epoch=0;
 private jobs=new Map<string,{resolve:(value:Snapshot)=>void;reject:(error:Error)=>void;progress:(value:Snapshot)=>void;cleanup:()=>void}>();
 private readyWait:{resolve:(value:EngineStatus)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}|null=null;
 private subscribers=new Set<()=>void>();private value:EngineStatus={state:'idle',threads:2,hash_mib:64,fallback:false,init_ms:null,error:null};
 constructor(privateThreads:1|2=2,privateHash:32|64=64){this.threads=privateThreads;this.hash=privateHash;}
 private threads:1|2;private hash:32|64;
 getStatus=()=>this.value;subscribe=(fn:()=>void)=>{this.subscribers.add(fn);return()=>{this.subscribers.delete(fn);};};
 private status(value:Partial<EngineStatus>){this.value={...this.value,...value};for(const fn of this.subscribers)fn();}
 initialize():Promise<EngineStatus>{
  if(this.initializing)return this.initializing;if(this.value.state==='disposed')return Promise.reject(new EngineError('ENGINE_DISPOSED'));
  this.status({state:'loading',error:null});const epoch=++this.epoch;
  this.initializing=new Promise<EngineStatus>((resolve,reject)=>{
   const timer=setTimeout(()=>{this.fail('ENGINE_START_TIMEOUT');},125000);this.readyWait={resolve,reject,timer};
   try{
    const worker=new Worker(new URL('./engine.worker.ts',import.meta.url),{type:'module'});this.worker=worker;
    worker.onerror=()=>{if(this.worker===worker)this.fail('ENGINE_COORDINATOR_ERROR');};worker.onmessageerror=()=>{if(this.worker===worker)this.fail('ENGINE_MESSAGE_ERROR');};
    worker.onmessage=(event:MessageEvent<EngineEvent|{type:'ready';status:EngineStatus}>)=>{
     if(epoch!==this.epoch||this.worker!==worker)return;const data=event.data;
     if(data.type==='ready'){this.status(data.status);const waiter=this.readyWait;this.readyWait=null;if(waiter){clearTimeout(waiter.timer);waiter.resolve(this.value);}return;}
     if(data.type==='error'){
      if(!data.request_id){this.fail(data.code);return;}const job=this.jobs.get(data.request_id);if(!job)return;this.jobs.delete(data.request_id);job.cleanup();job.reject(new EngineError(data.code));
      this.status(data.code==='CANCELLED'?{state:'ready'}:{state:'error',error:data.code});return;
     }
     if(data.type==='snapshot'||data.type==='completed'){
      const job=this.jobs.get(data.snapshot.request_id);if(!job)return;
      if(data.type==='snapshot')job.progress(data.snapshot);else{this.jobs.delete(data.snapshot.request_id);job.cleanup();this.status({state:'ready'});job.resolve(data.snapshot);}
     }
    };worker.postMessage({type:'initialize',threads:this.threads,hash_mib:this.hash});
   }catch{this.fail('WORKER_UNAVAILABLE');}
  });return this.initializing;
 }
 private fail(code:string){this.worker?.terminate();this.worker=null;const waiter=this.readyWait;this.readyWait=null;if(waiter){clearTimeout(waiter.timer);waiter.reject(new EngineError(code));}for(const job of this.jobs.values()){job.cleanup();job.reject(new EngineError(code));}this.jobs.clear();this.status({state:'error',error:code});}
 async run(request:SearchRequest,progress:(value:Snapshot)=>void,signal:AbortSignal){await this.initialize();if(signal.aborted)throw new EngineError('CANCELLED');if(this.jobs.size)throw new EngineError('CLIENT_CONCURRENT_SEARCH');if(this.value.state==='error')throw new EngineError(this.value.error??'ENGINE_FAILED');
  return new Promise<Snapshot>((resolve,reject)=>{
   const abort=()=>{this.status({state:'stopping'});this.worker?.postMessage({type:'cancel',request_id:request.request_id});};
   const timer=setTimeout(()=>this.fail('ENGINE_RESPONSE_TIMEOUT'),request.budget.max_time_ms+12000);
   const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);};this.jobs.set(request.request_id,{resolve,reject,progress,cleanup});signal.addEventListener('abort',abort,{once:true});
   this.status({state:'searching'});this.worker?.postMessage({type:'search',request});
  });
 }
 async restart(threads:1|2=this.threads,hash:32|64=this.hash){this.fail('ENGINE_RESTARTED');this.epoch++;this.initializing=null;this.threads=threads;this.hash=hash;this.status({state:'idle',error:null,threads,hash_mib:hash});return this.initialize();}
 dispose(){if(this.value.state==='disposed')return;this.fail('ENGINE_DISPOSED');this.epoch++;this.initializing=null;this.status({state:'disposed'});this.subscribers.clear();}
}
