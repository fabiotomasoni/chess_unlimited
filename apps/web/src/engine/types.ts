import type {PositionContext} from '../domain/position.ts';
export type ContextRef={session_id:string;game_id:string|null;node_id:string|null;revision:number;position_key:string};
export function contextRef(value:ContextRef):ContextRef{const {session_id,game_id,node_id,revision,position_key}=value;return {session_id,game_id,node_id,revision,position_key};}
export type Score=Readonly<{kind:'cp';value:number;pov:'white';bound:'exact'|'lower'|'upper'}|{kind:'mate';winner:'white'|'black';distance_moves:number;bound:'exact'|'lower'|'upper'}|{kind:'terminal';outcome:'white_win'|'black_win'|'draw';reason:string}>;
export type Profile=Readonly<{id:string;threads:1|2;hash_mib:32|64;skill:number;engine_digest:string;nnue_digest:string}>;
export type Budget={max_time_ms:number;max_depth:number|null;max_nodes:number|null};
export type Purpose='play'|'current'|'assessment'|'selected'|'refine'|'prediction'|'review'|'review_deep';
export const PRIORITY:Record<Purpose,number>={play:0,current:1,assessment:2,selected:3,refine:7,prediction:8,review:5,review_deep:6};
export type SearchRequest={schema_version:1;request_id:string;context:ContextRef;position:PositionContext;profile:Profile;budget:Budget;multipv:1|3|5;searchmoves_uci:string[]|null;purpose:Purpose};
export type Pv=Readonly<{rank:number;root_move_uci:string;moves_uci:readonly string[];san:readonly string[];score:Score;depth:number;seldepth:number|null;nodes:number|null;nps:number|null;replay_validated:true}>;
export type Snapshot=Readonly<{schema_version:1;request_id:string;context:ContextRef;position:PositionContext;worker_epoch:number;engine_name:string;profile:Profile;multipv_requested:number;multipv_complete:boolean;lines:readonly Pv[];depth:number;elapsed_ms:number;nodes:number|null;nps:number|null;stage:'preliminary'|'refined';stop_reason:'running'|'budget'|'terminal'|'cancelled';bestmove:string|null;ponder:string|null;quality:Readonly<{budget_ms:number;stable_best_depths:number;validated:true}>}>;
export type EngineStatus={state:'idle'|'loading'|'ready'|'searching'|'stopping'|'error'|'disposed';threads:number;hash_mib:number;fallback:boolean;init_ms:number|null;error:string|null};
export type EngineEvent={type:'status';status:EngineStatus}|{type:'snapshot';snapshot:Snapshot}|{type:'completed';snapshot:Snapshot}|{type:'error';request_id:string|null;code:string};
export type Delivery={request_id:string;context:ContextRef;analysis:Snapshot;source:'engine'|'cache'|'prediction'|'shared'};
export interface EnginePort{initialize():Promise<EngineStatus>;run(request:SearchRequest,progress:(snapshot:Snapshot)=>void,signal:AbortSignal):Promise<Snapshot>;dispose():void}
export class EngineError extends Error{readonly code:string;constructor(code:string){super(code);this.code=code;}}
