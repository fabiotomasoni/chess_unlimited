/** Reproducible domain timings; no host inventory or generated timestamps. */
import {performance} from 'node:perf_hooks';
import {mkdirSync,writeFileSync} from 'node:fs';
import {longStudy} from '../../tests/m1/long-study.ts';
import {importPgn,exportPgn} from '../../apps/web/src/domain/pgn.ts';
const game=longStudy(),pgn=exportPgn(game),last=game.getSnapshot().live;
game.first();
const values:Record<string,number[]>={import_600_plies_ms:[],export_600_plies_ms:[],jump_600_plies_ms:[]};
for(let run=0;run<5;run++){
 let start=performance.now();const restored=importPgn(pgn);values.import_600_plies_ms.push(performance.now()-start);
 start=performance.now();exportPgn(restored);values.export_600_plies_ms.push(performance.now()-start);
 for(let j=0;j<20;j++){start=performance.now();game.navigate(j%2?'root':last);values.jump_600_plies_ms.push(performance.now()-start);}
}
const summary=Object.fromEntries(Object.entries(values).map(([key,v])=>{v.sort((a,b)=>a-b);return[key,{n:v.length,median:(v[Math.floor((v.length-1)/2)]+v[Math.ceil((v.length-1)/2)])/2,p95:v[Math.ceil(v.length*.95)-1],min:v[0],max:v.at(-1)}];}));
mkdirSync('.cache/m1',{recursive:true});writeFileSync('.cache/m1/domain-benchmark.json',JSON.stringify({method:'Node domain only; not browser input latency',summary},null,2)+'\n');writeFileSync('.cache/m1/long.pgn',pgn);console.log(JSON.stringify(summary));
