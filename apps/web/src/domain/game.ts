import { Chess, DEFAULT_POSITION, type Move, type Square } from 'chess.js';
import { canonicalFen, InputError, positionKey, repetitionKey, uci, validateFen, type PositionContext } from './position.ts';
export type Shape = Readonly<{
    orig: string;
    dest?: string;
    brush: string;
}>;
export type Result = '*' | '1-0' | '0-1' | '1/2-1/2';
export type Claim = {
    reason: 'threefold' | 'fifty';
    intended?: string;
};
export type GameNode = Readonly<{
    id: string;
    parent: string | null;
    children: readonly string[];
    ply: number;
    fen: string;
    san: string;
    uci: string;
    move: {
        from: string;
        to: string;
        piece: string;
        color: string;
        promotion?: string;
    } | null;
    repetition: string;
    occurrences: number;
    before: string;
    comment: string;
    nags: readonly number[];
    shapes: readonly Shape[];
}>;
export type Status = Readonly<{
    result: Result;
    reason: string;
    terminal: boolean;
    check: boolean;
    claimable: readonly Claim['reason'][];
    halfmoves: number;
    occurrences: number;
}>;
export type Study = {
    schema_version: 1;
    rootFen: string;
    historyComplete: boolean;
    headers: Record<string, string>;
    nodes: GameNode[];
    live: string;
    view: string;
    endings: [
        string,
        Result
    ][];
    claims: [
        string,
        Claim
    ][];
};
export type Snapshot = Readonly<{
    revision: number;
    treeRevision: number;
    view: string;
    live: string;
    rootFen: string;
    historyComplete: boolean;
}>;
function freezeNode(node: GameNode): GameNode {
    return Object.freeze({...node,children:Object.freeze([...node.children]),
        nags:Object.freeze([...node.nags]),shapes:Object.freeze(node.shapes.map(s=>Object.freeze({...s}))),
        move:node.move?Object.freeze({...node.move}):null});
}
export class GameSession {
    readonly sessionId = crypto.randomUUID();
    private nodes = new Map<string, GameNode>();
    private board: Chess;
    private snapshot: Snapshot;
    private subscribers = new Set<() => void>();
    private endings = new Map<string, Result>();
    private claims = new Map<string, Claim>();
    private nextId = 1;
    private statusCache = new Map<string, Status>();
    private mainCache: {
        key: string;
        value: readonly GameNode[];
    } | null = null;
    headers: Readonly<Record<string, string>>;
    constructor(fen = DEFAULT_POSITION, historyComplete = fen === DEFAULT_POSITION, headers: Record<string, string> = {}) {
        const rootFen = validateFen(fen);
        this.board = new Chess(rootFen);
        this.headers = Object.freeze({ ...headers });
        this.nodes.set('root', freezeNode({ id: 'root', parent: null, children: [], ply: 0, fen: rootFen, san: '', uci: '', move: null,
            repetition: repetitionKey(this.board), occurrences: 1, before: '', comment: '', nags: [], shapes: [] }));
        this.snapshot = Object.freeze({ revision: 0, treeRevision: 0, view: 'root', live: 'root', rootFen, historyComplete });
    }
    getSnapshot = () => this.snapshot;
    subscribe = (fn: () => void) => { this.subscribers.add(fn); return () => { this.subscribers.delete(fn); }; };
    get size() { return this.nodes.size; }
    node(id = this.snapshot.view): GameNode { const node = this.nodes.get(id); if (!node)
        throw new InputError('Posizione non trovata.'); return node; }
    private emit(view: string, live = this.snapshot.live, tree = false) {
        this.snapshot = Object.freeze({ ...this.snapshot, revision: this.snapshot.revision + 1, treeRevision: this.snapshot.treeRevision + (tree ? 1 : 0), view, live });
        for (const listener of this.subscribers)
            listener();
    }
    path(id = this.snapshot.view): GameNode[] {
        const path: GameNode[] = [];
        let node = this.node(id);
        while (node.parent) {
            path.push(node);
            node = this.node(node.parent);
        }
        return path.reverse();
    }
    line(): readonly GameNode[] {
        const key = this.snapshot.treeRevision + ':' + this.snapshot.live + ':' + this.snapshot.view;
        if (this.mainCache?.key === key)
            return this.mainCache.value;
        const value = this.snapshot.view === 'root' ? this.path(this.snapshot.live) : this.path();
        const preferred = new Map(this.path(this.snapshot.live).map(n => [n.parent, n.id]));
        let node = value.at(-1) ?? this.node('root');
        while (node.children.length) {
            node = this.node(preferred.get(node.id) ?? node.children[0]);
            value.push(node);
        }
        this.mainCache = { key, value: Object.freeze(value) };
        return this.mainCache.value;
    }
    context(): PositionContext { return { variant: 'standard', root_fen: this.snapshot.rootFen, moves_uci: this.path().map(n => n.uci), fen: this.node().fen, history_complete: this.snapshot.historyComplete }; }
    async identity() {
        const revision=this.snapshot.revision, context=this.context(), node_id=this.snapshot.view;
        return {session_id:this.sessionId,game_id:null,node_id,revision,position_key:await positionKey(context),position:context};
    }
    turn() { return this.board.turn(); }
    piece(square: Square) { return this.board.get(square); }
    legalMoves() { return this.status().terminal ? [] : this.board.moves({ verbose: true }); }
    private occurrences(key: string, parent: string): number {
        let count = 1, node: GameNode | undefined = this.node(parent);
        while (node) {
            if (node.repetition === key)
                count++;
            node = node.parent ? this.node(node.parent) : undefined;
        }
        return count;
    }
    status(id = this.snapshot.view): Status {
        const cached = this.statusCache.get(id);
        if (cached)
            return cached;
        const node = this.node(id), board = id === this.snapshot.view ? this.board : new Chess(node.fen), halfmoves = +node.fen.split(' ')[4], check = board.isCheck();
        let result: Result = '*', reason = check ? 'Scacco' : 'In corso', terminal = false;
        if (board.isCheckmate()) {
            result = board.turn() === 'w' ? '0-1' : '1-0';
            reason = 'Scacco matto';
            terminal = true;
        }
        else if (board.isStalemate()) {
            result = '1/2-1/2';
            reason = 'Stallo';
            terminal = true;
        }
        else if (board.isInsufficientMaterial()) {
            result = '1/2-1/2';
            reason = 'Materiale insufficiente';
            terminal = true;
        }
        else if (node.occurrences >= 5) {
            result = '1/2-1/2';
            reason = 'Quinta ripetizione: patta automatica';
            terminal = true;
        }
        else if (halfmoves >= 150) {
            result = '1/2-1/2';
            reason = '75 mosse: patta automatica';
            terminal = true;
        }
        else if (this.claims.has(id)) {
            result = '1/2-1/2';
            reason = this.claims.get(id)!.reason === 'threefold' ? 'Patta reclamata per ripetizione' : 'Patta reclamata per 50 mosse';
            terminal = true;
        }
        else if (this.endings.has(id)) {
            result = this.endings.get(id)!;
            reason = 'Risultato dichiarato nel PGN · posizione di studio';
        }
        const claimable: Claim['reason'][] = [];
        if (!terminal) {
            if (node.occurrences >= 3)
                claimable.push('threefold');
            if (halfmoves >= 100)
                claimable.push('fifty');
        }
        const status = Object.freeze({ result, reason, terminal, check, claimable:Object.freeze(claimable), halfmoves, occurrences: node.occurrences });
        this.statusCache.set(id, status);
        return status;
    }
    navigate(id: string) {
        if (id === this.snapshot.view)
            return;
        const dest = this.node(id), current = this.node();
        if (dest.parent === current.id) {
            this.board.move({ from: dest.uci.slice(0, 2), to: dest.uci.slice(2, 4), promotion: dest.uci[4] });
        }
        else if (current.parent === dest.id && this.board.history().length)
            this.board.undo();
        else {
            // FEN checkpoints preserve all position fields. Repetition history belongs
            // to the immutable tree and is never inferred from this shortened stack.
            const path = this.path(id);
            const start = Math.max(0, path.length - 32);
            this.board = new Chess(start ? path[start - 1].fen : this.snapshot.rootFen);
            for (const node of path.slice(start))
                this.board.move({ from: node.uci.slice(0, 2), to: node.uci.slice(2, 4), promotion: node.uci[4] });
        }
        this.emit(id);
    }
    previous() { const parent = this.node().parent; if (parent)
        this.navigate(parent); }
    next() { const node = this.node(); const path = this.path(this.snapshot.live); const preferred = path.find(n => n.parent === node.id); if (preferred || node.children[0])
        this.navigate(preferred?.id ?? node.children[0]); }
    first() { this.navigate('root'); }
    last() { this.navigate(this.snapshot.live); }
    setLive(id: string) { this.navigate(id); this.emit(id, id); }
    undo() { const parent = this.node(this.snapshot.live).parent; if (!parent)
        return; this.navigate(parent); this.emit(parent, parent); }
    play(input: string | {
        from: string;
        to: string;
        promotion?: string;
    }, emit = true): GameNode {
        if (this.status().terminal)
            throw new InputError('La posizione è conclusa. Torna indietro o inizia una nuova partita.');
        if (this.nodes.size >= 10001)
            throw new InputError('Limite di 10.000 mosse dello studio raggiunto.');
        let move: Move;
        if (typeof input === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(input))
            input = { from: input.slice(0, 2), to: input.slice(2, 4), promotion: input[4] };
        try {
            move = this.board.move(input, { strict: true });
        }
        catch {
            throw new InputError('Mossa non legale in questa posizione.');
        }
        const parent = this.node(), encoded = uci(move), existing = parent.children.map(id => this.node(id)).find(n => n.uci === encoded);
        let node: GameNode;
        if (existing)
            node = existing;
        else {
            const key = repetitionKey(this.board);
            node = freezeNode({ id: 'n' + this.nextId++, parent: parent.id, children: [], ply: parent.ply + 1, fen: canonicalFen(this.board, move), san: move.san, uci: encoded,
                move: { from: move.from, to: move.to, piece: move.piece, color: move.color, promotion: move.promotion }, repetition: key, occurrences: this.occurrences(key, parent.id), before: '', comment: '', nags: [], shapes: [] });
            this.nodes.set(node.id, node);
            this.nodes.set(parent.id, freezeNode({ ...parent, children: [...parent.children, node.id] }));
        }
        if (emit)
            this.emit(node.id, node.id, true);
        else
            this.snapshot = Object.freeze({ ...this.snapshot, view: node.id, live: node.id, treeRevision: this.snapshot.treeRevision + 1 });
        return node;
    }
    claimOptions(): Claim[] {
        if (this.snapshot.view !== this.snapshot.live || this.status().terminal)
            return [];
        const options: Claim[] = this.status().claimable.map(reason => ({ reason }));
        for (const move of this.board.moves({ verbose: true })) {
            this.board.move(move);
            const nextKey = repetitionKey(this.board), clock = +this.board.fen().split(' ')[4];
            this.board.undo();
            if (this.occurrences(nextKey, this.snapshot.view) >= 3)
                options.push({ reason: 'threefold', intended: uci(move) });
            if (clock >= 100)
                options.push({ reason: 'fifty', intended: uci(move) });
        }
        return options;
    }
    claimDraw(claim: Claim) {
        if (!this.claimOptions().some(x => x.reason === claim.reason && x.intended === claim.intended))
            throw new InputError('La richiesta di patta non è verificata.');
        this.claims.set(this.snapshot.view, Object.freeze({ ...claim }));
        this.statusCache.delete(this.snapshot.view);
        this.emit(this.snapshot.view, this.snapshot.live, true);
    }
    annotate(id: string, value: Partial<Pick<GameNode, 'before' | 'comment' | 'nags' | 'shapes'>>, emit = true) {
        const node = this.node(id);
        this.nodes.set(id, freezeNode({ ...node, ...value }));
        if (emit)
            this.emit(this.snapshot.view, this.snapshot.live, true);
    }
    declareResult(result: Result) { if (result !== '*')
        this.endings.set(this.snapshot.live, result); this.statusCache.delete(this.snapshot.live); }
    serialize(): Study { return { schema_version: 1, rootFen: this.snapshot.rootFen, historyComplete: this.snapshot.historyComplete, headers: { ...this.headers }, nodes: [...this.nodes.values()], live: this.snapshot.live, view: this.snapshot.view, endings: [...this.endings], claims: [...this.claims].map(([id,claim])=>[id,{...claim}]) }; }
    static fromStudy(study: Study): GameSession {
        if (study.schema_version !== 1 || study.nodes.length > 10001 || !study.nodes.length)
            throw new InputError('Studio non valido.');
        const session = new GameSession(study.rootFen, study.historyComplete, study.headers);
        session.nodes = new Map(study.nodes.map(n => [n.id, freezeNode(n)]));
        if (!session.nodes.has('root') || !session.nodes.has(study.live) || !session.nodes.has(study.view))
            throw new InputError('Studio non valido.');
        session.nextId = study.nodes.length + 1;
        session.endings = new Map(study.endings);
        session.claims = new Map(study.claims.map(([id,claim])=>[id,Object.freeze({...claim})]));
        session.snapshot = Object.freeze({ ...session.snapshot, live: study.live, treeRevision: 1 });
        session.navigate(study.view);
        return session;
    }
}
