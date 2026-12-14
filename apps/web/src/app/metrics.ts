/** Local opt-in diagnostics. Installation and listeners follow the React lifetime. */
export type Metrics={load_frame_ms:number|null;input_frame_ms:number[];move_frame_ms:number[];navigation_frame_ms:number[]};
declare global {interface Window {__M1_METRICS__?:Metrics}}
export const metrics:Metrics={load_frame_ms:null,input_frame_ms:[],move_frame_ms:[],navigation_frame_ms:[]};
let diagnostics:HTMLOutputElement|null=null,scriptErrors=0;
let longTasks:{count:number;max_ms:number;total_ms:number}|null=null;
export function publishMetrics(){
 if(!diagnostics)return;
 const resources=performance.getEntriesByType('resource') as PerformanceResourceTiming[];
 const heap=(performance as Performance&{memory?:{usedJSHeapSize:number}}).memory;
 diagnostics.textContent=JSON.stringify({...metrics,script_errors:scriptErrors,long_tasks:longTasks,
 used_js_heap_bytes:heap?.usedJSHeapSize??null,resource_entries:resources.length,
 off_origin_requests:resources.filter(e=>!e.name.startsWith(location.origin+'/')&&!/^(data:|blob:)/.test(e.name)).length});
}
export function installMetrics(){
 window.__M1_METRICS__=metrics;
 let observer:PerformanceObserver|undefined;
 if(new URLSearchParams(location.search).has('m1-metrics')){
  diagnostics=document.createElement('output');diagnostics.id='m1-metrics';diagnostics.hidden=true;document.body.append(diagnostics);
  if(typeof PerformanceObserver!=='undefined'&&PerformanceObserver.supportedEntryTypes.includes('longtask')){
   const aggregate={count:0,max_ms:0,total_ms:0};
   longTasks=aggregate;
   observer=new PerformanceObserver(list=>{
    for(const entry of list.getEntries()){
     aggregate.count++;
     aggregate.total_ms+=entry.duration;
     aggregate.max_ms=Math.max(aggregate.max_ms,entry.duration);
    }
    publishMetrics();
   });
   observer.observe({type:'longtask',buffered:true});
  }
 }
 const pending=new Set<number>();
 const input=()=>{const start=performance.now();const id=requestAnimationFrame(()=>{pending.delete(id);if(metrics.input_frame_ms.length<5000)metrics.input_frame_ms.push(performance.now()-start);publishMetrics();});pending.add(id);};
 const error=()=>{scriptErrors++;publishMetrics();};
 document.addEventListener('pointerup',input,true);document.addEventListener('keydown',input,true);
 window.addEventListener('error',error);window.addEventListener('unhandledrejection',error);
 return()=>{
  document.removeEventListener('pointerup',input,true);document.removeEventListener('keydown',input,true);
  window.removeEventListener('error',error);window.removeEventListener('unhandledrejection',error);
  observer?.disconnect();longTasks=null;
  for(const id of pending)cancelAnimationFrame(id);
  diagnostics?.remove();diagnostics=null;delete window.__M1_METRICS__;
 };
}
