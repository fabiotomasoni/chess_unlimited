import { memo, useLayoutEffect, useRef, useState } from 'react';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Key } from '@lichess-org/chessground/types';
import type { Square } from 'chess.js';
import type { GameSession, Shape, Snapshot } from '../../domain/game.ts';
const NO_SHAPES:readonly Shape[]=Object.freeze([]);
const names: Record<string, string> = { k: 're', q: 'donna', r: 'torre', b: 'alfiere', n: 'cavallo', p: 'pedone' };
export const Board = memo(function Board({ session, snapshot, orientation, disabled, onMove, onShapes, autoShapes=NO_SHAPES }: {
    session: GameSession;
    snapshot: Snapshot;
    orientation: 'white' | 'black';
    disabled: boolean;
    onMove: (from: string, to: string) => void;
    onShapes: (shapes: Shape[]) => void;
    autoShapes?:readonly Shape[];
}) {
    const host = useRef<HTMLDivElement>(null), api = useRef<Api | null>(null);
    const moveRef = useRef(onMove), shapeRef = useRef(onShapes);
    moveRef.current = onMove;
    shapeRef.current = onShapes;
    const [focus, setFocus] = useState<Key>('e2');
    useLayoutEffect(() => {
        if (!host.current)
            return;
        api.current = Chessground(host.current, { coordinates: true, viewOnly: false, autoCastle: true, disableContextMenu: true, blockTouchScroll: true,
            movable: { free: false, showDests: true, rookCastle: false, events: { after: (from, to) => moveRef.current(from, to) } },
            premovable: { enabled: false }, predroppable: { enabled: false }, draggable: { enabled: true, showGhost: true, deleteOnDropOff: false },
            selectable: { enabled: true }, drawable: { brushes:{green:{key:'g',color:'#15781B',opacity:1,lineWidth:10},red:{key:'r',color:'#882020',opacity:1,lineWidth:10},blue:{key:'b',color:'#003088',opacity:1,lineWidth:10},yellow:{key:'y',color:'#e68f00',opacity:1,lineWidth:10},engineBest:{key:'engineBest',color:'#299dd1',opacity:.8,lineWidth:8},engineAlt:{key:'engineAlt',color:'#a7c7d7',opacity:.55,lineWidth:5},engineReply:{key:'engineReply',color:'#e4a449',opacity:.7,lineWidth:6}},enabled: true, visible: true, onChange: shapes => shapeRef.current(shapes.map(s => ({ orig: s.orig, dest: s.dest, brush: s.brush ?? 'green' }))) } });
        return () => { api.current?.destroy(); api.current = null; };
    }, []);
    useLayoutEffect(() => {
        const node = session.node(), status = session.status(), dests = new Map<Key, Key[]>();
        if (!disabled)
            for (const move of session.legalMoves()) {
                const from = move.from as Key, to = move.to as Key;
                const list = dests.get(from) ?? [];
                if (!list.includes(to))
                    list.push(to);
                dests.set(from, list);
            }
        api.current?.set({ fen: node.fen, orientation, turnColor: session.turn() === 'w' ? 'white' : 'black', check: status.check,
            lastMove: node.move ? [node.move.from as Key, node.move.to as Key] : [],
            animation: { enabled: !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: 150 },
            movable: { color: disabled || status.terminal ? undefined : session.turn() === 'w' ? 'white' : 'black', dests },
            draggable: { enabled: !disabled }, selectable: { enabled: !disabled }, drawable: { shapes: node.shapes.map(s => ({ ...s, orig: s.orig as Key, dest: s.dest as Key | undefined })) } });
    }, [session, snapshot.revision, orientation, disabled]);
    useLayoutEffect(()=>{api.current?.setAutoShapes(autoShapes.map(s=>({...s,orig:s.orig as Key,dest:s.dest as Key|undefined})));},[autoShapes]);
    const files = (orientation === 'white' ? 'abcdefgh' : 'hgfedcba').split(''), ranks = (orientation === 'white' ? '87654321' : '12345678').split('');
    return <div className="board-frame" data-orientation={orientation}>
    <div ref={host} className="board-ground" aria-hidden="true" data-testid="board"/>
    <div className="keyboard-grid" role="grid" aria-label="Scacchiera interattiva" aria-rowcount={8} aria-colcount={8}>
      {ranks.flatMap((rank, row) => files.map((file, col) => {
            const square = (file + rank) as Key, piece = session.piece(square as Square);
            return <button key={square} role="gridcell" data-square={square} tabIndex={square === focus ? 0 : -1} aria-label={`${square}: ${piece ? names[piece.type] + ' ' + (piece.color === 'w' ? 'bianco' : 'nero') : 'vuota'}`} aria-rowindex={row + 1} aria-colindex={col + 1} style={{ gridRow: row + 1, gridColumn: col + 1 }} onFocus={() => setFocus(square)} onKeyDown={event => {
                    if (['Enter', ' '].includes(event.key)) {
                        event.preventDefault();
                        if (!disabled)
                            api.current?.selectSquare(square, true);
                        return;
                    }
                    const offset: Record<string, number[]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
                    const delta = offset[event.key];
                    if (!delta)
                        return;
                    event.preventDefault();
                    const next = (files[Math.max(0, Math.min(7, col + delta[0]))] + ranks[Math.max(0, Math.min(7, row + delta[1]))]) as Key;
                    setFocus(next);
                    host.current?.parentElement?.querySelector<HTMLButtonElement>(`[data-square="${next}"]`)?.focus();
                }}><span className="sr-only">{square}</span></button>;
        }))}
    </div>
  </div>;
});
