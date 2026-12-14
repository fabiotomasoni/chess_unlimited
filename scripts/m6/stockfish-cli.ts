import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import type {UciWorker} from '../../apps/web/src/engine/transport.ts';

export function cli():UciWorker{
    const processHandle=spawn(process.execPath,['node_modules/stockfish/bin/stockfish-19-single.js'],{stdio:['pipe','pipe','ignore']});
    const lines=createInterface({input:processHandle.stdout});
    const worker:UciWorker={
        onmessage:null,onerror:null,onmessageerror:null,
        postMessage(command){processHandle.stdin.write(command+'\n');},
        terminate(){lines.close();processHandle.kill();},
    };
    lines.on('line',data=>worker.onmessage?.({data}));
    processHandle.on('error',error=>worker.onerror?.(error));
    processHandle.stdin.on('error',error=>worker.onerror?.(error));
    return worker;
}
