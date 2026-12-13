import {GameSession} from '../../apps/web/src/domain/game.ts';
import {profile} from '../../apps/web/src/engine/profile.ts';
import type {SearchRequest,Snapshot} from '../../apps/web/src/engine/types.ts';
import {parseInfo} from '../../apps/web/src/engine/uci.ts';
export async function request(extra:Partial<SearchRequest>={}):Promise<SearchRequest>{const game=new GameSession(),identity=await game.identity();return {schema_version:1,request_id:crypto.randomUUID(),context:identity,position:identity.position,profile:profile(1),budget:{max_time_ms:200,max_depth:null,max_nodes:null},multipv:1,searchmoves_uci:null,purpose:'current',...extra};}
export function snapshot(req:SearchRequest,extra:Partial<Snapshot>={}):Snapshot{const line=parseInfo('info depth 10 seldepth 15 score cp 20 nodes 100 nps 1000 pv e2e4 e7e5',req.position.fen)!;return {schema_version:1,request_id:req.request_id,context:req.context,position:req.position,worker_epoch:1,engine_name:'Stockfish explicit test fixture',profile:req.profile,multipv_requested:req.multipv,multipv_complete:true,lines:[line],depth:10,elapsed_ms:200,nodes:100,nps:1000,stage:'refined',stop_reason:'budget',bestmove:'e2e4',ponder:'e7e5',quality:{budget_ms:req.budget.max_time_ms,stable_best_depths:3,validated:true},...extra};}
export const tick=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
