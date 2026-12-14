import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Square } from 'chess.js';
import { GameSession, type Claim, type Study, type Shape } from '../domain/game.ts';
import { Board } from '../features/board/Board.tsx';
import { Modal } from '../features/game/Modal.tsx';
import { taskWorker } from '../features/game/worker.ts';
import '@lichess-org/chessground/assets/chessground.base.css';
import './style.css';
import {metrics,installMetrics,publishMetrics} from './metrics.ts';
import {AnalysisService,type Mode} from '../engine/service.ts';
import {CoachPanel} from '../features/coach/CoachPanel.tsx';
import {LearningPanel} from '../features/learning/LearningPanel.tsx';
import type {Exercise} from '../features/learning/model.ts';
import {ReviewPanel} from '../features/review/ReviewPanel.tsx';
import {captureGame,type ReviewGame} from '../features/review/model.ts';
import {AnalysisPanel,EvaluationBar} from '../features/analysis/AnalysisPanel.tsx';
function Icon({ name }: {
    name: string;
}) {
    const paths: Record<string, string> = { back: 'm14 5-7 7 7 7', next: 'm10 5 7 7-7 7', first: 'M6 5v14m12-14-7 7 7 7', last: 'M18 5v14M6 5l7 7-7 7', flip: 'M4 8h16l-4-4M20 16H4l4 4', undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12', download: 'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4', upload: 'M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4', new: 'M12 5v14M5 12h14', lock: 'M6 10h12v11H6zM8 10V6a4 4 0 0 1 8 0v4' };
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] ?? paths.new}/></svg>;
}
export function App({engineEnabled=true}:{engineEnabled?:boolean}={}) {
    const [analysisService]=useState(()=>new AnalysisService(2,64,engineEnabled));
    const analysis=useSyncExternalStore(analysisService.subscribe,analysisService.getSnapshot);
    const [coachMark,setCoachMark]=useState<{session:string;revision:number;mode:Mode;shapes:Shape[]}|null>(null);
    const [learning,setLearning]=useState<{proposal:Exercise|null}|null>(null);
    const [review,setReview]=useState<ReviewGame|null>(null);
    const [preview,setPreview]=useState<{game:GameSession;mode:Mode}|null>(null);
    useLayoutEffect(installMetrics, []);
    useLayoutEffect(() => { const frame=requestAnimationFrame(() => { metrics.load_frame_ms = performance.now(); publishMetrics(); }); return()=>cancelAnimationFrame(frame); }, []);
    const [session, setSession] = useState(() => new GameSession());
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    useEffect(()=>review||learning?undefined:analysisService.attach(session),[analysisService,session,review,learning]);
    useEffect(()=>()=>analysisService.dispose(),[analysisService]);
    const [orientation, setOrientation] = useState<'white' | 'black'>('white'), [modal, setModal] = useState<'import' | 'export' | 'promotion' | 'claim' | null>(null);
    const [kind, setKind] = useState<'pgn' | 'fen'>('pgn'), [text, setText] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false), [promotion, setPromotion] = useState<{
        from: string;
        to: string;
        color: string;
    } | null>(null);
    const [moveText, setMoveText] = useState(''), [claimOptions, setClaimOptions] = useState<Claim[]>([]), [shapesOpen, setShapesOpen] = useState(false);
    const [arrowFrom, setArrowFrom] = useState('e2'), [arrowTo, setArrowTo] = useState('e4'), [brush, setBrush] = useState('green');
    const [exportMode, setExportMode] = useState<'study' | 'current'>('study'), [downloadUrl, setDownloadUrl] = useState('');
    const [backup, setBackup] = useState<GameSession | null>(null);
    const worker = useRef<Worker | null>(null), list = useRef<HTMLDivElement>(null), pending = useRef<{
        kind: 'move' | 'navigation';
        start: number;
    } | null>(null);
    const node = session.node(), status = session.status(), history = snapshot.view !== snapshot.live;
    const line = session.line(), selectedIndex = line.findIndex(n => n.id === snapshot.view);
    const windowStart = Math.max(0, selectedIndex - 30), visible = line.slice(windowStart, windowStart + 80);
    const rows = new Map<number, {
        white?: typeof node;
        black?: typeof node;
    }>();
    for (const n of visible) {
        const number = +session.node(n.parent!).fen.split(' ')[5], row = rows.get(number) ?? {};
        row[n.move!.color === 'w' ? 'white' : 'black'] = n;
        rows.set(number, row);
    }
    useEffect(() => () => worker.current?.terminate(), []);
    useEffect(() => {
        if (!text || modal !== 'export') {
            setDownloadUrl('');
            return;
        }
        const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn;charset=utf-8' }));
        setDownloadUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [text, modal]);
    useLayoutEffect(() => {
        const timing = pending.current;
        pending.current = null;
        let frame:number|undefined;
        if (timing)
            frame=requestAnimationFrame(() => { const values = metrics[timing.kind === 'move' ? 'move_frame_ms' : 'navigation_frame_ms']; if (values.length < 5000)
                values.push(performance.now() - timing.start); publishMetrics(); });
        const selected = list.current?.querySelector<HTMLElement>('[aria-current="step"]');
        if (selected && list.current) {
            const top = selected.offsetTop;
            if (top < list.current.scrollTop)
                list.current.scrollTop = top;
            else if (top + selected.offsetHeight > list.current.scrollTop + list.current.clientHeight)
                list.current.scrollTop = top - list.current.clientHeight + selected.offsetHeight;
        }
        return()=>{if(frame!==undefined)cancelAnimationFrame(frame);};
    }, [snapshot.revision]);
    function close() { worker.current?.terminate(); worker.current = null; setBusy(false); setModal(null); setPromotion(null); setError(''); }
    const act = useCallback((fn: () => void, category: 'move' | 'navigation' = 'navigation') => {
        pending.current = { kind: category, start: performance.now() };
        setError('');
        setNotice('');
        try {
            fn();
        }
        catch (e) {
            pending.current = null;
            setError(e instanceof Error ? e.message : 'Operazione non riuscita.');
        }
    }, []);
    const reviewMemory = useRef(new WeakMap<GameSession,Set<string>>());
    const trainingMove = useRef<{sessionId:string;nodeId:string;revision:number}|null>(null);
    const playByUser = useCallback((notation:Parameters<GameSession['play']>[0])=>{
        const node=session.play(notation);
        if(analysisService.getSnapshot().mode==='training'&&!preview){
            trainingMove.current={sessionId:session.sessionId,nodeId:node.id,revision:session.getSnapshot().revision};
            const known=reviewMemory.current.get(session)??new Set<string>();
            known.add(node.id);
            reviewMemory.current.set(session,known);
        }
    },[session,analysisService,preview]);
    const move = useCallback((from: string, to: string, piece?: string) => {
        if(analysisService.inputDisabled)return;
        const candidates = session.legalMoves().filter(m => m.from === from && m.to === to);
        if (candidates.some(m => m.promotion) && !piece) {
            setPromotion({ from, to, color: session.turn() });
            setModal('promotion');
            return;
        }
        act(() => playByUser({ from, to, promotion: piece }), 'move');
        if (piece) {
            setModal(null);
            setPromotion(null);
        }
    }, [session,act,analysisService,playByUser]);
    const shapes = useCallback((value: Shape[]) => { session.annotate(snapshot.view, { shapes: value }); },[session,snapshot.view]);
    function replace(next: GameSession) { setBackup(session); setSession(next); setMoveText(''); setNotice('Studio caricato. La sessione precedente è ripristinabile.'); close(); }
    function load() {
        if (!text.trim()) {
            setError('Inserisci un PGN o una FEN.');
            return;
        }
        if (new TextEncoder().encode(text).length > 1000000) {
            setError('Massimo 1 MB per importazione.');
            return;
        }
        setBusy(true);
        setError('');
        try {
            const current = taskWorker();
            worker.current = current;
            current.onmessage = (event: MessageEvent<{
                ok: boolean;
                study?: Study;
                error?: string;
            }>) => {
                if (worker.current !== current)
                    return;
                current.terminate();
                worker.current = null;
                setBusy(false);
                if (event.data.ok && event.data.study) {
                    try {
                        replace(GameSession.fromStudy(event.data.study));
                    }
                    catch {
                        setError('Studio importato non valido.');
                    }
                }
                else
                    setError(event.data.error ?? 'Importazione non riuscita.');
            };
            current.onerror = () => { current.terminate(); worker.current = null; setBusy(false); setError('Il processo di importazione non è disponibile.'); };
            current.postMessage({ kind, text });
        }
        catch {
            setBusy(false);
            setError('Web Worker non disponibile per questa importazione.');
        }
    }
    function save(mode: 'study' | 'current') {
        setModal('export');
        setExportMode(mode);
        setText('');
        setBusy(true);
        setError('');
        worker.current?.terminate();
        try {
            const current = taskWorker();
            worker.current = current;
            current.onmessage = (event: MessageEvent<{
                ok: boolean;
                text?: string;
                error?: string;
            }>) => { if (worker.current !== current)
                return; current.terminate(); worker.current = null; setBusy(false); if (event.data.ok)
                setText(event.data.text ?? '');
            else
                setError(event.data.error ?? 'Esportazione non riuscita.'); };
            current.onerror = () => { current.terminate(); worker.current = null; setBusy(false); setError('Esportazione non disponibile.'); };
            current.postMessage({ kind: 'export', study: session.serialize(), mode });
        }
        catch {
            setBusy(false);
            setError('Web Worker non disponibile.');
        }
    }
    const coachVisible=engineEnabled&&analysisService.assistanceVisible;
    const autoShapes=coachVisible&&coachMark?.session===session.sessionId&&coachMark.revision===snapshot.revision&&coachMark.mode===analysis.mode
        ? [...analysisService.autoShapes,...coachMark.shapes] : analysisService.autoShapes;
    function explore(moves:readonly string[]){
        try {
            const next=analysisService.explore(moves);
            if(next){
                setPreview(original=>original??{game:session,mode:analysis.mode});
                analysisService.setMode('analysis');setSession(next);
                setNotice('Esplorazione temporanea: la partita originale è preservata.');
            }
        } catch {setError('Variante non più disponibile.');}
    }
    if(learning||review)return <>{review&&<div hidden={!!learning}><ReviewPanel game={review} service={analysisService} onClose={()=>setReview(null)}
        memory={{game:session.sessionId,plies:session.path(snapshot.live).flatMap((node,index)=>
            reviewMemory.current.get(session)?.has(node.id)?[index]:[])}}
        suspended={!!learning} onExercise={proposal=>setLearning({proposal})}/></div>}
        {learning&&<LearningPanel source={session} service={analysisService} proposal={learning.proposal} onClose={()=>setLearning(null)}/>}</>;
    const nav = (label: string, icon: string, fn: () => void, disabled = false) => <button className="nav-button" aria-label={label} title={label} onClick={() => act(fn)} disabled={disabled}><Icon name={icon}/></button>;
    return <><header className="topbar"><a className="brand" href="#" aria-label="Scacchi, studio locale"><span className="brand-mark"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 5h10v10H5zm12 12h10v10H17z" fill="currentColor"/><path d="M17 5h10v10H17zM5 17h10v10H5z" fill="none" stroke="currentColor" strokeWidth="2"/></svg></span><span>scacchi<span className="brand-sub">AI CHESS COACH</span></span></a><nav aria-label="Sezioni"><span className="tab active">Studio</span><button className="tab" onClick={()=>analysisService.setMode('analysis')}>Analisi <small>M2</small></button><button className="tab" onClick={()=>setLearning({proposal:null})}>Lezioni</button></nav>{engineEnabled&&!preview&&<button className="quiet-button" onClick={()=>setReview(captureGame(session))}>Game Review</button>}<span className="local-badge"><i /> Sessione locale</span></header>
  <main className="workspace"><section className="board-column" aria-label="Area di gioco"><div className="section-heading"><div><span className="eyebrow">IL TUO SPAZIO DI STUDIO</span><h1>Ogni mossa, una possibilità.</h1></div><button className="quiet-button" onClick={() => { setBackup(session); setSession(new GameSession()); setNotice('Nuova partita. Puoi ripristinare lo studio precedente.'); }}><Icon name="new"/> Nuova partita</button></div>
    <div className="player-strip"><img src={`/pieces/classic/${orientation === 'white' ? 'b' : 'w'}K.svg`} alt=""/><span><strong>{orientation === 'white' ? (session.headers.Black ?? 'Nero') : (session.headers.White ?? 'Bianco')}</strong><small>{orientation === 'white' ? 'Pezzi neri' : 'Pezzi bianchi'}</small></span><span className="player-side">Lato opposto</span></div>
    <div className="board-layout"><EvaluationBar score={analysisService.assistanceVisible?analysis.score:null} orientation={orientation}/>
      <Board session={session} snapshot={snapshot} orientation={orientation} disabled={busy || modal === 'promotion' || analysisService.inputDisabled} onMove={move} onShapes={shapes} autoShapes={autoShapes}/></div>
    <div className="player-strip lower"><img src={`/pieces/classic/${orientation === 'white' ? 'w' : 'b'}K.svg`} alt=""/><span><strong>{orientation === 'white' ? (session.headers.White ?? 'Bianco') : (session.headers.Black ?? 'Nero')}</strong><small>{orientation === 'white' ? 'Pezzi bianchi' : 'Pezzi neri'}</small></span><span className={'turn-dot ' + (session.turn() === 'w' ? 'white-turn' : 'black-turn')}/><span className="turn-label">{session.turn() === 'w' ? 'Muove il Bianco' : 'Muove il Nero'}</span></div>
    <div className="board-toolbar"><div>{nav('Vai all’inizio', 'first', () => session.first(), node.id === 'root')}{nav('Mossa precedente', 'back', () => session.previous(), !node.parent)}{nav('Mossa successiva', 'next', () => session.next(), !node.children.length)}{nav('Vai alla partita corrente', 'last', () => session.last(), !history)}</div><div>{nav('Annulla ultima mossa della partita', 'undo', () => analysisService.undo(), snapshot.live === 'root')}{nav('Inverti scacchiera', 'flip', () => setOrientation(o => o === 'white' ? 'black' : 'white'))}</div></div>
    <div className="board-help"><span>Trascina, clicca o usa la tastiera.</span><button onClick={() => setShapesOpen(v => !v)} aria-expanded={shapesOpen}>Annotazioni manuali</button></div>
    {shapesOpen && <div className="annotation-editor"><label>Da<input aria-label="Origine annotazione" value={arrowFrom} maxLength={2} onChange={e => setArrowFrom(e.target.value)}/></label><label>A (vuoto = cerchio)<input aria-label="Destinazione annotazione" value={arrowTo} maxLength={2} onChange={e => setArrowTo(e.target.value)}/></label><label>Colore<select value={brush} onChange={e => setBrush(e.target.value)}><option value="green">Verde</option><option value="red">Rosso</option><option value="blue">Blu</option><option value="yellow">Giallo</option></select></label><button onClick={() => { if (!/^[a-h][1-8]$/.test(arrowFrom) || arrowTo && !/^[a-h][1-8]$/.test(arrowTo)) {
        setError('Indica caselle valide per l’annotazione.');
        return;
    } shapes([...node.shapes, { orig: arrowFrom, dest: arrowTo || undefined, brush }]); }}>Aggiungi</button><button onClick={() => shapes([])}>Cancella annotazioni</button><small>Puoi anche disegnare sulla scacchiera con il tasto destro.</small></div>}
    <details className="position-details"><summary>Posizione FEN</summary><textarea aria-label="FEN della posizione visualizzata" readOnly value={node.fen}/><p>{snapshot.historyComplete ? 'Storico completo dalla posizione iniziale.' : 'Storico precedente alla FEN non disponibile. Le ripetizioni precedenti non vengono ipotizzate.'}</p></details>
  </section><aside className="sidebar"><section className="card game-card"><header className="card-header"><div><span className="eyebrow">PARTITA DI STUDIO</span><h2>{session.headers.Event ?? 'Esplora la posizione'}</h2></div><span className="mode-badge">M2</span></header>
    <div className="game-state" aria-live="polite"><span className={status.check ? 'status-icon check' : 'status-icon'}/><div><strong>{status.reason}</strong><small>{history ? 'Posizione storica · la partita corrente non è stata modificata' : status.terminal ? `Risultato ${status.result}` : analysis.mode==='computer'?(analysis.computerThinking?'Il computer sta calcolando…':`Giochi con il ${analysis.human==='w'?'Bianco':'Nero'}`):'Le mosse di entrambi i colori sono controllate da te.'}</small></div></div>
    <div className="notation-header"><span>NOTAZIONE</span><span>SAN <i /> {line.length} semimosse</span></div>
    <div className="moves-list" ref={list} role="log" aria-label="Elenco delle mosse" onKeyDown={event => { const action: Record<string, () => void> = { ArrowLeft: () => session.previous(), ArrowRight: () => session.next(), Home: () => session.first(), End: () => session.last() }; if (action[event.key]) {
        event.preventDefault();
        act(action[event.key]);
    } }}>
      {!line.length ? <div className="empty-moves"><span className="empty-line"/><strong>Il primo passo è tuo.</strong><p>Muovi un pezzo per iniziare lo studio.</p></div> : <>
      {windowStart > 0 && <button className="window-control" onClick={() => act(() => session.navigate(line[Math.max(0, windowStart - 40)].id))}>Mostra mosse precedenti</button>}
      {[...rows].map(([number, row]) => <div className="move-row" key={number}><span className="move-number">{number}.</span>{(['white', 'black'] as const).map(color => { const n = row[color]; return n ? <button key={color} data-node-id={n.id} aria-current={snapshot.view === n.id ? 'step' : undefined} aria-label={`Vai a ${number}${color === 'white' ? '.' : '...'} ${n.san}`} onClick={() => act(() => session.navigate(n.id))}>{n.san}{n.nags.length > 0 && <small> ${n.nags.join(' $')}</small>}{session.node(n.parent!).children.length > 1 && <span className="branch-mark" aria-label="Varianti disponibili">⑂</span>}</button> : <span key={color}/>; })}</div>)}
      {windowStart + visible.length < line.length && <button className="window-control" onClick={() => act(() => session.navigate(line[windowStart + visible.length].id))}>Mostra mosse successive</button>}</>}
    </div><div className="result-line"><span>Risultato della partita corrente</span><strong>{session.status(snapshot.live).result}</strong></div>
    {node.children.length > 0 && <div className="continuations"><span>Continua da qui</span><div>{node.children.map(id => <button key={id} onClick={() => act(() => session.navigate(id))}>{session.node(id).san}</button>)}</div></div>}
    <form className="move-entry" onSubmit={e => { e.preventDefault(); if(analysisService.inputDisabled)return; act(() => playByUser(moveText), 'move'); setMoveText(''); }}><label htmlFor="move-input">Mossa da tastiera</label><div><input id="move-input" placeholder="es. Nf3 oppure g1f3" value={moveText} onChange={e => setMoveText(e.target.value)} disabled={status.terminal || !!promotion || analysisService.inputDisabled}/><button type="submit" disabled={!moveText || status.terminal || analysisService.inputDisabled}>Muovi</button></div></form>
    <div className="game-actions"><button onClick={() => { setText(''); setKind('pgn'); setError(''); setModal('import'); }}><Icon name="upload"/>Importa PGN / FEN</button><button onClick={() => save('study')}><Icon name="download"/>Esporta PGN</button></div>
    <div className="secondary-actions"><button onClick={() => { setBackup(session); setSession(new GameSession(snapshot.rootFen, snapshot.historyComplete, { ...session.headers })); setNotice('Studio ricominciato dalla sua posizione iniziale.'); }}>Ricomincia studio</button><button disabled={history || status.terminal} onClick={() => { setClaimOptions(session.claimOptions()); setModal('claim'); setError(''); }}>Verifica patta</button></div>
  </section>
  <AnalysisPanel service={analysisService} view={analysis} preview={!!preview} onExplore={explore} onReturn={()=>{if(preview){setSession(preview.game);analysisService.setMode(preview.mode);setPreview(null);}}}/>
  {coachVisible&&<CoachPanel view={analysis} service={analysisService} sessionId={session.sessionId} revision={snapshot.revision}
    nodeId={snapshot.view} played={node.parent?node.uci:null} rememberEligible={analysis.mode==='training'&&!history&&!preview&&trainingMove.current?.sessionId===session.sessionId&&
      trainingMove.current.nodeId===node.id&&trainingMove.current.revision===snapshot.revision}
    onExplore={explore} onHighlight={squares=>setCoachMark({session:session.sessionId,revision:snapshot.revision,mode:analysis.mode,
        shapes:squares.map(orig=>({orig,brush:'engineReply'}))})}/>}

  <section className="card coach-card" aria-label="Istruttore AI non disponibile"><div className="coach-heading"><span className="coach-monogram">AI</span><div><h2>Il tuo prossimo maestro.</h2><span>ISTRUTTORE LOCALE · M3</span></div><Icon name="lock"/></div><p>Qui troverai spiegazioni fondate sull’analisi della posizione e adattate al tuo livello.</p><div className="unavailable-label">Non ancora disponibile</div></section>
  <section className="session-note"><span className="note-dot"/><p><strong>Uno studio, tante strade.</strong> Muovi da una posizione precedente per creare una variante. Il ramo originale resta disponibile.</p></section>
  </aside></main>
  <div className="feedback-area" aria-live="polite">{error && !modal && <div className="error-message" role="alert">{error}</div>}{notice && <div className="notice-message">{notice}{backup && <button onClick={() => { setSession(backup); setBackup(null); setNotice('Studio precedente ripristinato.'); }}>Ripristina</button>}</div>}</div>
  <footer className="app-footer"><span>Regole verificate, spazio alla curiosità.</span><span>Stockfish locale · istruttore Gemma previsto in M3</span></footer>
  {modal === 'promotion' && promotion && <Modal title="Scegli la promozione" onClose={close}><p>Seleziona il pezzo prima di confermare la mossa.</p><div className="promotion-options">{(['q', 'r', 'b', 'n'] as const).map(role => <button key={role} aria-label={{ q: 'Promuovi a donna', r: 'Promuovi a torre', b: 'Promuovi ad alfiere', n: 'Promuovi a cavallo' }[role]} onClick={() => move(promotion.from, promotion.to, role)}><img src={`/pieces/classic/${promotion.color}${role.toUpperCase()}.svg`} alt=""/><span>{{ q: 'Donna', r: 'Torre', b: 'Alfiere', n: 'Cavallo' }[role]}</span></button>)}</div></Modal>}
  {modal === 'import' && <Modal title="Importa uno studio" onClose={close}><div className="segmented"><button aria-pressed={kind === 'pgn'} onClick={() => { setKind('pgn'); setText(''); }}>Partita PGN</button><button aria-pressed={kind === 'fen'} onClick={() => { setKind('fen'); setText(''); }}>Posizione FEN</button></div><p>{kind === 'pgn' ? 'Una partita, comprese intestazioni, commenti, NAG e varianti.' : 'Una posizione con tutti i sei campi FEN. Lo storico precedente resta sconosciuto.'}</p><label htmlFor="import-text">{kind === 'pgn' ? 'Testo PGN' : 'Testo FEN'}</label><textarea id="import-text" value={text} onChange={e => setText(e.target.value)} spellCheck={false} disabled={busy}/><label className="file-picker">Oppure scegli un file<input type="file" accept={kind === 'pgn' ? '.pgn,text/plain' : '.fen,text/plain'} onChange={async (e) => { const file = e.target.files?.[0]; if (file) {
        if (file.size > 1000000)
            setError('Il file supera 1 MB.');
        else
            setText(await file.text());
    } }}/></label>{error && <p role="alert" className="error-message">{error}</p>}<button className="primary-button" onClick={load} disabled={busy}>{busy ? 'Verifica in corso…' : 'Importa e verifica'}</button></Modal>}
  {modal === 'export' && <Modal title="Esporta lo studio" onClose={close}><div className="segmented"><button aria-pressed={exportMode === 'study'} onClick={() => save('study')}>Studio con varianti</button><button aria-pressed={exportMode === 'current'} onClick={() => save('current')}>Partita corrente</button></div><p>{exportMode === 'study' ? 'Tutti i rami, i commenti, i NAG e le annotazioni. Lo studio può includere continuazioni oltre una mossa annullata.' : 'Solo il percorso fino all’ultima mossa effettiva della partita corrente, con i suoi commenti.'}</p><textarea aria-label="PGN esportato" readOnly value={busy ? 'Preparazione…' : text}/>{error && <p role="alert" className="error-message">{error}</p>}{downloadUrl && <a className="primary-button" download={exportMode === 'study' ? 'studio.pgn' : 'partita.pgn'} href={downloadUrl}>Scarica PGN</a>}</Modal>}
  {modal === 'claim' && <Modal title="Verifica della patta" onClose={close}>{!claimOptions.length ? <p>Nessuna patta reclamabile verificata in questa posizione. Le patte automatiche vengono riconosciute senza richiesta.</p> : <><p>Le 50 mosse e la terza ripetizione richiedono un reclamo. Scegli una richiesta verificata:</p><div className="claim-options">{claimOptions.map((claim, i) => <button key={i} onClick={() => { act(() => session.claimDraw(claim), 'move'); close(); }}>{claim.reason === 'threefold' ? 'Terza ripetizione' : '50 mosse'}{claim.intended ? ` · dichiarando ${claim.intended}` : ' · posizione attuale'}</button>)}</div></>}</Modal>}
  </>;
}
