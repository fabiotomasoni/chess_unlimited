/** Explicit deterministic fakes; these are not measurements of Stockfish. */
import test from 'node:test';import assert from 'node:assert/strict';
import {AnalysisCache,analysisKey} from '../../apps/web/src/engine/cache.ts';
import {SearchScheduler} from '../../apps/web/src/engine/scheduler.ts';
import {EngineError,type EnginePort,type SearchRequest,type Snapshot} from '../../apps/web/src/engine/types.ts';
import {request,snapshot,tick} from './helpers.ts';
class FakePort implements EnginePort{
 calls:SearchRequest[]=[];pending:{req:SearchRequest;resolve:(s:Snapshot)=>void;reject:(e:Error)=>void;progress:(s:Snapshot)=>void}[]=[];
 async initialize(){return {state:'ready' as const,threads:1,hash_mib:64,fallback:false,init_ms:0,error:null};}
 run(req:SearchRequest,progress:(s:Snapshot)=>void,signal:AbortSignal){this.calls.push(req);return new Promise<Snapshot>((resolve,reject)=>{this.pending.push({req,resolve,reject,progress});signal.addEventListener('abort',()=>reject(new EngineError('CANCELLED')),{once:true});});}
 finish(){const item=this.pending.at(-1)!;item.resolve(snapshot(item.req));}dispose(){}
}
test('cache full context/profile/MultiPV/searchmoves separate keys',async()=>{const req=await request();for(const extra of [{context:{...req.context,position_key:'other-history'}},{multipv:3 as const},{budget:{...req.budget,max_depth:6}},{budget:{...req.budget,max_nodes:1000}},{searchmoves_uci:['e2e4']},{profile:{...req.profile,id:'another-strength'}}])assert.notEqual(analysisKey(req),analysisKey({...req,...extra}));});
test('cache does not promote partial/cancelled or too weak results; LRU bounded',async()=>{const cache=new AnalysisCache(100000,1),req=await request();cache.put(req,snapshot(req,{stop_reason:'cancelled'}));assert.equal(cache.size,0);cache.put(req,snapshot(req));assert.ok(cache.get(req));assert.equal(cache.get({...req,budget:{...req.budget,max_time_ms:1200}}),null);const other={...req,context:{...req.context,position_key:'other'}};cache.put(other,snapshot(other));assert.equal(cache.size,1);assert.equal(cache.get(req),null);assert.equal(cache.metrics.evictions,1);});
test('speculative hit is measured independently and preserves computation provenance',async()=>{const cache=new AnalysisCache(),req=await request();cache.put(req,snapshot(req),true);assert.equal(cache.get(req)?.speculative,true);assert.equal(cache.metrics.speculative_hits,1);});
test('scheduler deduplicates jobs, cancels individual interest and binds each consumer context',async()=>{const port=new FakePort(),scheduler=new SearchScheduler(port),a=await request(),b={...a,request_id:'consumer-b',context:{...a.context,revision:8}},seen:number[]=[];const first=scheduler.submit(a),second=scheduler.submit(b,d=>seen.push(d.context.revision));await tick();assert.equal(port.calls.length,1);first.cancel();port.pending[0].progress(snapshot(a));port.finish();const result=await second.completed;assert.equal(result.context.revision,8);assert.equal(result.analysis.context.revision,0);assert.deepEqual(seen,[8]);await assert.rejects(first.completed);assert.equal(scheduler.metrics.deduplicated,1);scheduler.dispose();});
test('urgent play preempts speculation and resumes bounded previous job',async()=>{const port=new FakePort(),scheduler=new SearchScheduler(port),low=await request({purpose:'prediction'}),high=await request({purpose:'play',budget:{max_time_ms:700,max_depth:null,max_nodes:null}});const speculative=scheduler.submit(low);await tick();const play=scheduler.submit(high);await tick();assert.equal(port.calls[1].purpose,'play');port.finish();await play.completed;await tick();assert.equal(port.calls[2].purpose,'prediction');port.finish();await speculative.completed;assert.equal(scheduler.metrics.preemptions,1);scheduler.dispose();});
test('last consumer cancellation ignores late progress and never caches it',async()=>{const port=new FakePort(),scheduler=new SearchScheduler(port),req=await request();let deliveries=0;const ticket=scheduler.submit(req,()=>deliveries++);await tick();ticket.cancel();port.pending[0].progress(snapshot(req));port.pending[0].resolve(snapshot(req));await assert.rejects(ticket.completed);await tick();assert.equal(deliveries,0);assert.equal(scheduler.cache.size,0);scheduler.dispose();});
test('backpressure rejects low priority overflow, without unbounded queue',async()=>{const port=new FakePort(),scheduler=new SearchScheduler(port,new AnalysisCache(),1),a=await request(),b=await request({multipv:3,purpose:'prediction'});const one=scheduler.submit(a);await tick();const two=scheduler.submit(b);await assert.rejects(two.completed,/BACKPRESSURE/);assert.equal(scheduler.queued,1);one.cancel();scheduler.dispose();});
test('cache hit returns immediately with explicit reuse and new subscriber revision',async()=>{const port=new FakePort(),scheduler=new SearchScheduler(port),req=await request();scheduler.cache.put(req,snapshot(req),true);const current={...req,request_id:'current-consumer',context:{...req.context,revision:25}};const delivery=await scheduler.submit(current).completed;assert.equal(delivery.source,'prediction');assert.equal(delivery.context.revision,25);assert.equal(port.calls.length,0);scheduler.dispose();});
test('rapid 100 replacements cannot receive old deliveries',async()=>{const port=new FakePort(),scheduler=new SearchScheduler(port);let stale=0,latest=0;for(let i=0;i<100;i++){const req=await request({request_id:'request-'+i});const ticket=scheduler.submit(req,d=>{if(d.context.revision!==latest)stale++;});latest=req.context.revision;ticket.cancel();}await tick();assert.equal(stale,0);assert.equal(scheduler.queued,0);scheduler.dispose();});
test('duplicate active request IDs reject without replacing or cancelling original interest',async()=>{const port=new FakePort(),scheduler=new SearchScheduler(port),req=await request();const first=scheduler.submit(req);await tick();const duplicate=scheduler.submit(req);await assert.rejects(duplicate.completed,/DUPLICATE_REQUEST_ID/);duplicate.cancel();port.finish();assert.equal((await first.completed).request_id,req.request_id);scheduler.dispose();});

