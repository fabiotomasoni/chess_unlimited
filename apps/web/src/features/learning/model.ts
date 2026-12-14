import {Chess, type Move, type Square} from 'chess.js';
import type {EvidencePacket} from '../../engine/evidence.ts';
import raw from '../../../../../curriculum/catalog.json' with {type:'json'};
import type {ReviewGame, ReviewRow} from '../review/model.ts';

export const VERSION=1;
export type Branches=Record<string,string[]>;
export type Exercise={id:string;concept:string;root:string;history:string[];goal:string;target:string|null;
    prompt:string;proof:Record<string,Branches>;difficulty:number;verifier:number;
    engineLines?:Record<string,{cp:number;pv:string[]}>;
    reviewEvidence?:EvidencePacket;origin?:{kind:'review'|'position';played?:string;color:'w'|'b'}};
export type Lesson={id:string;area:string;difficulty:number;mode:string;requires:string[];title:string;
    explanation:string;prompt:string;status:string;exercises:string[]};
export const curriculum=raw as unknown as {version:number;concepts:Lesson[];exercises:Exercise[]};
export const exercises=new Map(curriculum.exercises.map(exercise=>[exercise.id,exercise]));
export const lessons=new Map(curriculum.concepts.map(lesson=>[lesson.id,lesson]));
export type Outcome='pending'|'autonomous'|'assisted'|'revealed'|'abandoned';
export type Action={kind:'hint'|'leave'|'preview'}|{kind:'move';uci:string};
export type Attempt={id:string;exercise:string;started:number;updated:number;actions:Action[];custom?:Exercise;resume_events?:number};
export type State={phase:'attempt'|'continuation'|Outcome;plies:string[];wrong:number;hints:number;exposed:boolean;feedback:string};
const initial:State={phase:'attempt',plies:[],wrong:0,hints:0,exposed:false,feedback:''};
const names={p:'pedone',n:'cavallo',b:'alfiere',r:'torre',q:'donna',k:'re'};

function applyMove(board:Chess,input:string){
    const uci=input.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
    return board.move(uci?{from:uci[1],to:uci[2],promotion:uci[3]}:input,{strict:true});
}
export function moveLabel(board:Chess,input:string){
    return applyMove(new Chess(board.fen({forceEnpassantSquare:true})),input).san;
}

export function replayExercise(exercise:Exercise, plies:readonly string[]=[]){
    const board=new Chess(exercise.root);
    for(const uci of [...exercise.history,...plies])applyMove(board,uci);
    return board;
}

export function available(exercise:Exercise,state:State){
    if(state.phase==='attempt')return Object.keys(exercise.proof).sort();
    if(state.phase==='continuation')return exercise.proof[state.plies[0]][state.plies[1]]??[];
    return [];
}

export function consequence(board:Chess,move:Move){
    const after=new Chess(board.fen({forceEnpassantSquare:true}));
    applyMove(after,move.lan);
    if(after.isCheckmate())return 'La posizione risultante è scacco matto.';
    if(after.isStalemate())return 'La posizione risultante è stallo.';
    if(move.promotion)return 'Il pedone diventa '+names[move.promotion]+'.';
    if(move.captured)return 'La mossa cattura un '+names[move.captured]+'.';
    if(after.isCheck())return 'La mossa dà scacco, con '+after.moves().length+' risposte legali.';
    return 'L’avversario ha '+after.moves().length+' risposte legali.';
}

function advance(exercise:Exercise,state:State,action:Action):State{
    if(state.phase!=='attempt'&&state.phase!=='continuation')throw new Error('ATTEMPT_CLOSED');
    if(action.kind==='preview'){
        if(state.phase!=='attempt'||state.plies.length||state.hints||state.wrong||state.exposed)throw new Error('EXPOSURE_OUT_OF_ORDER');
        return {...state,exposed:true,feedback:'La soluzione è già stata vista. La prova viene conteggiata come assistita.'};
    }
    if(action.kind==='leave')return {...state,phase:'abandoned',feedback:'Tentativo non completato.'};
    if(action.kind==='hint'){
        const hints=state.hints+1;
        if(hints===4)return {...state,hints,phase:'revealed',feedback:'Soluzione mostrata.'};
        return {...state,hints};
    }
    if(action.kind!=='move')throw new Error('INVALID_LEARNING_ACTION');
    if(!available(exercise,state).includes(action.uci))return {...state,wrong:state.wrong+1};
    const plies=[...state.plies,action.uci];
    const replies=Object.keys(exercise.proof[action.uci]??{}).sort();
    if(state.phase==='attempt'&&replies.length){
        return {...state,phase:'continuation',plies:[...plies,replies[0]],feedback:'Prima mossa corretta. Completa la linea dopo la risposta mostrata.'};
    }
    return {...state,phase:state.hints||state.wrong||state.exposed?'assisted':'autonomous',plies};
}

