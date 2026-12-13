import type {Score,Snapshot} from './types.ts';
export type Assessment=Readonly<{state:'provisional'|'consolidated'|'unavailable';label:string;loss_cp:number|null;before:Score|null;played:Score|null;after:Score|null;depth:number|null;reason:string;evidence_ids:readonly string[]}>;
const cp=(s:Score,turn:'w'|'b')=>s.kind==='cp'?s.value*(turn==='w'?1:-1):null;
export function assess(best:Snapshot,played:Snapshot,move:string,turn:'w'|'b',after:Score|null=null):Assessment{
 const a=best.lines[0],b=played.lines[0],base={before:a?.score??null,played:b?.score??null,after,depth:a?.depth??null,evidence_ids:[best.request_id,played.request_id]};
 if(!a||!b||best.profile.id!==played.profile.id||best.context.position_key!==played.context.position_key||best.quality.budget_ms!==played.quality.budget_ms||a.depth!==b.depth||!best.multipv_complete||!played.multipv_complete||a.score.kind==='terminal'||b.score.kind==='terminal'||a.score.bound!=='exact'||b.score.bound!=='exact')return {...base,state:'provisional',label:'Valutazione provvisoria',loss_cp:null,reason:'Ricerche non ancora comparabili per profondità, budget, profilo o bound.'};
 const state=a.depth>=8?'consolidated':'provisional';
 if(a.score.kind==='mate'||b.score.kind==='mate'){
  const mover=turn==='w'?'white':'black';
  if(a.score.kind==='mate'&&b.score.kind==='mate'&&a.score.winner===b.score.winner)return {...base,state,label:a.root_move_uci===move?'Migliore mossa':a.score.winner===mover?'Matto mantenuto nella ricerca':'Matto subito in entrambe le ricerche',loss_cp:null,reason:'Matto trattato separatamente dai centipawn.'};
  if(b.score.kind==='mate'&&b.score.winner!==mover&&!(a.score.kind==='mate'&&a.score.winner!==mover))return {...base,state:'provisional',label:'Matto subito nella ricerca',loss_cp:null,reason:'La ricerca vincolata rileva un matto subito; la sua assenza nella ricerca libera non dimostra che sia evitabile.'};
  return {...base,state:'provisional',label:'Opportunità di matto non confermata',loss_cp:null,reason:'Nessuna conversione matto→centipawn; un orizzonte limitato non dimostra l’assenza di un matto.'};
 }
 const loss=Math.max(0,cp(a.score,turn)!-cp(b.score,turn)!);
 const label=a.root_move_uci===move?'Migliore mossa':loss<=10?'Ottima mossa':loss<=40?'Buona mossa':loss<=90?'Imprecisione':loss<=200?'Errore':'Grave errore';
 return {...base,state,label,loss_cp:loss,reason:state==='consolidated'?'Stima preliminare M2: stessa profondità completata e budget, soglie documentate.':'Profondità inferiore a 8: classificazione ancora provvisoria.'};
}
export function compareAssessments(best:Map<number,Snapshot>,played:Map<number,Snapshot>,move:string,turn:'w'|'b'){
 const common=[...best.keys()].filter(d=>played.has(d)).sort((a,b)=>b-a)[0];
 return common===undefined?null:assess(best.get(common)!,played.get(common)!,move,turn);
}
export function whiteShare(score:Score|null){
 if(!score)return null;if(score.kind==='cp')return 50+45*Math.tanh(score.value/450);
 if(score.kind==='mate')return score.winner==='white'?100:0;
 return score.outcome==='draw'?50:score.outcome==='white_win'?100:0;
}
export function scoreText(score:Score|null){if(!score)return '—';if(score.kind==='cp')return (score.bound==='lower'?'≥':score.bound==='upper'?'≤':'')+(score.value>0?'+':'')+(score.value/100).toFixed(2);if(score.kind==='mate')return (score.bound==='lower'?'≥':score.bound==='upper'?'≤':'')+(score.winner==='white'?'+':'−')+'M'+score.distance_moves;return score.outcome==='draw'?'½–½':score.outcome==='white_win'?'1–0':'0–1';}
