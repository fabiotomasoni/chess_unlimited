import {AnalysisCache,analysisKey} from './cache.ts';
import {EngineError,PRIORITY,type Delivery,type EnginePort,type SearchRequest,type Snapshot} from './types.ts';
type Consumer={request:SearchRequest;progress:(value:Delivery)=>void;resolve:(value:Delivery)=>void;reject:(error:Error)=>void};
type Job={key:string;request:SearchRequest;consumers:Map<string,Consumer>;created:number;sequence:number;preemptions:number;abort:AbortController|null;preempted:boolean};
export type Ticket={id:string;completed:Promise<Delivery>;cancel:()=>void};
export class SearchScheduler{
 readonly cache:AnalysisCache;readonly metrics={submitted:0,deduplicated:0,preemptions:0,cancelled:0,completed:0,rejected:0,cache_latency_ms:[] as number[]};
 private jobs=new Map<string,Job>();private ids=new Set<string>();private active:Job|null=null;private sequence=0;private disposed=false;private pumping=false;
 constructor(privatePort:EnginePort,cache=new AnalysisCache(),maxQueued=24){this.port=privatePort;this.cache=cache;this.maxQueued=maxQueued;}
 private port:EnginePort;private maxQueued:number;
 submit(request:SearchRequest,progress:(value:Delivery)=>void=()=>{}):Ticket{
  const id=request.request_id,start=performance.now();this.metrics.submitted++;let job:Job|undefined,cancelled=false,reserved=false;
  let rejectTicket:(error:Error)=>void=()=>{};
  const completed=new Promise<Delivery>((resolve,reject)=>{
   rejectTicket=reject;if(this.disposed){reject(new EngineError('SCHEDULER_DISPOSED'));return;}
   if(this.ids.has(id)){reject(new EngineError('DUPLICATE_REQUEST_ID'));return;}this.ids.add(id);reserved=true;
   const cached=this.cache.get(request);if(cached){queueMicrotask(()=>{if(cancelled)return;this.metrics.cache_latency_ms.push(performance.now()-start);if(this.metrics.cache_latency_ms.length>2000)this.metrics.cache_latency_ms.shift();const delivery={request_id:id,context:request.context,analysis:cached.snapshot,source:cached.speculative?'prediction':'cache'} as Delivery;progress(delivery);resolve(delivery);});return;}
   const key=analysisKey(request)+':'+JSON.stringify(request.budget);
   job=this.jobs.get(key);if(job)this.metrics.deduplicated++;else{
    if(this.jobs.size>=this.maxQueued){const victim=[...this.jobs.values()].filter(j=>j!==this.active).sort((a,b)=>PRIORITY[b.request.purpose]-PRIORITY[a.request.purpose])[0];if(victim&&PRIORITY[victim.request.purpose]>PRIORITY[request.purpose])this.rejectJob(victim,'BACKPRESSURE');else{this.metrics.rejected++;reject(new EngineError('BACKPRESSURE'));return;}}
    job={key,request,consumers:new Map(),created:performance.now(),sequence:this.sequence++,preemptions:0,abort:null,preempted:false};this.jobs.set(key,job);
   }
   job.consumers.set(id,{request,progress,resolve,reject});
   if(PRIORITY[request.purpose]<PRIORITY[job.request.purpose])job.request={...job.request,purpose:request.purpose};
   if(this.active&&this.active!==job&&PRIORITY[request.purpose]<PRIORITY[this.active.request.purpose]&&(request.purpose==='play'||this.active.preemptions<2)){this.active.preempted=true;this.active.preemptions++;this.metrics.preemptions++;this.active.abort?.abort();}
   queueMicrotask(()=>void this.pump());
  });completed.then(()=>{if(reserved)this.ids.delete(id);},()=>{if(reserved)this.ids.delete(id);});
  return {id,completed,cancel:()=>{if(cancelled)return;cancelled=true;rejectTicket(new EngineError('CANCELLED'));if(!job)return;job.consumers.delete(id);if(!job.consumers.size){this.metrics.cancelled++;this.remove(job);if(job===this.active)job.abort?.abort();}}};
 }
 private remove(job:Job){if(this.jobs.get(job.key)===job)this.jobs.delete(job.key);}
 private rejectJob(job:Job,code:string){this.remove(job);for(const consumer of job.consumers.values())consumer.reject(new EngineError(code));job.consumers.clear();job.abort?.abort();}
 private async pump(){
  if(this.pumping||this.disposed)return;this.pumping=true;
  try{while(!this.disposed){
   const now=performance.now();const effective=(j:Job)=>j.request.purpose==='play'?0:Math.max(j.request.purpose==='review'||j.request.purpose==='review_deep'?5:1,PRIORITY[j.request.purpose]-Math.floor((now-j.created)/600));
   const job=[...this.jobs.values()].filter(j=>j.consumers.size).sort((a,b)=>effective(a)-effective(b)||a.sequence-b.sequence)[0];if(!job)break;
   this.active=job;job.abort=new AbortController();job.preempted=false;
   try{
    const snapshot=await this.port.run(job.request,value=>{if(job.abort?.signal.aborted||this.active!==job)return;for(const [id,c] of job.consumers)c.progress({request_id:id,context:c.request.context,analysis:value,source:id===job.request.request_id?'engine':'shared'});},job.abort.signal);
    if(job.abort.signal.aborted)throw new EngineError('CANCELLED');
    this.cache.put(job.request,snapshot,job.request.purpose==='prediction');this.metrics.completed++;
    for(const [id,c] of job.consumers)c.resolve({request_id:id,context:c.request.context,analysis:snapshot,source:id===job.request.request_id?'engine':'shared'});
    this.remove(job);
   }catch(error){if(!job.preempted||!job.consumers.size||this.disposed){this.remove(job);for(const c of job.consumers.values())c.reject(error instanceof Error?error:new EngineError('SEARCH_FAILED'));}}
   finally{this.active=null;job.abort=null;}
  }}finally{this.pumping=false;}
 }
 cancelAll(){for(const job of [...this.jobs.values()])this.rejectJob(job,'CANCELLED');}
 dispose(){if(this.disposed)return;this.disposed=true;this.cancelAll();this.port.dispose();}
 get queued(){return this.jobs.size;}get activePurpose(){return this.active?.request.purpose??null;}
}
