import { Chess, type Move, type Square } from 'chess.js';
export class InputError extends Error {
    constructor(message: string) { super(message); this.name = 'InputError'; }
}
export function canonicalFen(board: Chess, last = board.history({ verbose: true }).at(-1)): string {
    const fields = board.fen({ forceEnpassantSquare: true }).split(' ');
    if (last?.piece === 'p' && Math.abs(+last.to[1] - +last.from[1]) === 2)
        fields[3] = last.from[0] + (+last.to[1] + +last.from[1]) / 2;
    return fields.join(' ');
}
export const uci = (move: Move) => move.from + move.to + (move.promotion ?? '');
export const repetitionKey = (board: Chess) => board.fen().split(' ').slice(0, 4).join(' ');
export function validateFen(input: string): string {
    const fen = input.trim();
    if (fen.length > 200 || fen.split(/\s+/).length !== 6)
        throw new InputError('La FEN deve contenere tutti e sei i campi.');
    let board: Chess;
    try {
        board = new Chess(fen);
    }
    catch {
        throw new InputError('FEN non valida: controlla pezzi, turno e contatori.');
    }
    const pieces = board.board().flat().filter(piece => piece !== null);
    const white = pieces.find(p => p.type === 'k' && p.color === 'w')!;
    const black = pieces.find(p => p.type === 'k' && p.color === 'b')!;
    if (Math.abs(white.square.charCodeAt(0) - black.square.charCodeAt(0)) <= 1 && Math.abs(+white.square[1] - +black.square[1]) <= 1)
        throw new InputError('I due re non possono essere adiacenti.');
    const previous = board.turn() === 'w' ? black : white;
    if (board.isAttacked(previous.square, board.turn()))
        throw new InputError('Il re della parte che ha appena mosso non può essere sotto scacco.');
    for (const color of ['w', 'b']) {
        if (pieces.filter(p => p.color === color).length > 16 || pieces.filter(p => p.color === color && p.type === 'p').length > 8)
            throw new InputError('Numero di pezzi o pedoni impossibile.');
    }
    const fields = fen.split(/\s+/);
    for (const [right, king, rook, color] of [['K', 'e1', 'h1', 'w'], ['Q', 'e1', 'a1', 'w'], ['k', 'e8', 'h8', 'b'], ['q', 'e8', 'a8', 'b']] as const) {
        if (fields[2].includes(right) && (board.get(king)?.type !== 'k' || board.get(king)?.color !== color || board.get(rook)?.type !== 'r' || board.get(rook)?.color !== color))
            throw new InputError('Diritti di arrocco incoerenti con la posizione.');
    }
    if (fields[3] !== '-') {
        const ep = fields[3] as Square, file = ep[0], pawnRank = board.turn() === 'w' ? '5' : '4', originRank = board.turn() === 'w' ? '7' : '2';
        const pawn = board.get((file + pawnRank) as Square);
        if (board.get(ep) || board.get((file + originRank) as Square) || pawn?.type !== 'p' || pawn.color === board.turn() || +fields[4] !== 0)
            throw new InputError('Informazione en passant incoerente.');
    }
    return canonicalFen(board);
}
export type PositionContext = {
    variant: 'standard';
    root_fen: string;
    moves_uci: string[];
    fen: string;
    history_complete: boolean;
};
export async function positionKey(context: PositionContext): Promise<string> {
    const bytes = new TextEncoder().encode(JSON.stringify([context.variant, context.root_fen, context.moves_uci, context.history_complete, context.fen]));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(hash)].map(x => x.toString(16).padStart(2, '0')).join('');
}
