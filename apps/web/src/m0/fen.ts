/** Contract probe: preserve standard FEN's double-push target.
 * Chess.js 1.4 only retains its internal EP square if an adjacent pawn exists;
 * forceEnpassantSquare therefore cannot alone normalize a replay to Python's
 * fen(en_passant='fen'). Reconstruct this field from the validated last move.
 */
import type { Chess } from 'chess.js';

export function canonicalFen(board: Chess): string {
  const fields = board.fen({ forceEnpassantSquare: true }).split(' ');
  const last = board.history({ verbose: true }).at(-1);
  if (last?.piece === 'p' && Math.abs(Number(last.to[1]) - Number(last.from[1])) === 2) {
    fields[3] = last.from[0] + (Number(last.to[1]) + Number(last.from[1])) / 2;
  }
  return fields.join(' ');
}
