/** Real browser integration. All actions are on the local application. */
import {chromium, expect} from '@playwright/test';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:8767');
if (!['127.0.0.1','localhost'].includes(base.hostname)) throw new Error('LOCAL_ORIGIN_REQUIRED');
let browser;
try {
    browser = await chromium.launch({headless:true,timeout:15000});
    const page = await browser.newPage({viewport:{width:1280,height:950}});
    const errors = [];
    page.on('pageerror',()=>errors.push('PAGE_ERROR'));
    await page.route('**/*',route=>{
        const url=route.request().url();
        return /^(blob|data):/.test(url)||new URL(url).origin===base.origin ? route.continue() : route.abort();
    });
    await page.goto(base.href);
    const coach=page.getByRole('region',{name:'Istruttore locale'});
    await expect(coach).toBeVisible();
    await coach.getByLabel('Usa Gemma').uncheck();
    await expect(coach.locator('.coach-blocks li').first()).toBeVisible({timeout:120000});
    const fen=page.getByLabel('FEN della posizione visualizzata');
    const initial=await fen.inputValue();
    const input=coach.getByLabel('Domanda sulla posizione');
    await input.fill('Cosa succede se gioco e2e4?');
    await coach.getByRole('button',{name:'Chiedi'}).click();
    await expect(coach.getByText(/Alternativa richiesta di Stockfish/)).toBeVisible({timeout:30000});
    await coach.getByRole('button',{name:'Esplora e4',exact:true}).first().click();
    await expect.poll(()=>fen.inputValue()).not.toBe(initial);
    await page.getByRole('button',{name:'Torna alla posizione originale'}).click();
    await expect.poll(()=>fen.inputValue()).toBe(initial);
    await page.setViewportSize({width:360,height:800});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    expect(errors).toEqual([]);
    console.log('M3 browser PASS');
} catch {
    console.log(browser?'M3 browser FAIL':'M3 browser BLOCKED');
    process.exitCode=1;
} finally {
    await browser?.close();
}
