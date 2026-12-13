/** Actual React + WASM integration. Controls are synthetic DOM, labelled explicitly. */
import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
import {Chess} from 'chess.js';import {App} from '../app/main.tsx';
import {metrics} from '../app/metrics.ts';
const host=document.getElementById('validation-app')!,root=createRoot(host),output=document.getElementById('app-results')!,run=document.getElementById('run-app') as HTMLButtonElement;
const rows:{name:string;status:string;reason?:string}[]=[],times:{eval:number[];pv:number[];best:number[];input:number[];load:number[];navigation:number[]}={eval:[],pv:[],best:[],input:[],load:[],navigation:[]};let generation=0,errors=0;
const assert=(ok:unknown)=>{if(!ok)throw new Error('ASSERTION_FAILED');};
const tick=()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
const query=<T extends Element=HTMLElement>(selector:string)=>host.querySelector<T>(selector)!;
const fen=()=>query<HTMLTextAreaElement>('.position-details textarea').value;
function button(name:string){const value=[...host.querySelectorAll<HTMLButtonElement>('button')].find(x=>(x.getAttribute('aria-label')??x.textContent?.trim())===name);if(!value)throw new Error('CONTROL_MISSING');return value;}
async function wait(condition:()=>boolean,timeout=20000){const end=performance.now()+timeout;while(!condition()){if(performance.now()>end)throw new Error('CONDITION_TIMEOUT');await new Promise(r=>setTimeout(r,15));}}
async function click(name:string){button(name).click();await tick();}
async function input(el:HTMLInputElement|HTMLTextAreaElement,value:string){const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));await tick();}
async function select(label:string,value:string){const el=query<HTMLSelectElement>(`select[aria-label="${label}"]`);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));await tick();}
async function enter(move:string){await input(query<HTMLInputElement>('#move-input'),move);await click('Muovi');}
async function fresh(){const start=performance.now();flushSync(()=>root.render(<App key={++generation}/>));await tick();await wait(()=>query('.engine-status')?.textContent?.includes('thread')??false);times.load.push(metrics.load_frame_ms!-start);}
async function analyzed(){await wait(()=>query('.analysis-card')?.getAttribute('data-analysis-fen')===fen()&&queryAll('.pv-list li')>0);await tick();assert(query('.analysis-card').getAttribute('data-engine-error')==='');}
function queryAll(s:string){return host.querySelectorAll(s).length;}
async function load(text:string){await click('Importa PGN / FEN');await click('Posizione FEN');await input(query<HTMLTextAreaElement>('.modal textarea'),text);await click('Importa e verifica');await wait(()=>!query('[role=dialog]'));await tick();}
const dist=(xs:number[])=>{const s=xs.filter(Number.isFinite).sort((a,b)=>a-b);return {n:s.length,median:s.length?(s[Math.floor((s.length-1)/2)]+s[Math.ceil((s.length-1)/2)])/2:null,p95:s[Math.ceil(s.length*.95)-1]??null,min:s[0]??null,max:s.at(-1)??null};};
function publish(){output.textContent=JSON.stringify({kind:'REAL_BROWSER_REACT_WASM_SYNTHETIC_CONTROLS',rows,errors,measurements:Object.fromEntries(Object.entries(times).map(([k,v])=>[k+'_ms',dist(v)])),method:'Load is React mount-to-frame, excluding navigation and isolated engine initialization. Input uses synthetic pointerup followed by rAF while real engine runs. No trusted touch claim.'},null,2);}
async function check(name:string,fn:()=>Promise<void>){try{await fn();rows.push({name,status:'PASS'});}catch(e){rows.push({name,status:'FAIL',reason:e instanceof Error?e.message:'CHECK_FAILED'});}publish();}
run.onclick=async()=>{run.disabled=true;rows.length=0;errors=0;for(const values of Object.values(times))values.length=0;
 const error=()=>errors++;window.addEventListener('error',error);window.addEventListener('unhandledrejection',error);
 try{
 await check('automatic-real-engine-and-legal-pv',async()=>{await fresh();await analyzed();await wait(()=>queryAll('.pv-list li')===3);assert(query('.engine-status').textContent?.includes('2 thread'));assert(queryAll('.pv-list li')===3);assert(query('cg-board piece'));});
 await check('move-first-eval-pv-best-and-frame-20-samples',async()=>{const sequence=['e4','e5','Nf3','Nc6','Bb5','a6','Ba4','Nf6','O-O','Be7','Re1','b5','Bb3','d6','c3','O-O','h3','Nb8','d4','Nbd7'];for(const move of sequence){await enter(move);await analyzed();const card=query('.analysis-card');times.eval.push(+card.getAttribute('data-first-eval-ms')!);times.pv.push(+card.getAttribute('data-first-pv-ms')!);times.best.push(+card.getAttribute('data-first-best-ms')!);const start=metrics.input_frame_ms.length;document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));await tick();times.input.push(...metrics.input_frame_ms.slice(start));assert(!button('Muovi').disabled||query<HTMLInputElement>('#move-input').value==='');}});
 await check('multipv-one-three-five',async()=>{for(const n of [1,5,3]){await select('Numero di varianti',String(n));await analyzed();await wait(()=>queryAll('.pv-list li')===n);}});
 await check('nested-pv-preview-preserves-original',async()=>{const before=fen();await click('Esplora variante 1');assert(fen()!==before);await analyzed();await click('Esplora variante 1');await click('Torna alla posizione originale');assert(fen()===before);await analyzed();});
 await check('orientation-and-manual-versus-automatic-arrows',async()=>{await click('Inverti scacchiera');assert(query('.board-frame').getAttribute('data-orientation')==='black');await click('Annotazioni manuali');await click('Aggiungi');await analyzed();assert(queryAll('svg.cg-shapes line,svg.cg-shapes path')>=2);});
 await check('rapid-history-60-switches-keeps-analysis-position',async()=>{for(let n=0;n<30;n++){await click('Vai all’inizio');await click('Vai alla partita corrente');}await analyzed();times.navigation.push(...metrics.navigation_frame_ms.slice(-60));assert(query('.analysis-card').getAttribute('data-analysis-fen')===fen());});
 await check('rapid-mode-changes-invalidate-old-requests',async()=>{for(let n=0;n<10;n++){await select('Modalità operativa','training');await select('Modalità operativa','analysis');}await analyzed();assert(queryAll('cg-board')===1);});
 await check('computer-plays-both-colors-and-all-levels',async()=>{await click('Nuova partita');await select('Modalità operativa','computer');await select('Difficoltà computer','beginner');await enter('e4');await wait(()=>new Chess(fen()).turn()==='w');assert(new Chess(fen()).fen().split(' ')[5]==='2');await select('Difficoltà computer','strong');await select('Colore del giocatore','b');await wait(()=>new Chess(fen()).turn()==='b');await enter(new Chess(fen()).moves()[0]);await wait(()=>new Chess(fen()).turn()==='b');await select('Difficoltà computer','club');const before=new Chess(fen());await enter(before.moves()[0]);await wait(()=>new Chess(fen()).turn()==='b');assert(+new Chess(fen()).fen().split(' ')[5]===+before.fen().split(' ')[5]+1);assert(queryAll('cg-board')===1);});
 await check('history-pauses-computer-without-duplicate-move',async()=>{await click('Vai all’inizio');const before=fen();await new Promise(r=>setTimeout(r,1300));assert(fen()===before);assert(query('.engine-status').textContent?.includes('pausa'));await click('Vai alla partita corrente');});
 await check('computer-plays-with-automatic-analysis-off',async()=>{
  const toggle=query<HTMLInputElement>('.analysis-controls input[type=checkbox]');
  assert(toggle.checked);toggle.click();await tick();
  try {
   await click('Nuova partita');
   await wait(()=>new Chess(fen()).turn()==='b');
   assert(fen().split(' ')[5]==='1');
   assert(queryAll('.pv-list li')===0);
  } finally { if(!toggle.checked)toggle.click();await tick(); }
 });
 await check('terminal-state-no-computer-move',async()=>{const assist=[...host.querySelectorAll('label')].find(l=>l.textContent?.includes('Mostra assistenza'))?.querySelector('input');if(assist&&!assist.checked)assist.click();await tick();await load('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');const before=fen();await wait(()=>query('.analysis-card').getAttribute('data-phase')==='terminal');await new Promise(r=>setTimeout(r,800));assert(fen()===before);assert(query('[role=meter]')?.getAttribute('aria-valuenow')==='50');});
 await check('conservative-profile-restart',async()=>{await select('Modalità operativa','analysis');await click('Nuova partita');await click('Profilo conservativo · 1 thread / 32 MiB');await wait(()=>query('.engine-status').textContent?.includes('1 thread · Hash 32')??false);await analyzed();});
 await check('five-active-mount-dispose-cycles',async()=>{for(let n=0;n<5;n++){await fresh();await analyzed();flushSync(()=>root.render(null));await tick();assert(queryAll('cg-board')===0);}await fresh();await analyzed();});
 await check('no-javascript-errors-or-remote-requests',async()=>{assert(errors===0);assert((performance.getEntriesByType('resource') as PerformanceResourceTiming[]).every(r=>r.name.startsWith(location.origin+'/')||/^(blob:|data:)/.test(r.name)));});
 }finally{window.removeEventListener('error',error);window.removeEventListener('unhandledrejection',error);publish();run.disabled=false;}
};
flushSync(()=>root.render(<App/>));publish();
