/** Capability probe only. No app, external URL, permission escalation or security changes. */
import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
const out='.cache/m1-1';await mkdir(out,{recursive:true});let browser;
let result;
try{
 browser=await chromium.launch({headless:true,timeout:15000,...(process.argv.includes('--full')?{channel:'chromium'}:{})});
 const page=await browser.newPage();await page.setContent('<title>Local capability probe</title>');
 result={launch:'PASS',page:await page.title()==='Local capability probe'?'PASS':'FAIL'};
}catch(error){
 const raw=String(error);await writeFile(out+'/browser-launch-private.log',raw);
 result={launch:'BLOCKED',reason:raw.includes('MachPortRendezvous')?'IPC_PERMISSION_DENIED':/Executable doesn.t exist/.test(raw)?'MISSING_BROWSER':'BROWSER_PROCESS_UNAVAILABLE'};
}finally{await browser?.close();}
await writeFile(out+'/browser-capability.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));process.exitCode=result.launch==='PASS'?0:2;
