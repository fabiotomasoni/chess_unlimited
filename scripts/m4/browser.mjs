/** Real browser review smoke test. Uses only the local application. */
import {chromium, expect, devices} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const base=new URL(process.argv[2]??'http://127.0.0.1:8767');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw new Error('LOCAL_ORIGIN_REQUIRED');
let browser;
try {
    browser=await chromium.launch({headless:true,timeout:15000});
    const fixture=await readFile('tests/m4/fixtures/fools-mate.pgn','utf8');
    for(const configuration of [{viewport:{width:1280,height:950}},devices['Pixel 7']]){
        const context=await browser.newContext(configuration);
        const page=await context.newPage();
        const errors=[];
        page.on('pageerror',()=>errors.push('PAGE_ERROR'));
        await context.route('**/*',route=>{
            const url=route.request().url();
            return /^(blob|data):/.test(url)||new URL(url).origin===base.origin?route.continue():route.abort();
        });
        await page.goto(base.href);
        await page.getByRole('button',{name:'Importa PGN / FEN'}).click();
        await page.getByLabel('Testo PGN').fill(fixture);
        await page.getByRole('button',{name:'Importa e verifica'}).click();
        const result=page.getByText('Risultato della partita corrente').locator('..');
        await expect(result).toContainText('0-1');
        const original=await page.getByLabel('FEN della posizione visualizzata').inputValue();
        await page.getByRole('button',{name:'Game Review'}).click();
        await page.getByRole('button',{name:'Avvia revisione'}).click();
        await expect(page.getByRole('status').filter({hasText:'Completata'})).toBeVisible({timeout:120000});
        const graph=page.getByRole('slider',{name:'Posizione nel grafico'});
        await graph.focus();
        await page.keyboard.press('End');
        await expect(page.getByLabel('FEN visualizzata')).toHaveValue(original);
        await page.keyboard.press('ArrowLeft');
        await expect(page.getByLabel('FEN visualizzata')).not.toHaveValue(original);
        if(configuration.hasTouch){
            await page.getByRole('button',{name:'Successiva',exact:true}).tap();
            await expect(page.getByLabel('FEN visualizzata')).toHaveValue(original);
        }
        await page.getByRole('button',{name:'Torna allo studio'}).click();
        await expect(page.getByLabel('FEN della posizione visualizzata')).toHaveValue(original);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(configuration.viewport.width);
        expect(errors).toEqual([]);
        await context.close();
    }
    console.log('M4 browser PASS');
}catch{
    console.log(browser?'M4 browser FAIL':'M4 browser BLOCKED');
    process.exitCode=1;
}finally{await browser?.close();}
