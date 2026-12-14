/** Smoke with real Chromium on the loopback application. */
import {chromium,expect} from '@playwright/test';

const base=process.argv[2]??'http://127.0.0.1:8767';
if(new URL(base).hostname!=='127.0.0.1')throw new Error('LOCAL_ORIGIN_REQUIRED');
const browser=await chromium.launch({headless:true,timeout:15000});
try{
    const page=await browser.newPage({viewport:{width:390,height:820}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.name));
    await page.goto(base);
    await page.getByRole('button',{name:'Lezioni',exact:true}).click();
    await page.getByRole('button',{name:'Il salto del cavallo',exact:true}).click();
    await page.getByRole('button',{name:'Dimostrazione guidata'}).click();
    await page.getByRole('button',{name:'Passo successivo'}).click();
    await expect(page.getByText(/Dimostrazione 1\/1/)).toBeVisible();
    await page.getByRole('button',{name:'Prova dalla posizione'}).click();
    for(let step=0;step<4;step++)await page.getByRole('button',{name:`Suggerimento ${step}/4`}).click();
    await expect(page.getByText('Esito · Soluzione mostrata')).toBeVisible();
    await page.getByRole('button',{name:'Torna allo studio'}).click();
    await expect(page.getByRole('button',{name:'Game Review'})).toBeVisible();
    expect(errors).toEqual([]);
    console.log('LESSONS_BROWSER_PASS');
}finally{await browser.close();}
