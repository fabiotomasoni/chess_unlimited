/** Explicit DOM integration fixture. Synthetic input is never labelled trusted E2E. */
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {App} from '../app/main.tsx';
const host=document.getElementById('validation-app')!,root=createRoot(host);
const output=document.getElementById('validation-results')!,runButton=document.getElementById('run-validation') as HTMLButtonElement;
type Row={name:string;status:'PASS'|'FAIL'|'BLOCKED';detail?:string};
let generation=0,rows:Row[]=[],errors=0;
const tick=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
const assert=(condition:unknown)=>{if(!condition)throw new Error('ASSERTION_FAILED');};
const query=<T extends Element=HTMLElement>(selector:string)=>host.querySelector<T>(selector)!;
const fen=()=>query<HTMLTextAreaElement>('.position-details textarea').value;
function button(name:string){const result=[...host.querySelectorAll<HTMLButtonElement>('button')].find(x=>(x.getAttribute('aria-label')??x.textContent?.trim())===name);if(!result)throw new Error('CONTROL_NOT_FOUND');return result;}
const publish=()=>{output.textContent=JSON.stringify({kind:'DOM_INTEGRATION_SYNTHETIC_INPUT',rows,errors},null,2);};
async function wait(condition:()=>boolean){const end=performance.now()+8000;while(!condition()){if(performance.now()>end)throw new Error('CONDITION_TIMEOUT');await new Promise(r=>setTimeout(r,20));}await tick();}
async function click(name:string){button(name).click();await tick();}
async function fresh(){flushSync(()=>root.render(<App key={++generation} engineEnabled={false}/>));await tick();assert(query('cg-board'));}
async function input(el:HTMLInputElement|HTMLTextAreaElement,text:string){const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,text);el.dispatchEvent(new Event('input',{bubbles:true}));await tick();}
async function enter(san:string){await input(query<HTMLInputElement>('#move-input'),san);await click('Muovi');}
async function load(text:string,kind='pgn'){
 await click('Importa PGN / FEN');await click(kind==='fen'?'Posizione FEN':'Partita PGN');
 await input(query<HTMLTextAreaElement>('.modal textarea'),text);await click('Importa e verifica');await wait(()=>!query('[role=dialog]'));
}
async function exported(){await click('Esporta PGN');await wait(()=>!!query('.modal a[download]'));const text=query<HTMLTextAreaElement>('.modal textarea').value;await click('Chiudi finestra');return text;}
function coords(square:string){const el=query('cg-board'),r=el.getBoundingClientRect(),black=query('.board-frame').getAttribute('data-orientation')==='black';const file=square.charCodeAt(0)-97,rank=+square[1];return {x:r.x+(black?7-file:file+.0)*r.width/8+r.width/16,y:r.y+(black?rank-1:8-rank)*r.height/8+r.height/16};}
function mouse(type:string,key:string,target:EventTarget=query('cg-board')){const p=coords(key);target.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,clientX:p.x,clientY:p.y,button:0,buttons:type==='mouseup'?0:1}));}
async function squareClick(from:string,to:string){for(const key of [from,to]){mouse('mousedown',key);mouse('mouseup',key,document);await tick();}}
async function keyboardMove(from:string,to:string){for(const key of [from,to]){query(`[data-square="${key}"]`).dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await tick();}}
async function touch(type:string,key:string){if(typeof Touch!=='function'||typeof TouchEvent!=='function')throw new Error('TOUCH_CONSTRUCTOR_UNAVAILABLE');const p=coords(key),el=query('cg-board');const point=new Touch({identifier:1,target:el,clientX:p.x,clientY:p.y,pageX:p.x+scrollX,pageY:p.y+scrollY});el.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchend'?[]:[point],targetTouches:type==='touchend'?[]:[point],changedTouches:[point]}));await tick();}
async function test(name:string,fn:()=>Promise<void>){try{await fn();rows.push({name,status:'PASS'});}catch(e){rows.push({name,status:e instanceof Error&&['TOUCH_CONSTRUCTOR_UNAVAILABLE','TRUSTED_BROWSER_INPUT_REQUIRED'].includes(e.message)?'BLOCKED':'FAIL',detail:e instanceof Error?e.message:'CHECK_FAILED'});}publish();}
function observeLifetimes(){
 const listeners=new Map<string,Set<EventListenerOrEventListenerObject>>(),restore:(()=>void)[]=[];
 for(const [label,target] of [['document',document],['window',window]] as const){
  const add=target.addEventListener,remove=target.removeEventListener;
  target.addEventListener=function(this:EventTarget,type:string,listener:any,options?:any){const key=label+':'+type+':'+(typeof options==='boolean'?options:!!options?.capture);if(listener){const set=listeners.get(key)??new Set();set.add(listener);listeners.set(key,set);}return Reflect.apply(add,this,[type,listener,options]);} as typeof add;
  target.removeEventListener=function(this:EventTarget,type:string,listener:any,options?:any){const key=label+':'+type+':'+(typeof options==='boolean'?options:!!options?.capture);listeners.get(key)?.delete(listener);return Reflect.apply(remove,this,[type,listener,options]);} as typeof remove;
  restore.push(()=>{target.addEventListener=add;target.removeEventListener=remove;});
 }
 const NativeWorker=window.Worker,workers=new Set<Worker>();
 window.Worker=class extends NativeWorker{constructor(url:string|URL,options?:WorkerOptions){super(url,options);workers.add(this);}terminate(){workers.delete(this);super.terminate();}};
 const create=URL.createObjectURL,revoke=URL.revokeObjectURL,urls=new Set<string>();
 URL.createObjectURL=function(value:Blob|MediaSource){const url=create.call(URL,value);urls.add(url);return url;};URL.revokeObjectURL=function(url:string){urls.delete(url);return revoke.call(URL,url);};
 return {counts:()=>({listeners:[...listeners.values()].reduce((a,s)=>a+s.size,0),workers:workers.size,urls:urls.size}),restore:()=>{for(const fn of restore)fn();window.Worker=NativeWorker;URL.createObjectURL=create;URL.revokeObjectURL=revoke;}};
}
async function run(){
 runButton.disabled=true;rows=[];errors=0;const onError=()=>errors++;window.addEventListener('error',onError);window.addEventListener('unhandledrejection',onError);const lifetime=observeLifetimes();
 try{
 await test('initial-local-pieces-palette',async()=>{await fresh();assert(queryAll('cg-board piece')===32);assert(query('[aria-label="d1: donna bianco"]'));assert(query('[aria-label="e8: re nero"]'));const css=getComputedStyle(query('cg-board')).backgroundImage;assert(css.includes('235, 236, 208')&&css.includes('119, 149, 86'));const urls=[...new Set([...host.querySelectorAll('cg-board piece')].map(e=>getComputedStyle(e).backgroundImage.slice(4,-1).replace(/^['"]|['"]$/g,'')))];await Promise.all(urls.map(async src=>{assert(new URL(src).origin===location.origin);const image=new Image();image.src=src;await image.decode();}));});
 await test('mouse-click-illegal-and-legal',async()=>{await fresh();const initial=fen();await squareClick('e2','e5');assert(fen()===initial);await squareClick('e2','e4');assert(fen()===initial);throw new Error('TRUSTED_BROWSER_INPUT_REQUIRED');});
 await test('synthetic-mouse-drag',async()=>{await fresh();mouse('mousedown','g1');mouse('mousemove','f3',document);await tick();mouse('mouseup','f3',document);await tick();assert(fen().includes('RNBQKBNR w'));throw new Error('TRUSTED_BROWSER_INPUT_REQUIRED');});
 await test('synthetic-touch-taps',async()=>{await fresh();for(const key of ['d2','d4']){await touch('touchstart',key);await touch('touchend',key);}assert(fen().includes('RNBQKBNR w'));throw new Error('TRUSTED_BROWSER_INPUT_REQUIRED');});
 await test('orientation-click-and-coordinates',async()=>{await fresh();await click('Inverti scacchiera');assert(query('.board-frame').getAttribute('data-orientation')==='black');await keyboardMove('e2','e4');assert(fen().endsWith(' b KQkq e3 0 1'));assert(query('.player-strip strong').textContent==='Bianco');});
 for(const [name,role] of [['Promuovi a donna','Q'],['Promuovi a torre','R'],['Promuovi ad alfiere','B'],['Promuovi a cavallo','N']])await test('promotion-'+role,async()=>{await fresh();await load('7k/P7/8/8/8/8/8/7K w - - 0 1','fen');const before=fen();await keyboardMove('a7','a8');assert(query('[role=dialog]'));assert(fen()===before);await click(name);assert(fen().startsWith(role+'6k/'));});
 await test('promotion-cancel',async()=>{await fresh();await load('7k/P7/8/8/8/8/8/7K w - - 0 1','fen');const before=fen();await keyboardMove('a7','a8');await click('Chiudi finestra');assert(fen()===before);});
 await test('history-live-branch-pgn',async()=>{await fresh();await enter('e4');await enter('e5');const final=fen();await click('Vai all’inizio');assert(fen()!==final);await click('Vai alla partita corrente');assert(fen()===final);await click('Mossa precedente');await enter('c5');const text=await exported();assert(text.includes('c5')&&text.includes('(1... e5)'));await load(text);assert(fen().includes('2p5'));});
 await test('pgn-comments-headers-nags-variations',async()=>{await fresh();await load('[Event "Studio"]\n1.e4! {Centro} (1.d4 d5) e5 *');const text=await exported();assert(text.includes('Studio')&&text.includes('Centro')&&text.includes('$1')&&text.includes('d4'));});
 for(const kind of ['pgn','fen'])await test('invalid-'+kind+'-atomic',async()=>{await fresh();await enter('e4');const before=fen();await click('Importa PGN / FEN');await click(kind==='fen'?'Posizione FEN':'Partita PGN');await input(query<HTMLTextAreaElement>('.modal textarea'),kind==='fen'?'invalid fen':'1.e5 *');await click('Importa e verifica');await wait(()=>!!query('[role=alert]'));await click('Chiudi finestra');assert(fen()===before);});
 await test('fen-export-roundtrip',async()=>{await fresh();await enter('e4');const before=fen();await load(before,'fen');assert(fen()===before);assert((await exported()).includes('[FEN "'+before+'"]'));});
 await test('annotation-root-roundtrip',async()=>{await fresh();await click('Annotazioni manuali');await click('Aggiungi');const text=await exported();assert(text.includes('[%cal Ge2e4]'));await load(text);assert(query('svg.cg-shapes line,svg.cg-shapes path'));});
 await test('terminal-checkmate-stalemate-75',async()=>{for(const [position,status] of [['7k/8/5KQ1/8/8/8/8/8 w - - 149 80','Scacco matto'],['7k/5Q2/6K1/8/8/8/8/8 b - - 0 1','Stallo'],['7k/8/8/8/8/8/R7/K7 w - - 150 80','75 mosse: patta automatica']]){await fresh();await load(position,'fen');if(status==='Scacco matto')await enter('Qg7#');assert(query('.game-state strong').textContent===status);assert(button('Muovi').disabled);}});
 await test('responsive-no-overflow',async()=>{await fresh();assert(document.documentElement.scrollWidth<=innerWidth);const r=query('cg-board').getBoundingClientRect();assert(Math.abs(r.width-r.height)<1);});
 await test('move-field-typing-keeps-board-dom-stable',async()=>{await fresh();await tick();let changes=0;const observer=new MutationObserver(records=>changes+=records.length);observer.observe(query('cg-board'),{subtree:true,attributes:true,childList:true});try{await input(query<HTMLInputElement>('#move-input'),'Nf3');assert(changes===0);}finally{observer.disconnect();}});
 await test('20-mount-worker-export-dispose-cycles',async()=>{await fresh();flushSync(()=>root.render(null));await tick();const baseline=lifetime.counts();for(let i=0;i<20;i++){await fresh();await enter('e4');await exported();flushSync(()=>root.render(null));await tick();const current=lifetime.counts();assert(current.listeners===baseline.listeners&&current.workers===0&&current.urls===0);}});
 await test('no-errors-no-off-origin-resources',async()=>{assert(errors===0);const resources=performance.getEntriesByType('resource');assert(resources.every(e=>e.name.startsWith(location.origin+'/')||/^(blob:|data:)/.test(e.name)));});
 }finally{lifetime.restore();window.removeEventListener('error',onError);window.removeEventListener('unhandledrejection',onError);await fresh();publish();runButton.disabled=false;}
}
function queryAll(selector:string){return host.querySelectorAll(selector).length;}
runButton.addEventListener('click',()=>{run().catch(()=>{rows.push({name:'harness',status:'FAIL',detail:'HARNESS_FAILURE'});publish();runButton.disabled=false;});});
await fresh();
