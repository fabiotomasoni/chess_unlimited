/** Full local browser verification. No inference, external traffic or host inventory. */
import {chromium,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {longStudy} from '../../tests/m1/long-study.ts';
import {exportPgn} from '../../apps/web/src/domain/pgn.ts';

const root=fileURLToPath(new URL('../../',import.meta.url));
const args=process.argv.slice(2),read=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const base=read('--base','http://127.0.0.1:8767');
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw new Error('Only local test origins allowed');
const out=path.join(root,'.cache/m1/browser');await fs.mkdir(out,{recursive:true});
const results=[],errors=[],remote=[],bench={desktop:[],mobile:[]};let browser;
const save=()=>fs.writeFile(path.join(out,'results.json'),JSON.stringify({results,errors,remote,bench},null,2));
const check=async(name,fn)=>{try{await fn();results.push({name,status:'PASS'});}catch(e){results.push({name,status:'FAIL',reason:String(e).replaceAll(root,'<PROJECT>')});}await save();console.log(name+': '+results.at(-1).status);};
let page,context;
async function fresh(mobile=false){
 await context?.close();
 context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1400,height:1050},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
 await context.route('**/*',route=>{const url=route.request().url();if(new URL(url).origin===new URL(base).origin||/^(data:|blob:)/.test(url))return route.continue();remote.push('OFF_ORIGIN_REQUEST');return route.abort();});
 page=await context.newPage();page.on('pageerror',()=>errors.push('JAVASCRIPT_ERROR'));
 await page.goto(base+'/?analysis=off',{waitUntil:'networkidle'});await expect(page.locator('cg-board piece')).toHaveCount(32);
 await page.evaluate(async()=>{const urls=[...new Set([...document.querySelectorAll('cg-board piece')].map(e=>getComputedStyle(e).backgroundImage.slice(4,-1).replace(/^['"]|['"]$/g,'')))];await Promise.all(urls.map(async src=>{const image=new Image();image.src=src;await image.decode();}));});
}
async function fen(){return page.getByLabel('FEN della posizione visualizzata').inputValue();}
async function enter(move){await page.getByLabel('Mossa da tastiera').fill(move);await page.getByRole('button',{name:'Muovi',exact:true}).click();}
async function square(key){const box=await page.getByTestId('board').boundingBox();const black=await page.locator('.board-frame').getAttribute('data-orientation')==='black';const file=key.charCodeAt(0)-97,rank=+key[1];return {x:box.x+(black?7-file:file)*box.width/8+box.width/16,y:box.y+(black?rank-1:8-rank)*box.height/8+box.height/16};}
async function clickMove(from,to,touch=false){for(const key of [from,to]){const p=await square(key);if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);}}
async function load(text,kind='pgn'){
 await page.getByRole('button',{name:'Importa PGN / FEN'}).click();await page.getByRole('button',{name:kind==='fen'?'Posizione FEN':'Partita PGN',exact:true}).click();
 await page.getByLabel(kind==='fen'?'Testo FEN':'Testo PGN',{exact:true}).fill(text);await page.getByRole('button',{name:'Importa e verifica'}).click();await expect(page.getByRole('dialog')).toHaveCount(0,{timeout:15000});
}
async function exportText(current=false){await page.getByRole('button',{name:'Esporta PGN',exact:true}).click();if(current)await page.getByRole('button',{name:'Partita corrente',exact:true}).click();await expect(page.getByRole('link',{name:'Scarica PGN'})).toBeVisible();const text=await page.getByLabel('PGN esportato').inputValue();await page.getByRole('button',{name:'Chiudi finestra'}).click();return text;}

try{
 browser=await chromium.launch({headless:true});
 await check('initial-render-local-svg-palette',async()=>{await fresh();await expect(page.getByRole('gridcell',{name:'d1: donna bianco',exact:true})).toHaveCount(1);await expect(page.getByRole('gridcell',{name:'e8: re nero',exact:true})).toHaveCount(1);
 const colors=await page.evaluate(()=>[getComputedStyle(document.documentElement).getPropertyValue('--square-light').trim(),getComputedStyle(document.documentElement).getPropertyValue('--square-dark').trim()]);expect(colors).toEqual(['#EBECD0','#779556']);await page.screenshot({path:path.join(out,'desktop.png'),fullPage:true});});
 await check('click-legal-last-move-highlight',async()=>{await fresh();await clickMove('e2','e4');await expect.poll(fen).toMatch(/ b KQkq e3 0 1$/);await expect(page.locator('square.last-move')).toHaveCount(2);});
 await check('illegal-click-is-atomic',async()=>{await fresh();const before=await fen();await clickMove('e2','e5');expect(await fen()).toBe(before);});
 await check('drag-and-drop',async()=>{await fresh();const a=await square('g1'),b=await square('f3');await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:12});await page.mouse.up();await expect.poll(fen).toMatch(/5N2/);});
 await check('keyboard-square-navigation',async()=>{await fresh();const cell=page.getByRole('gridcell',{name:'e2: pedone bianco',exact:true});await cell.focus();await page.keyboard.press('Enter');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');await page.keyboard.press('Enter');await expect.poll(fen).toMatch(/ b KQkq e3 0 1$/);});
 await check('orientation-and-coordinates',async()=>{await fresh();await page.getByRole('button',{name:'Inverti scacchiera'}).click();await expect(page.locator('.board-frame')).toHaveAttribute('data-orientation','black');await clickMove('e2','e4');await expect.poll(fen).toMatch(/ b KQkq e3 0 1$/);});
 await check('navigation-live-distinction-and-undo',async()=>{await fresh();await enter('e4');await enter('e5');const final=await fen();await page.getByRole('button',{name:'Vai all’inizio'}).click();await expect(page.getByText('Posizione storica · la partita corrente non è stata modificata')).toBeVisible();await page.getByRole('button',{name:'Vai alla partita corrente'}).click();expect(await fen()).toBe(final);await page.getByRole('button',{name:'Annulla ultima mossa della partita'}).click();await expect.poll(fen).toMatch(/ b KQkq e3 0 1$/);});
 await check('branches-and-pgn-roundtrip',async()=>{await fresh();await enter('e4');await enter('e5');await page.getByRole('button',{name:'Vai all’inizio'}).click();await enter('d4');const text=await exportText();expect(text).toContain('(1. e4');await load(text);await page.getByRole('button',{name:'Vai all’inizio'}).click();await expect(page.locator('.continuations button')).toHaveCount(2);});
 await check('pgn-comments-headers-nags-nested-variations',async()=>{await fresh();await load('[Event "Studio di prova"]\n1.e4! {Centro} (1.d4 d5 (1...Nf6) 2.c4) e5 *');const text=await exportText();expect(text).toContain('Studio di prova');expect(text).toContain('$1');expect(text).toContain('{Centro}');expect(text).toContain('Nf6');});
 await check('invalid-pgn-preserves-existing-game',async()=>{await fresh();await enter('e4');const before=await fen();await page.getByRole('button',{name:'Importa PGN / FEN'}).click();await page.getByLabel('Testo PGN',{exact:true}).fill('1.e5 *');await page.getByRole('button',{name:'Importa e verifica'}).click();await expect(page.getByRole('alert')).toBeVisible();await page.getByRole('button',{name:'Chiudi finestra'}).click();expect(await fen()).toBe(before);});
 await check('invalid-fen-preserves-existing-game',async()=>{await fresh();await enter('e4');const before=await fen();await page.getByRole('button',{name:'Importa PGN / FEN'}).click();await page.getByRole('button',{name:'Posizione FEN',exact:true}).click();await page.getByLabel('Testo FEN',{exact:true}).fill('not a valid fen');await page.getByRole('button',{name:'Importa e verifica'}).click();await expect(page.getByRole('alert')).toBeVisible();await page.getByRole('button',{name:'Chiudi finestra'}).click();expect(await fen()).toBe(before);});
 await check('fen-export-and-import-roundtrip',async()=>{await fresh();await enter('e4');const before=await fen();await load(before,'fen');expect(await fen()).toBe(before);expect(await exportText()).toContain('[FEN "'+before+'"]');});
 await check('export-keyboard-download-focus',async()=>{await fresh();await page.getByRole('button',{name:'Esporta PGN',exact:true}).click();await expect(page.getByRole('link',{name:'Scarica PGN'})).toBeVisible();await page.getByLabel('PGN esportato').focus();await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:'Scarica PGN'})).toBeFocused();await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Chiudi finestra'})).toBeFocused();await page.getByRole('button',{name:'Chiudi finestra'}).click();});
 for(const [role,label] of [['q','Promuovi a donna'],['n','Promuovi a cavallo'],['r','Promuovi a torre'],['b','Promuovi ad alfiere']])await check('promotion-'+role,async()=>{await fresh();await load('7k/P7/8/8/8/8/8/7K w - - 0 1','fen');const before=await fen();await clickMove('a7','a8');await expect(page.getByRole('dialog',{name:'Scegli la promozione'})).toBeVisible();expect(await fen()).toBe(before);await page.getByRole('button',{name:label,exact:true}).click();await expect.poll(fen).toMatch(new RegExp('^'+role.toUpperCase()+'6k/'));});
 await check('promotion-cancel-does-not-commit',async()=>{await fresh();await load('7k/P7/8/8/8/8/8/7K w - - 0 1','fen');const before=await fen();await clickMove('a7','a8');await page.getByRole('button',{name:'Chiudi finestra'}).click();expect(await fen()).toBe(before);});
 await check('castling-enpassant-checkmate-stalemate',async()=>{await fresh();await load('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1','fen');await enter('O-O');expect(await fen()).toContain('R4RK1');await load('1.e4 a6 2.e5 d5 *');await enter('exd6');await expect(page.getByRole('gridcell',{name:'d6: pedone bianco',exact:true})).toHaveCount(1);await expect(page.getByRole('gridcell',{name:'d5: vuota',exact:true})).toHaveCount(1);await load('7k/8/5KQ1/8/8/8/8/8 w - - 149 80','fen');await enter('Qg7#');await expect(page.getByText('Scacco matto',{exact:true})).toBeVisible();await load('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1','fen');await expect(page.getByText('Stallo',{exact:true})).toBeVisible();});
 await check('claimable-draw-and-automatic-draw',async()=>{await fresh();await load('1.Nf3 Nf6 2.Ng1 Ng8 3.Nf3 Nf6 4.Ng1 Ng8 *');await page.getByRole('button',{name:'Verifica patta'}).click();await page.getByRole('button',{name:'Terza ripetizione · posizione attuale',exact:true}).click();await expect(page.getByText('Patta reclamata per ripetizione',{exact:true})).toBeVisible();await load('7k/8/8/8/8/8/R7/K7 w - - 150 80','fen');await expect(page.getByText('75 mosse: patta automatica',{exact:true})).toBeVisible();});
 await check('manual-annotations-export',async()=>{await fresh();await page.getByRole('button',{name:'Annotazioni manuali'}).click();await page.getByRole('button',{name:'Aggiungi',exact:true}).click();await expect(page.locator('svg.cg-shapes line,svg.cg-shapes path')).not.toHaveCount(0);expect(await exportText()).toContain('[%cal Ge2e4]');});
 await check('mobile-touch-and-no-overflow',async()=>{await fresh(true);const width=await page.evaluate(()=>({body:document.documentElement.scrollWidth,viewport:innerWidth}));expect(width.body).toBeLessThanOrEqual(width.viewport);await clickMove('d2','d4',true);await expect.poll(fen).toMatch(/ b KQkq d3 0 1$/);await page.screenshot({path:path.join(out,'mobile.png'),fullPage:true});});
 const study=longStudy(),longPgn=exportPgn(study);
 await check('long-game-worker-import-navigation-render-window',async()=>{await fresh();await load(longPgn);await expect(page.locator('.move-row')).toHaveCount(16);const end=await fen();await page.getByRole('button',{name:'Vai all’inizio'}).click();await page.getByRole('button',{name:'Vai alla partita corrente'}).click();expect(await fen()).toBe(end);});
 for(const mobile of [false,true])for(let i=0;i<5;i++)await check(`performance-${mobile?'mobile':'desktop'}-${i+1}`,async()=>{
   await fresh(mobile);const loadMetric=await page.evaluate(()=>window.__M1_METRICS__.load_frame_ms);
   await clickMove('e2','e4',mobile);await clickMove('e7','e5',mobile);await load(longPgn);
   await page.evaluate(()=>{window.__M1_METRICS__.input_frame_ms=[];window.__M1_METRICS__.navigation_frame_ms=[];});
   for(let j=0;j<10;j++){await page.getByRole('button',{name:'Vai all’inizio'}).click();await page.getByRole('button',{name:'Vai alla partita corrente'}).click();}
   const values=await page.evaluate(()=>window.__M1_METRICS__);bench[mobile?'mobile':'desktop'].push({...values,load_frame_ms:loadMetric});
 });
 await check('prolonged-session-60-worker-roundtrips',async()=>{await fresh();for(let n=0;n<60;n++){await page.getByRole('button',{name:'Nuova partita',exact:true}).click();await enter('e4');await enter('e5');const before=await fen();await load(await exportText());expect(await fen()).toBe(before);}expect(await page.locator('cg-board').count()).toBe(1);});
 await check('no-remote-requests-or-javascript-errors',async()=>{expect(remote).toEqual([]);expect(errors).toEqual([]);});
}catch(e){results.push({name:'browser-execution',status:browser?'FAIL':'BLOCKED',reason:browser?'E2E_HARNESS_FAILURE':'BROWSER_LAUNCH_UNAVAILABLE'});}
finally{await save();await context?.close();await browser?.close();}
process.exitCode=results.some(r=>r.status!=='PASS')?1:0;
