import { DEFAULT_POSITION } from 'chess.js';
import { GameSession, type GameNode, type Result, type Shape } from './game.ts';
import { InputError } from './position.ts';
const MAX_BYTES = 1000000, MAX_NESTING = 32;
const results = new Set(['*', '1-0', '0-1', '1/2-1/2']);
const brushes: Record<string, string> = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };
export function commentShapes(text: string): Shape[] {
    const shapes: Shape[] = [];
    for (const match of text.matchAll(/\[%c(al|sl)\s+([^\]]+)\]/g))
        for (const item of match[2].split(',')) {
            const m = item.trim().match(/^([GRBY])([a-h][1-8])([a-h][1-8])?$/);
            if (m && (match[1] === 'al' ? !!m[3] : !m[3]))
                shapes.push({ brush: brushes[m[1]], orig: m[2], ...(m[3] ? { dest: m[3] } : {}) });
        }
    return shapes;
}
function tokens(text: string): {
    kind: 'word' | 'comment' | 'open' | 'close' | 'nag';
    value: string;
}[] {
    const out: ReturnType<typeof tokens> = [];
    for (let i = 0; i < text.length;) {
        const c = text[i];
        if (/\s/.test(c)) {
            i++;
            continue;
        }
        if (c === '(' || c === ')') {
            out.push({ kind: c === '(' ? 'open' : 'close', value: c });
            i++;
            continue;
        }
        if (c === '{') {
            const end = text.indexOf('}', i + 1);
            if (end < 0 || text.slice(i + 1, end).includes('{'))
                throw new InputError('Commento PGN non chiuso o annidato.');
            out.push({ kind: 'comment', value: text.slice(i + 1, end) });
            i = end + 1;
            continue;
        }
        if (c === ';') {
            let end = text.indexOf('\n', i);
            if (end < 0)
                end = text.length;
            out.push({ kind: 'comment', value: text.slice(i + 1, end) });
            i = end;
            continue;
        }
        if (c === '[' || c === ']' || c === '}' || c === '%')
            throw new InputError('Formato PGN non supportato: una partita per volta, senza righe di escape.');
        if (c === '$') {
            const m = text.slice(i).match(/^\$(\d{1,3})\b/);
            if (!m || +m[1] > 255)
                throw new InputError('Annotazione NAG non valida.');
            out.push({ kind: 'nag', value: m[1] });
            i += m[0].length;
            continue;
        }
        const m = text.slice(i).match(/^[^\s(){};\[\]$]+/);
        if (!m)
            throw new InputError('Token PGN non valido.');
        let word = m[0].replace(/^\d+\.(?:\.\.)?/, '');
        i += m[0].length;
        if (!word || /^\.+$/.test(word))
            continue;
        out.push({ kind: 'word', value: word });
    }
    return out;
}
export function importPgn(input: string): GameSession {
    if (!input.trim())
        throw new InputError('Il PGN è vuoto.');
    if (new TextEncoder().encode(input).length > MAX_BYTES)
        throw new InputError('PGN troppo grande: massimo 1 MB.');
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(input))
        throw new InputError('Caratteri di controllo non consentiti.');
    let rest = input.replace(/^\uFEFF/, '').trim();
    const headers: Record<string, string> = Object.create(null);
    while (rest.startsWith('[')) {
        const m = rest.match(/^\[([A-Za-z][A-Za-z0-9_]*)\s+"((?:[^"\\]|\\["\\])*)"\s*\]/);
        if (!m)
            throw new InputError('Intestazione PGN non valida.');
        if (Object.hasOwn(headers, m[1]))
            throw new InputError('Intestazione PGN duplicata.');
        headers[m[1]] = m[2].replace(/\\(["\\])/g, '$1');
        rest = rest.slice(m[0].length).trimStart();
    }
    if (headers.Variant && !['standard', 'chess', 'normal'].includes(headers.Variant.toLowerCase()))
        throw new InputError('Sono supportati soltanto gli scacchi standard.');
    if (headers.SetUp && !['0', '1'].includes(headers.SetUp))
        throw new InputError('Tag SetUp non valido.');
    if (headers.SetUp === '1' && !headers.FEN)
        throw new InputError('SetUp richiede una FEN.');
    if (headers.FEN && headers.SetUp === '0')
        throw new InputError('FEN e SetUp sono incoerenti.');
    if (headers.Result && !results.has(headers.Result))
        throw new InputError('Risultato PGN non valido.');
    const session = new GameSession(headers.FEN ?? DEFAULT_POSITION, !headers.FEN, headers);
    const stack: {
        resume: string;
        pending: string;
        start: boolean;
    }[] = [];
    let pending = '', lineStart = true, mainEnd = 'root', ended = false, bodyResult: Result | undefined;
    for (const token of tokens(rest)) {
        if (token.kind === 'open') {
            if (ended)
                throw new InputError('Una variante non può seguire il risultato finale.');
            const current = session.node();
            if (!current.parent)
                throw new InputError('Variante senza mossa precedente.');
            if (stack.length >= MAX_NESTING)
                throw new InputError('Troppe varianti annidate.');
            stack.push({ resume: current.id, pending, start: lineStart });
            session.navigate(current.parent);
            pending = '';
            lineStart = true;
            continue;
        }
        if (token.kind === 'close') {
            const frame = stack.pop();
            if (!frame || lineStart)
                throw new InputError('Parentesi o variante PGN non valida.');
            session.navigate(frame.resume);
            pending = frame.pending;
            lineStart = frame.start;
            continue;
        }
        if (token.kind === 'comment') {
            if (lineStart && stack.length) {
                pending += (pending ? '\n' : '') + token.value;
                continue;
            }
            const node = session.node(), comment = node.comment + (node.comment ? '\n' : '') + token.value;
            session.annotate(node.id, { comment, shapes: commentShapes(comment) }, false);
            continue;
        }
        if (token.kind === 'nag') {
            const node = session.node();
            if (!node.parent || lineStart)
                throw new InputError('NAG senza una mossa.');
            session.annotate(node.id, { nags: [...node.nags, +token.value] }, false);
            continue;
        }
        if (results.has(token.value)) {
            if (stack.length)
                throw new InputError('Risultati locali nelle varianti non supportati.');
            if (ended)
                throw new InputError('Più risultati nel PGN.');
            ended = true;
            bodyResult = token.value as Result;
            continue;
        }
        if (ended)
            throw new InputError('Mosse successive al risultato finale.');
        const glyph = token.value.match(/(!!|\?\?|!\?|\?!|!|\?)$/)?.[1];
        const san = token.value.replace(/(!!|\?\?|!\?|\?!|!|\?)$/, '').replace(/^0-0-0([+#]?)$/, 'O-O-O$1').replace(/^0-0([+#]?)$/, 'O-O$1');
        let node: GameNode;
        try {
            node = session.play(san, false);
        }
        catch {
            throw new InputError(`Mossa PGN non valida alla semimossa ${session.node().ply + 1}.`);
        }
        const nags = glyph ? [({ '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 } as Record<string, number>)[glyph]] : [];
        if (pending || nags.length)
            session.annotate(node.id, { before: pending, nags }, false);
        pending = '';
        lineStart = false;
        if (!stack.length)
            mainEnd = node.id;
    }
    if (stack.length)
        throw new InputError('Variante PGN non chiusa.');
    if (headers.Result && bodyResult && headers.Result !== bodyResult)
        throw new InputError('Risultato nelle intestazioni diverso dal risultato finale.');
    session.setLive(mainEnd);
    const result = bodyResult ?? headers.Result ?? '*';
    if (session.status().terminal && result !== '*' && session.status().result !== result)
        throw new InputError('Risultato PGN incoerente con la posizione terminale.');
    session.declareResult(result as Result);
    return session;
}
const escapeTag = (value: string) => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ');
const comment = (value: string) => !value ? '' : /[{}]/.test(value) ? '\n' + value.split('\n').map(line => ';' + line + '\n').join('') : '{' + value + '}';
function nodeComment(node: GameNode): string {
    if (JSON.stringify(commentShapes(node.comment)) === JSON.stringify(node.shapes))
        return node.comment;
    const text = node.comment.replace(/\[%c(?:al|sl)\s+[^\]]+\]/g, '').trim();
    const codes: Record<string, string> = { green: 'G', red: 'R', blue: 'B', yellow: 'Y' };
    const arrows = node.shapes.filter(s => s.dest).map(s => (codes[s.brush] ?? 'G') + s.orig + s.dest);
    const circles = node.shapes.filter(s => !s.dest).map(s => (codes[s.brush] ?? 'G') + s.orig);
    return [text, arrows.length ? '[%cal ' + arrows.join(',') + ']' : '', circles.length ? '[%csl ' + circles.join(',') + ']' : ''].filter(Boolean).join(' ');
}
export function exportPgn(session: GameSession, mode: 'study' | 'current' = 'study'): string {
    const current = session.getSnapshot(), data = session.serialize(), nodes = new Map(data.nodes.map(n => [n.id, n]));
    const active = session.path(current.live), priority = new Map(active.map(n => [n.parent, n.id]));
    let endpoint = current.live;
    if (mode === 'study')
        while (nodes.get(endpoint)!.children.length)
            endpoint = nodes.get(endpoint)!.children[0];
    const result = session.status(endpoint).result;
    const headers: Record<string, string> = { ...data.headers, Result: result };
    if (current.rootFen !== DEFAULT_POSITION || !current.historyComplete) {
        headers.FEN = current.rootFen;
        headers.SetUp = '1';
    }
    else {
        delete headers.FEN;
        delete headers.SetUp;
    }
    const out = Object.entries(headers).map(([k, v]) => '[' + k + ' "' + escapeTag(v) + '"]').join('\n');
    const moveToken = (node: GameNode) => {
        const parent = nodes.get(node.parent!)!, fields = parent.fen.split(' ');
        return [comment(node.before), fields[5] + (fields[1] === 'w' ? '.' : '...'), node.san, ...node.nags.map(n => '$' + n), comment(nodeComment(node))].filter(Boolean).join(' ');
    };
    // A variation's first move must not recursively re-emit its siblings.
    const render = (parentId: string, first: string | undefined, includeSiblings: boolean, depth: number): string => {
        if (depth > MAX_NESTING)
            throw new InputError('Esportazione: troppe varianti annidate.');
        const words: string[] = [];
        let parent = nodes.get(parentId)!, selected = first ?? priority.get(parent.id) ?? parent.children[0];
        let initial = true;
        while (selected) {
            const node = nodes.get(selected)!;
            words.push(moveToken(node));
            if (mode === 'study' && (!initial || includeSiblings))
                for (const alt of parent.children)
                    if (alt !== selected)
                        words.push('(' + render(parent.id, alt, false, depth + 1) + ')');
            parent = node;
            initial = false;
            if (mode === 'current' && parent.id === current.live)
                break;
            selected = priority.get(parent.id) ?? parent.children[0];
        }
        return words.join(' ');
    };
    return (out ? out + '\n\n' : '') + [comment(nodeComment(nodes.get('root')!)), mode === 'current' && current.live === 'root' ? '' : render('root', undefined, true, 0), result].filter(Boolean).join(' ') + '\n';
}
