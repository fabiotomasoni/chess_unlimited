import type {SearchRequest,Snapshot} from './types.ts';
export function analysisKey(request:SearchRequest){return JSON.stringify([request.context.position_key,request.profile.engine_digest,request.profile.nnue_digest,request.profile.id,request.profile.threads,request.profile.hash_mib,request.profile.skill,request.multipv,request.budget.max_depth,request.budget.max_nodes,request.searchmoves_uci?[...request.searchmoves_uci].sort():null]);}
export class AnalysisCache{
 private entries=new Map<string,{snapshot:Snapshot;bytes:number;speculative:boolean}>();private bytes=0;
 readonly metrics={hits:0,misses:0,evictions:0,speculative_hits:0,speculative_stored:0};
 constructor(maxBytes=16*1024*1024,maxEntries=128){this.maxBytes=maxBytes;this.maxEntries=maxEntries;}
 private maxBytes:number;private maxEntries:number;
 get(request:SearchRequest,allowPreliminary=false){const key=analysisKey(request),entry=this.entries.get(key);
  if(!entry||(!allowPreliminary&&entry.snapshot.quality.budget_ms<request.budget.max_time_ms)||entry.snapshot.stop_reason!=='budget'||!entry.snapshot.multipv_complete){this.metrics.misses++;return null;}
  this.entries.delete(key);this.entries.set(key,entry);this.metrics.hits++;if(entry.speculative)this.metrics.speculative_hits++;
  return {snapshot:entry.snapshot,speculative:entry.speculative};
 }
 put(request:SearchRequest,snapshot:Snapshot,speculative=false){
  if(snapshot.context.position_key!==request.context.position_key||snapshot.profile.id!==request.profile.id||snapshot.stop_reason!=='budget'||!snapshot.multipv_complete||!snapshot.lines.length||snapshot.lines.some(p=>!p.replay_validated))return;
  const key=analysisKey(request),old=this.entries.get(key);if(old&&old.snapshot.depth>snapshot.depth&&old.snapshot.quality.budget_ms>=snapshot.quality.budget_ms)return;
  const bytes=new TextEncoder().encode(JSON.stringify(snapshot)).length;if(bytes>this.maxBytes)return;if(old){this.bytes-=old.bytes;this.entries.delete(key);}
  this.entries.set(key,{snapshot,bytes,speculative});this.bytes+=bytes;if(speculative)this.metrics.speculative_stored++;
  while(this.entries.size>this.maxEntries||this.bytes>this.maxBytes){const first=this.entries.keys().next().value!;this.bytes-=this.entries.get(first)!.bytes;this.entries.delete(first);this.metrics.evictions++;}
 }
 clear(){this.entries.clear();this.bytes=0;}
 get size(){return this.entries.size;}get estimatedBytes(){return this.bytes;}
}
