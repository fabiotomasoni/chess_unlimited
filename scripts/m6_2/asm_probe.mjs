/** Drive the ASM engine through UCI until the allocation probe has run. */
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
const child=spawn(process.execPath,['--require','./scripts/m6_2/asm_network.cjs',process.argv[2]],
    {stdio:['pipe','pipe','inherit']});
const timer=setTimeout(()=>{ child.kill(); process.exitCode=1; },10000);
const output=createInterface({input:child.stdout});
output.on('line',line=>{
    if(/^(id name|option name EvalFile|uciok|readyok|bestmove|verified_nnue)/.test(line))console.log(line);
    if(line==='uciok')child.stdin.write('isready\n');
    if(line==='readyok')child.stdin.write('position startpos\ngo depth 3\n');
});
child.on('exit', code=>{clearTimeout(timer);if(code!==0)process.exitCode=1;});
child.stdin.write('uci\n');