export function transition(exercise:Exercise,state:State,action:Action):State{
    const next=advance(exercise,state,action);
    if(action.kind==='hint'&&next.phase!=='revealed')return {...next,feedback:hint(exercise,state,next.hints)};
    if(action.kind!=='move')return next;
    const board=replayExercise(exercise,state.plies);
    const move=board.moves({verbose:true}).find(candidate=>candidate.lan===action.uci);
    if(!move)throw new Error('ILLEGAL_LEARNING_MOVE');
    if(next.wrong>state.wrong){
        return {...next,feedback:move.san+' è legale, ma non raggiunge l’obiettivo della prova. '+consequence(board,move)};
    }
    return next.phase==='continuation'?next:{...next,feedback:move.san+' soddisfa l’obiettivo.'};
}

export function outcome(exercise:Exercise,actions:readonly Action[]){
    return actions.reduce((state,action)=>transition(exercise,state,action),initial);
}

// Only for already validated attempt events. Incoming moves always use transition.
export function projectAttempt(exercise:Exercise,actions:readonly Action[]){
    return actions.reduce((state,action)=>advance(exercise,state,action),initial);
}

export function hint(exercise:Exercise,state:State,level:number){
    const lesson=lessons.get(exercise.concept);
    const board=replayExercise(exercise,state.plies);
    const candidates=available(exercise,state);
    const move=board.moves({verbose:true}).find(candidate=>candidate.lan===candidates[0]);
    if(!move)return lesson?.explanation??exercise.prompt;
    if(level===1)return lesson?.explanation??exercise.prompt;
    if(level===2)return 'Esamina una destinazione nella zona '+(Number(move.to[1])<=4?'delle traverse 1–4.':'delle traverse 5–8.');
    return 'Considera il '+names[move.piece]+' in '+move.from+'.';
}

export function solution(exercise:Exercise,state?:State):{moves:string[];san:string[]}{
    const first=state?.plies[0]??Object.keys(exercise.proof).sort()[0];
    const branch=exercise.proof[first];
    const reply=state?.plies[1]??Object.keys(branch).sort()[0];
    const moves=exercise.engineLines?.[first]?.pv??(reply?[first,reply,state?.plies[2]??branch[reply][0]]:[first]);
    const board=replayExercise(exercise);
    return {moves,san:moves.map(move=>applyMove(board,move).san)};
}

export function legalInput(board:Chess,input:string):Move|null{
    try{return applyMove(new Chess(board.fen({forceEnpassantSquare:true})),input.trim().replaceAll('0','O'));}
    catch{return null;}
}

function threatened(board:Chess,square:Square){
    const side=board.turn();
    const view=board.fen().split(' ');
    view[1]=side==='w'?'b':'w';
    view[3]='-';
    const mirrored=new Chess(view.join(' '));
    return mirrored.moves({verbose:true}).some(move=>move.to===square&&!!move.captured);
}

export function fromPosition(root:string,history:string[],color:'w'|'b',played?:string,protect=false,authoritativeReview=false):Exercise|null{
    try{
        // Review provenance is supplied only by the selected stored or live review row.
        const proof:Record<string,Branches>={};
        const board=new Chess(root);
        for(const move of history){
            if(board.isGameOver())return null;
            applyMove(board,move);
        }
        if(board.turn()!==color||board.isGameOver())return null;
        const legal=board.moves({verbose:true});
        if(played&&!legal.some(move=>move.lan===played))return null;
        for(const move of legal)if(move.san.endsWith('#'))proof[move.lan]={};
        let target:Square|null=null;
        let concept='mate';
        if(!Object.keys(proof).length&&protect&&played){
            const historical=legal.find(move=>move.lan===played);
            if(!historical)return null;
            for(const group of board.board())for(const piece of group){
                if(target||!piece||piece.color!==color||!['n','b','r','q'].includes(piece.type)||!threatened(board,piece.square))continue;
                const after=new Chess(board.fen());
                applyMove(after,historical.lan);
                const square=historical.from===piece.square?historical.to:piece.square;
                if(!after.moves({verbose:true}).some(reply=>reply.to===square&&!!reply.captured))continue;
                target=piece.square;
            }
            if(target){
                const subject=target;
                concept='protect';
                for(const move of legal){
                    const after=new Chess(board.fen());
                    applyMove(after,move.lan);
                    const square=move.from===subject?move.to:subject;
                    if(!after.isStalemate()&&!after.moves({verbose:true}).some(reply=>reply.to===square&&!!reply.captured))proof[move.lan]={};
                }
            }
        }
        if(!Object.keys(proof).length||(played&&Object.hasOwn(proof,played)))return null;
        const lesson=lessons.get(concept)!;
        return {id:'generated',concept,root,history,goal:concept,target,proof,difficulty:lesson.difficulty,verifier:VERSION,
            prompt:lesson.prompt+(target?' Pezzo indicato: '+target+'.':''),origin:{kind:authoritativeReview?'review':'position',color,played}};
    }catch{return null;}
}

export function fromReview(game:ReviewGame,row:ReviewRow,color:'w'|'b'){
    const position=row.best.position;
    if(!row.confirmed&&!row.opportunity?.startsWith('Matto in una mossa'))return null;
    const exercise=fromPosition(game.root,position.moves_uci,color,game.moves[row.index],!!row.confirmed&&
        (row.grade==='Errore'||row.grade==='Grave errore'),true);
    return exercise?{...exercise,reviewEvidence:row.best}:null;
}
