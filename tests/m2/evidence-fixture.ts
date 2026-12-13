/** Explicit deterministic fixture for cross-runtime contract verification. */
import {evidencePacket} from '../../apps/web/src/engine/evidence.ts';
import {request,snapshot} from './helpers.ts';
export async function fixture(){const original=await request();const req={...original,request_id:'fixture-search',context:{...original.context,session_id:'fixture-session',game_id:null,node_id:'root',revision:0}};const packet=evidencePacket({request_id:'fixture-consumer',context:req.context,analysis:snapshot(req),source:'engine'});return {...packet,evidence_id:'fixture-evidence'};}
