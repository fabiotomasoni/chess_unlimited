/** Original deterministic fixture: no captures, no checks, no repeated claims. */
import { Chess } from 'chess.js';
import { GameSession } from '../../apps/web/src/domain/game.ts';
import { repetitionKey,uci } from '../../apps/web/src/domain/position.ts';
export function longStudy(plies=600):GameSession {
  const game=new GameSession(),seen=new Map([[game.node().repetition,1]]);let seed=173;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<plies;i++){
    const board=new Chess(game.node().fen),clock=+game.node().fen.split(' ')[4];
    const options=game.legalMoves().filter(m=>!m.captured&&!m.promotion).map(move=>({move,order:random()})).sort((a,b)=>a.order-b.order);
    const preferred=[...options.filter(x=>clock>=85?x.move.piece==='p':x.move.piece!=='p'),...options.filter(x=>clock>=85?x.move.piece!=='p':x.move.piece==='p')];
    let selected:string|undefined;
    for(const {move} of preferred){board.move(move);const safe=!board.isCheck()&&!board.isStalemate()&&(seen.get(repetitionKey(board))??0)<2&&+board.fen().split(' ')[4]<150;board.undo();if(safe){selected=uci(move);break;}}
    if(!selected)throw new Error('Unable to extend deterministic long-game fixture at ply '+i);
    game.play(selected);seen.set(game.node().repetition,(seen.get(game.node().repetition)??0)+1);
  }
  return game;
}
