/** Verifiable transport contract for M3. No language-model call is made here. */
import type {Assessment} from './assessment.ts';
import type {Delivery} from './types.ts';
import {contextRef} from './types.ts';
export function evidencePacket(delivery:Delivery,playedMove:string|null=null,comparison:Assessment|null=null){
 if(delivery.context.position_key!==delivery.analysis.context.position_key||delivery.analysis.lines.some(line=>!line.replay_validated)||playedMove!==null&&playedMove!==delivery.analysis.position.moves_uci.at(-1))throw new Error('UNVERIFIED_EVIDENCE');
 return {schema_version:1 as const,evidence_id:crypto.randomUUID(),language_model:'gemma4:12b' as const,context:contextRef(delivery.context),position:delivery.analysis.position,played_move_uci:playedMove,
  engine:{name:delivery.analysis.engine_name,profile:delivery.analysis.profile,worker_epoch:delivery.analysis.worker_epoch,source_request_id:delivery.analysis.request_id,source_context:contextRef(delivery.analysis.context)},
  alternatives:delivery.analysis.lines,comparison,quality:{stage:delivery.analysis.stage,stop_reason:delivery.analysis.stop_reason,multipv_complete:delivery.analysis.multipv_complete,multipv_requested:delivery.analysis.multipv_requested,depth:delivery.analysis.depth,budget_ms:delivery.analysis.quality.budget_ms,stable_best_depths:delivery.analysis.quality.stable_best_depths},
  source:delivery.source,limitations:['Engine evaluation is computational evidence, not an exhaustive tactical proof.','Budget the future language-model context; never silently truncate verified lines.']};
}
export type EvidencePacket=ReturnType<typeof evidencePacket>;
