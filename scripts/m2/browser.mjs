/** Reproducible real-browser runner. Browser startup failures remain BLOCKED. */
import {chromium,devices,expect} from '@playwright/test';
import fs from 'node:fs/promises';
const args=process.argv.slice(2),base=args.includes('--base')?args[args.indexOf('--base')+1]:'http://127.0.0.1:8767';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw new Error('LOCAL_ORIGIN_REQUIRED');
await fs.mkdir('.cache/m2/browser',{recursive:true});
const results={kind:'REAL_BROWSER_RUNNER',status:'NOT_RUN',checks:[],errors:[],remote:[]};let browser;
function localOnly(route){
 const url=route.request().url();
 if(/^(data:|blob:)/.test(url)||new URL(url).origin===new URL(base).origin)return route.continue();
 results.remote.push('OFF_ORIGIN_REQUEST');
 return route.abort();
}
try{
 browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1400,height:1050}});
 await context.route('**/*',localOnly);
 const page=await context.newPage();page.on('pageerror',()=>results.errors.push('JAVASCRIPT_ERROR'));
 await page.goto(base+'/m2-validation.html');
 for(const [name,id] of [['smoke','smoke'],['cache','cache'],['cancel','cancel']]){await page.locator('#'+id).click();await expect(page.locator('#'+id)).toBeEnabled({timeout:120000});const data=JSON.parse(await page.locator('#results').textContent());expect(data[name+'_status']).toBe('PASS');results.checks.push({name,status:'PASS'});}
 await page.goto(base+'/m2-app-validation.html');await page.locator('#run-app').click();await expect(page.locator('#run-app')).toBeEnabled({timeout:180000});
 const app=JSON.parse(await page.locator('#app-results').textContent());expect(app.rows.every(r=>r.status==='PASS')).toBe(true);expect(app.errors).toBe(0);results.checks.push({name:'app-dom-real-wasm',status:'PASS'});
 await fs.writeFile('.cache/m2/browser/app.json',JSON.stringify(app,null,2));
 await context.close();

 const mobile=await browser.newContext({...devices['Pixel 7'],reducedMotion:'reduce'});
 await mobile.route('**/*',localOnly);
 const phone=await mobile.newPage();
 phone.on('pageerror',()=>results.errors.push('JAVASCRIPT_ERROR'));
 await phone.goto(base+'/');
 await expect(phone.locator('.engine-status')).toContainText('thread',{timeout:120000});
 const viewport=await phone.evaluate(()=>{
  window.addEventListener('touchstart',event=>{if(event.isTrusted)document.documentElement.dataset.trustedTouch='yes';},{once:true});
  return {width:innerWidth,content:document.documentElement.scrollWidth,touch:navigator.maxTouchPoints};
 });
 expect(viewport.touch).toBeGreaterThan(0);
 expect(viewport.content).toBeLessThanOrEqual(viewport.width);
 const board=await phone.locator('cg-board').boundingBox();
 expect(board).not.toBeNull();
 await phone.touchscreen.tap(board.x+board.width*4.5/8,board.y+board.height*6.5/8);
 await phone.touchscreen.tap(board.x+board.width*4.5/8,board.y+board.height*4.5/8);
 await expect(phone.locator('html')).toHaveAttribute('data-trusted-touch','yes');
 const fen=await phone.getByLabel('FEN della posizione visualizzata').inputValue();
 expect(fen).toMatch(/ b KQkq e3 0 1$/);
 await expect(phone.locator('.analysis-card')).toHaveAttribute('data-analysis-fen',fen,{timeout:120000});
 await expect(phone.locator('.pv-list li').first()).toBeVisible();
 results.checks.push({name:'trusted-mobile-touch-and-analysis',status:'PASS'});
 await mobile.close();
 expect(results.errors).toEqual([]);expect(results.remote).toEqual([]);results.status='PASS';
}catch{results.status=browser?'FAIL':'BLOCKED';results.reason=browser?'REAL_BROWSER_VERIFICATION_FAILED':'BROWSER_LAUNCH_UNAVAILABLE';}
finally{await browser?.close();await fs.writeFile('.cache/m2/browser/results.json',JSON.stringify(results,null,2)+'\n');}
console.log(JSON.stringify({status:results.status,reason:results.reason??null}));process.exitCode=results.status==='PASS'?0:1;
