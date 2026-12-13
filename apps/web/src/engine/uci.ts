import {Chess} from 'chess.js';
import {canonicalFen,uci,type PositionContext} from '../domain/position.ts';
import type {Pv,Score} from './types.ts';
import {EngineError} from './types.ts';
export const isUci=(value:string)=>/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(value);
export function replay(context:PositionContext){
 if(context.variant!=='standard'||context.moves_uci.length>10000)throw new EngineError('INVALID_POSITION_CONTEXT');
 const board=new Chess(context.root_fen);
 for(const move of context.moves_uci){if(!isUci(move))throw new EngineError('INVALID_UCI_MOVE');board.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});}
 if(canonicalFen(board)!==context.fen)throw new EngineError('POSITION_MISMATCH');
 return board;
}
export function normalize(kind:'cp'|'mate',value:number,turn:'w'|'b',bound:'exact'|'lower'|'upper'):Score{
 const normalizedBound=turn==='w'||bound==='exact'?bound:bound==='lower'?'upper':'lower';
 if(kind==='cp')return Object.freeze({kind,value:turn==='w'?value:-value,pov:'white',bound:normalizedBound});
 const winner=(value>0?turn:turn==='w'?'b':'w')==='w'?'white':'black';
 return Object.freeze({kind,winner,distance_moves:Math.abs(value),bound:normalizedBound});
}
export function parseOption(line:string){
 const match=line.match(/^option name (.+) type (spin|check|button|string|combo)(.*)$/);if(!match)return null;
 const number=(field:string)=>{const value=match[3].match(new RegExp(`(?:^| )${field} (-?\\d+)(?: |$)`));return value?Number(value[1]):null;};
 return {name:match[1],type:match[2],min:number('min'),max:number('max')};
}
export function parseInfo(line:string,fen:string):Pv|null{
 if(!line.startsWith('info ')||line.startsWith('info string '))return null;
 const score=line.match(/\bscore (cp|mate) (-?\d+)(?: (lowerbound|upperbound))?/),variant=line.match(/\bpv (.+)$/);
 if(!score||!variant)return null;
 const integer=(name:string)=>{const match=line.match(new RegExp(`(?:^| )${name} (\\d+)(?: |$)`));return match?Number(match[1]):null;};
 const depth=integer('depth'),rank=integer('multipv')??1;if(depth===null||depth<1||depth>255||rank<1||rank>5)return null;
 const moves=variant[1].trim().split(/\s+/);if(moves.length>256)return null;
 const board=new Chess(fen),turn=board.turn(),san:string[]=[];
 for(const move of moves){if(!isUci(move)||board.isCheckmate()||board.isStalemate())throw new EngineError('ILLEGAL_ENGINE_PV');try{san.push(board.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]}).san);}catch{throw new EngineError('ILLEGAL_ENGINE_PV');}}
 return Object.freeze({rank,root_move_uci:moves[0],moves_uci:Object.freeze(moves),san:Object.freeze(san),score:normalize(score[1] as 'cp'|'mate',Number(score[2]),turn,score[3]==='lowerbound'?'lower':score[3]==='upperbound'?'upper':'exact'),depth,seldepth:integer('seldepth'),nodes:integer('nodes'),nps:integer('nps'),replay_validated:true});
}
export function childPosition(context:PositionContext,move:string):PositionContext{
 const board=replay(context);if(!isUci(move))throw new EngineError('INVALID_UCI_MOVE');const played=board.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});
 return {variant:'standard',root_fen:context.root_fen,moves_uci:[...context.moves_uci,uci(played)],fen:canonicalFen(board,played),history_complete:context.history_complete};
}
export function terminalScore(board:Chess):Score|null{
 if(board.isCheckmate())return {kind:'terminal',outcome:board.turn()==='w'?'black_win':'white_win',reason:'Scacco matto'};
 if(board.isStalemate()||board.isInsufficientMaterial()||board.fen().split(' ')[4]&&+board.fen().split(' ')[4]>=150)return {kind:'terminal',outcome:'draw',reason:'Patta automatica'};
 // A threefold or 50-move claim is not an automatic terminal state.
 const history=board.history({verbose:true});const copy=new Chess(board.fen());let count=1;const key=(b:Chess)=>b.fen().split(' ').slice(0,4).join(' '),current=key(copy);
 for(let i=history.length-1;i>=0;i--){copy.load(history[i].before);if(key(copy)===current)count++;}
 return count>=5?{kind:'terminal',outcome:'draw',reason:'Quinta ripetizione'}:null;
}