test('immediate same-key replacement never joins a cancelled active search',async()=>{const port=new FakePort(),scheduler=new SearchScheduler(port),req=await request();const old=scheduler.submit(req);await tick();old.cancel();const fresh=scheduler.submit({...req,request_id:'replacement',context:{...req.context,revision:1}});await tick();assert.equal(port.calls.length,2);port.finish();const result=await fresh.completed;assert.equal(result.context.revision,1);assert.equal(result.request_id,'replacement');await assert.rejects(old.completed,/CANCELLED/);scheduler.dispose();});

test('depth-limited cache cannot satisfy an unrestricted or different node-limited search',async()=>{const cache=new AnalysisCache(),req=await request({budget:{max_time_ms:700,max_depth:6,max_nodes:null}});cache.put(req,snapshot(req));assert.ok(cache.get(req));assert.equal(cache.get({...req,budget:{...req.budget,max_depth:null}}),null);assert.equal(cache.get({...req,budget:{...req.budget,max_nodes:1000}}),null);});

test('review working set does not evict interactive analysis and shares compatible results', async () => {
    const cache = new AnalysisCache(1_000_000, 2, 4);
    const current = await request();
    cache.put(current, snapshot(current));
    const review = await Promise.all(Array.from({length: 5}, (_, index) => request({
        purpose: 'review_deep',
        context: {...current.context, position_key: 'review-position-' + index},
    })));
    for (const entry of review) cache.put(entry, snapshot(entry));
    assert.ok(cache.get(current));
    assert.equal(cache.get(review[0]), null);
    assert.ok(cache.get({...review[1], purpose: 'current'}));
    assert.equal(cache.estimatedBytes > 0, true);
    assert.equal(cache.size, 5);
    cache.clear();
    assert.equal(cache.estimatedBytes, 0);
    assert.equal(cache.size, 0);
});
