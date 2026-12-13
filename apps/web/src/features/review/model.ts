import { Chess, type Move, type Square } from 'chess.js';
import { GameSession, type Result } from '../../domain/game.ts';
import { positionKey, type PositionContext } from '../../domain/position.ts';
import { assess } from '../../engine/assessment.ts';
import type { EvidencePacket } from '../../engine/evidence.ts';
import type { Delivery, Profile, Score } from '../../engine/types.ts';

export const RULE_VERSION = 1;
export const PRESETS = {
    quick: {label:'Rapido', scan:6, deep:9, time:160, deepTime:400, multipv:1, stable:1},
    standard: {label:'Standard', scan:8, deep:12, time:250, deepTime:750, multipv:3, stable:2},
    deep: {label:'Approfondito', scan:10, deep:15, time:500, deepTime:1600, multipv:3, stable:3},
} as const;
export type Preset = keyof typeof PRESETS;
export type Phase = 'Apertura'|'Mediogioco'|'Finale';
export type Grade = 'Migliore mossa'|'Ottima mossa'|'Buona mossa'|'Imprecisione'|'Errore'|'Grave errore'|'Mossa forzata'|'Indeterminata';
export type Motif = {name:string; level:'legale'|'linea'|'geometrico'; ply:number; san:string};
export type ReviewGame = {root:string; history:boolean; moves:string[]; result:Result; claimed:boolean};
export type ReviewHeader = {game:ReviewGame; preset:Preset; engine:Profile; version:number};
export type Ply = {
    index:number; move:Move; position:PositionContext; after:PositionContext; forced:boolean;
    phase:Phase; terminal:Score|null; missedMate:string|null;
};
export type ReviewRow = {
    index:number; stage:'scan'|'deep'; best:EvidencePacket; played:EvidencePacket|null; depth:number;
    grade:Grade; confirmed:boolean; loss:number|null; impact:number|null; critical:string|null;
    opportunity:string|null; sacrifice:string|null; motifs:Motif[];
};

export function captureGame(session:GameSession):ReviewGame {
    const snapshot = session.getSnapshot();
    const status = session.status(snapshot.live);
    return {
        root:snapshot.rootFen, history:snapshot.historyComplete, moves:session.path(snapshot.live).map(node=>node.uci),
        result:status.result, claimed:status.reason.startsWith('Patta reclamata'),
    };
}

export function materialPhase(board:Chess):Phase {
    let weight=0, queens=0, undeveloped=0;
    for(const piece of board.board().flat()){
        if(!piece)continue;
        weight+=({p:0,k:0,n:1,b:1,r:2,q:4})[piece.type];
        queens+=Number(piece.type==='q');
        if((piece.type==='b'||piece.type==='n')&&piece.square[1]===(piece.color==='w'?'1':'8'))undeveloped++;
    }
    if(weight<=8 || (queens===0&&weight<=12))return 'Finale';
    return weight>=20&&queens===2&&undeveloped>=4&&board.moveNumber()<=18?'Apertura':'Mediogioco';
}

function candidateMate(board:Chess, exclude:string){
    for(const candidate of board.moves({verbose:true})){
        if(!candidate.san.endsWith('#')||candidate.lan===exclude)continue;
        return candidate.san;
    }
    return null;
}

export async function reviewPlan(game:ReviewGame, signal?:AbortSignal){
    const local=new GameSession(game.root,game.history);
    const board=new Chess(game.root);
    const positions:Ply[]=[];
    for(const [index,uci] of game.moves.entries()){
        signal?.throwIfAborted();
        if(index&&index%64===0)await new Promise(resolve=>setTimeout(resolve,0));
        const context:PositionContext={variant:'standard',root_fen:game.root,history_complete:game.history,
            get moves_uci(){return game.moves.slice(0,index);},fen:local.node().fen};
        const forced=board.moves().length===1;
        const phase=materialPhase(board);
        const availableMate=candidateMate(board,uci);
        const move=board.move(uci);
        local.play(uci,false);
        const status=local.status();
        const claimed=game.claimed&&index+1===game.moves.length;
        const terminal:Score|null=status.terminal||claimed?{kind:'terminal',
            outcome:claimed||status.result==='1/2-1/2'?'draw':status.result==='1-0'?'white_win':'black_win',
            reason:claimed?'Patta reclamata':status.reason}:null;
        positions.push({index,move,position:context,after:{variant:'standard',root_fen:game.root,history_complete:game.history,
            fen:local.node().fen,get moves_uci(){return game.moves.slice(0,index+1);}},
            forced,phase,terminal,missedMate:move.san.endsWith('#')?null:availableMate});
    }
    return positions;
}

