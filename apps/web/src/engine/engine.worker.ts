import {UciEngine,type UciWorker} from './transport.ts';
import {profile} from './profile.ts';
import type {EngineEvent,SearchRequest} from './types.ts';
import {EngineError} from './types.ts';
const scope=self as unknown as {postMessage:(event:EngineEvent|{type:'ready';status:ReturnType<UciEngine['status']>})=>void;onmessage:((event:MessageEvent)=>void)|null};
let engine:UciEngine|null=null,abort:AbortController|null=null,epoch=0;
const post=(event:EngineEvent|{type:'ready';status:ReturnType<UciEngine['status']>})=>scope.postMessage(event);
scope.onmessage=async event=>{
 const message=event.data;
 if(message.type==='cancel'){abort?.abort();return;}
 if(message.type==='dispose'){abort?.abort();engine?.dispose();engine=null;return;}
 if(message.type==='initialize'){
  const requested=message.threads===1?1:2,canMulti=globalThis.crossOriginIsolated&&typeof SharedArrayBuffer!=='undefined';
  let threads:1|2=requested===2&&canMulti?2:1,fallback=threads!==requested;
  for(let attempt=0;attempt<2;attempt++)try{
   engine?.dispose();const config=profile(threads,message.hash_mib===32?32:64);const url=threads===2?'/engine/stockfish-19.js':'/engine/stockfish-19-single.js';
   engine=new UciEngine(()=>new Worker(url) as unknown as UciWorker,config,++epoch);
   const status=await engine.initialize();post({type:'ready',status:{...status,fallback}});return;
  }catch{engine?.dispose();engine=null;if(threads===2){threads=1;fallback=true;}else{post({type:'error',request_id:null,code:'ENGINE_INITIALIZATION_FAILED'});return;}}
 }
 if(message.type==='search'){
  const request=message.request as SearchRequest;if(!engine||abort){post({type:'error',request_id:request.request_id,code:'ENGINE_NOT_READY'});return;}
  const current=new AbortController();abort=current;
  try{const result=await engine.run(request,snapshot=>post({type:'snapshot',snapshot}),current.signal);post({type:'completed',snapshot:result});}
  catch(error){post({type:'error',request_id:request.request_id,code:error instanceof EngineError?error.code:'ENGINE_SEARCH_FAILED'});}
  finally{if(abort===current)abort=null;}
 }
};
