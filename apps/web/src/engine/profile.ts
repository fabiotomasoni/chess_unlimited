import receipt from '../../../../third_party/stockfish.json' with {type:'json'};
import type {Profile} from './types.ts';
export const ENGINE_VERSION=receipt.package_version;
export function profile(threads:1|2=2,hash_mib:32|64=64,skill=20):Profile{
 const name=threads===2?'stockfish-19.wasm':'stockfish-19-single.wasm';
 const digest=receipt.files.find(f=>f.name===name)!.sha256;
 return Object.freeze({id:`sf-${ENGINE_VERSION}-${threads}-${hash_mib}-skill${skill}`,threads,hash_mib,skill,engine_digest:digest,nnue_digest:digest});
}
export const LEVELS={beginner:{label:'Iniziale',skill:2,budget:{max_time_ms:350,max_depth:6,max_nodes:null}},club:{label:'Intermedio',skill:10,budget:{max_time_ms:700,max_depth:12,max_nodes:null}},strong:{label:'Avanzato',skill:20,budget:{max_time_ms:1200,max_depth:null,max_nodes:null}}} as const;
export type Level=keyof typeof LEVELS;
export const PREDICTION_CANDIDATES = 1;
export const BUDGETS={quick:200,deep:1200,idle:2800,prediction:250,assessment:700} as const;