export async function reviewId(header:ReviewHeader){
    const {game,engine,preset,version}=header;
    const encoded=JSON.stringify([game.root,game.history,game.moves,game.result,game.claimed,preset,
        engine.id,engine.engine_digest,engine.nnue_digest,version]);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(encoded));
    return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

const points={p:1,n:3,b:3,r:5,q:9,k:0};
export function lineEvidence(fen:string, sequence:readonly string[]){
    const board=new Chess(fen);
    const motifs:Motif[]=[];
    const balances:number[]=[];
    const side=board.turn();
    let balance=0;
    const vacated=new Map<string,string>();
    let previousCapture:Move|null=null;
    for(const [idx,uci] of sequence.entries()){
        const target=uci.slice(2,4) as Square;
        const own=board.turn();
        const priorVictims=board.get(target)?.color===own?[]:board.board().flat().filter(piece=>
            piece?.color!==own&&piece?.type!=='k'&&piece?.square!==target&&piece&&
            board.attackers(piece.square,piece.color).includes(target)).map(piece=>piece!.square);
        const move=board.move(uci);
        const chosen=move.color===side?1:-1;
        balance+=chosen*((move.captured?points[move.captured]:0)+(move.promotion?points[move.promotion]-1:0));
        balances.push(balance);
        const add=(name:string,level:Motif['level'])=>motifs.push({name,level,ply:idx+1,san:move.san});
        if(move.promotion)add('Promozione nella variante','legale');
        const released=vacated.get(move.to);
        if(released===move.color)add('Sgombero di casa osservato','linea');
        vacated.delete(move.to);
        vacated.set(move.from,move.color);
        if(move.captured&&idx+1<sequence.length){
            const next=sequence[idx+1];
            if(next.slice(2,4)===move.to)add('Ricattura sulla stessa casa','linea');
        }
        if(move.captured&&priorVictims.some(square=>board.attackers(square,own).length>0&&
            board.attackers(square,board.turn()).length===0)){
            add('Difensore catturato e bersaglio senza difesa geometrica','geometrico');
        }
        if(previousCapture&&board.isCheck()&&move.to!==previousCapture.to&&
            sequence.slice(idx+1,idx+4).some(next=>next.slice(2,4)===previousCapture!.to)){
            add('Scacco intermedio prima del ritorno alla cattura','linea');
        }
        previousCapture=move.captured?move:null;
        if(board.isCheckmate())add('Matto riprodotto nella variante','linea');
        if(board.isCheck()){
            const king=board.board().flat().find(piece=>piece?.type==='k'&&piece.color===board.turn())!;
            const attackers=board.attackers(king.square,move.color);
            if(attackers.length>1)add('Doppio scacco','legale');
            else if(attackers.length===1&&attackers[0]!==move.to&&!move.isKingsideCastle()&&!move.isQueensideCastle())add('Scacco scoperto','legale');
            if(board.isCheckmate()&&king.square[1]===(board.turn()==='w'?'1':'8')&&attackers.length===1){
                const attacker=board.get(attackers[0]);
                if(attackers[0][1]===king.square[1]&&(attacker?.type==='r'||attacker?.type==='q'))add('Matto sulla traversa di fondo','linea');
            }
        }
    }
    return {motifs,balances};
}

function boundedImpact(before:number,played:number){
    const value=(cp:number)=>Math.tanh(cp/400);
    return Math.max(0,(value(before)-value(played))*100);
}

export function classify(ply:Ply,best:Delivery,played:Delivery|null,stage:ReviewRow['stage'],preset:Preset){
    const baseline=best.analysis.lines[0];
    const actual=played?.analysis.lines[0];
    const reference=played?assess(best.analysis,played.analysis,ply.move.lan,ply.move.color):null;
    const stable=best.analysis.quality.stable_best_depths>=PRESETS[preset].stable;
    const comparable=!!reference&&reference.loss_cp!==null&&actual?.root_move_uci===ply.move.lan;
    const confirmed=ply.forced||!!(comparable&&reference?.state==='consolidated'&&stable);
    const sign=ply.move.color==='w'?1:-1;
    const before=baseline?.score.kind==='cp'?sign*baseline.score.value:null;
    const after=actual?.score.kind==='cp'?sign*actual.score.value:null;
    const impact=comparable&&before!==null&&after!==null?boundedImpact(before,after):null;
    const loss=comparable?reference.loss_cp:null;
    let grade:Grade='Indeterminata';
    if(ply.forced)grade='Mossa forzata';
    else if(impact!==null&&loss!==null){
        if(baseline?.root_move_uci===ply.move.lan)grade='Migliore mossa';
        else if(impact<=2&&loss<=35)grade='Ottima mossa';
        else if(impact<=6)grade='Buona mossa';
        else if(impact<=15)grade='Imprecisione';
        else if(impact<=35)grade='Errore';
        else grade='Grave errore';
    }
    const playedLine=actual?lineEvidence(ply.position.fen,actual.moves_uci):null;
    const bestLine=baseline?lineEvidence(ply.position.fen,baseline.moves_uci):null;
    const count=Math.min(5,playedLine?.balances.length??0,bestLine?.balances.length??0);
    const materialSwing=count?bestLine!.balances[count-1]-playedLine!.balances[count-1]:0;
    const opportunity=ply.missedMate?('Matto in una mossa disponibile con '+ply.missedMate):
        confirmed&&impact!==null&&impact>=12&&materialSwing>=3?'Guadagno materiale nella variante alternativa, entro la finestra confrontata':
        confirmed&&before!==null&&after!==null&&before>=-35&&after<=-175?'Risorsa verso l’equilibrio nella ricerca comparabile':null;
    const winning=before!==null&&after!==null&&before>=250&&after<150;
    const mateShift=baseline?.score.kind==='mate'&&actual?.score.kind==='mate'&&baseline.score.bound==='exact'&&actual.score.bound==='exact'&&
        baseline.depth===actual.depth&&baseline.score.winner!==actual.score.winner;
    const critical=(opportunity??(confirmed&&winning?'Vantaggio ampio ridotto nella ricerca':
        confirmed&&impact!==null&&impact>=18?'Svolta nella valutazione comparabile':
        mateShift?'Prospettiva di matto diversa nelle linee':''))||null;
    let sacrifice:string|null=null;
    if(playedLine&&playedLine.balances.length>=2&&playedLine.balances[1]<=-3&&playedLine.balances[0]>=0){
        sacrifice=playedLine.balances.at(-1)!>=0?'Materiale recuperato nella variante':
            confirmed&&impact!==null&&impact<=2&&before!==null&&after!==null&&after>=120&&baseline?.root_move_uci===ply.move.lan&&
              best.analysis.lines.length>=2?'Sacrificio candidato con compensazione secondo il motore':'Cedimento materiale osservato nella variante';
    }
    return {index:ply.index,stage,depth:reference?.depth??baseline?.depth??0,grade,confirmed,loss,impact,critical,
        opportunity,sacrifice,motifs:[...(playedLine?.motifs??[])],best,played};
}

export function needsDeep(row:Pick<ReviewRow,'confirmed'|'impact'|'critical'|'sacrifice'|'grade'|'best'|'played'>, preset:Preset){
    if(row.grade==='Mossa forzata')return false;
    if(row.critical||row.sacrifice||(row.impact??0)>=12||
        row.best.alternatives[0]?.score.kind==='mate'||row.played?.alternatives[0]?.score.kind==='mate')return true;
    return preset==='deep'||(preset==='standard'&&!row.confirmed);
}

export function statistics(plies:readonly Ply[], rows:readonly ReviewRow[]){
    const groups=new Map<string,{reviewed:number;graded:number;provisional:number;score:number;counts:Partial<Record<Grade,number>>}>();
    for(const row of rows){
        const ply=plies[row.index];
        for(const key of [ply.move.color,ply.move.color+':'+ply.phase]){
            const group=groups.get(key)??{reviewed:0,graded:0,provisional:0,score:0,counts:{}};
            group.reviewed++;
            if(row.confirmed&&row.impact!==null&&row.grade!=='Mossa forzata'){
                group.graded++;
                group.score+=100-row.impact;
            }
            if(row.confirmed)group.counts[row.grade]=(group.counts[row.grade]??0)+1;
            else group.provisional++;
            groups.set(key,group);
        }
    }
    return [...groups].map(([key,g])=>({key,...g,accuracy:g.graded?Math.round(g.score/g.graded):null}));
}

export function positionScore(index:number, rows:readonly ReviewRow[], plies:readonly Ply[]):Score|null{
    return (index>0?plies[index-1]?.terminal:null)??rows[index]?.best.alternatives[0]?.score??null;
}

export async function reviewContext(position:PositionContext,id:string,index:number){
    return {session_id:id,game_id:id,node_id:String(index),revision:index,position_key:await positionKey(position)};
}
