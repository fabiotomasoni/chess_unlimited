import {useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {GameSession} from '../../domain/game.ts';
import {Board} from '../board/Board.tsx';
import {EvaluationBar} from '../analysis/AnalysisPanel.tsx';
import {scoreText, whiteShare} from '../../engine/assessment.ts';
import {profile} from '../../engine/profile.ts';
import type {AnalysisService} from '../../engine/service.ts';
import type {EvidencePacket} from '../../engine/evidence.ts';
import {stream, type Block} from '../coach/CoachPanel.tsx';
import {ReviewEngine, coachReviewPayload, type Checkpoint, type ReviewState} from './engine.ts';
import {PRESETS, RULE_VERSION, positionScore, reviewId, statistics, type Preset, type ReviewGame, type ReviewHeader, type ReviewRow} from './model.ts';
import {fromReview,type Exercise} from '../learning/model.ts';
import './review.css';

function focusHeading(element: HTMLHeadingElement | null) {
    element?.focus();
}

type Saved = {id:string; preset:Preset; plies:number; reviewed:number; finished:boolean};
type Stored = Checkpoint & {id:string; header:ReviewHeader; revision:number; finished:boolean};
const API='/api/v1/reviews';

async function local<T>(url:string, init?:RequestInit):Promise<T>{
    const response=await fetch(url,init);
    if(!response.ok){
        const messages:Record<number,string>={409:'La copia salvata è cambiata o lo spazio locale è esaurito.',
            404:'La revisione salvata non è più disponibile.',422:'Il checkpoint non corrisponde alla partita.'};
        throw new Error(messages[response.status]??'Archivio revisioni locale non raggiungibile.');
    }
    return await response.json() as T;
}

function json(method:string,body:unknown):RequestInit{
    return {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
}

export function ReviewPanel({game,service,onClose,memory,onExercise,suspended=false}:{game:ReviewGame;service:AnalysisService;onClose:()=>void;
    memory:{game:string;plies:number[]};onExercise?:(exercise:Exercise)=>void;suspended?:boolean}){
    const [preset,setPreset]=useState<Preset>('standard');
    const [keep,setKeep]=useState(false);
    const [memoryEnabled,setMemoryEnabled]=useState(false);
    const [job,setJob]=useState<ReviewEngine|null>(null);
    const [starting,setStarting]=useState(false);
    const [error,setError]=useState('');
    const [saved,setSaved]=useState<Saved[]>([]);
    const [remove,setRemove]=useState<string|null>(null);
    const pending=useRef<AbortController|null>(null);
    const current=useRef<ReviewEngine|null>(null);

    async function catalog(signal?:AbortSignal){
        try{const records=await local<Saved[]>(API,{signal});if(!signal?.aborted)setSaved(records);}
        catch{if(!signal?.aborted)setSaved([]);}
    }

    useEffect(()=>{
        const controller=new AbortController();
        void catalog(controller.signal);
        return ()=>{controller.abort();pending.current?.abort();current.current?.pause();};
    },[]);

    async function start(storedId?:string,ignoreSaved=false,override?:ReviewHeader){
        if(starting||current.current?.busy)return;
        const controller=new AbortController();
        pending.current=controller;
        setStarting(true);
        setError('');
        try{
            const status=await service.client.initialize();
            if(status.state==='error'||status.state==='disposed')throw new Error('Stockfish non disponibile.');
            controller.signal.throwIfAborted();
            const engine=profile(status.threads===2?2:1,status.hash_mib===32?32:64);
            let stored:Stored|null=storedId?await local<Stored>(API+'/'+storedId,{signal:controller.signal}):null;
            const header=stored?.header??override??{game,preset,engine,version:RULE_VERSION};
            if(header.engine.id!==engine.id || header.engine.engine_digest!==engine.engine_digest ||
                header.engine.nnue_digest!==engine.nnue_digest || header.version!==RULE_VERSION){
                throw new Error('Il profilo salvato richiede un motore o una versione di revisione differente.');
            }
            if(keep&&!stored&&!ignoreSaved){
                stored=await local<Stored>(API,{...json('POST',header),signal:controller.signal});
            }
            const id=await reviewId(header);
            if(stored&&stored.id!==id)throw new Error('Identità della partita salvata incoerente.');
            let version=stored?.revision??0;
            const checkpoint=stored?async(row:ReviewRow|null,state:ReviewState)=>{
                const done=state.state==='complete';
                const response=await local<{revision:number}>(API+'/'+id,json('PUT',{revision:version,row,
                    deepDone:!!row&&state.deepDone.includes(row.index),final:done?state.final:null,finished:done}));
                version=response.revision;
                if(done)void catalog(controller.signal);
            }:undefined;
            const next=await ReviewEngine.restore(id,header,service.scheduler,stored??undefined,checkpoint,controller.signal);
            controller.signal.throwIfAborted();
            current.current=next;
            setMemoryEnabled(!storedId&&next.header.game===game);
            setJob(next);
            if(!stored?.finished)void next.run();
            else next.markRestoredComplete();
        }catch(error){
            if(!controller.signal.aborted)setError(error instanceof Error?error.message:'Avvio non riuscito.');
        }finally{if(!controller.signal.aborted)setStarting(false);}
    }

    return <main className="review-page">
        <header className="review-head"><div><h1 tabIndex={-1} ref={focusHeading}>Revisione partita</h1><p>{job?.header.game.moves.length??game.moves.length} semimosse nella linea principale</p></div>
            <button onClick={onClose}>Torna allo studio</button></header>
        <div className="review-controls">
            <label>Profilo <select value={preset} onChange={e=>setPreset(e.target.value as Preset)} disabled={starting||!!job}>
                {Object.entries(PRESETS).map(([value,p])=><option key={value} value={value}>{p.label}</option>)}
            </select></label>
            <label><input type="checkbox" checked={keep} onChange={e=>setKeep(e.target.checked)} disabled={starting||!!job}/> Salva i checkpoint su questo dispositivo</label>
            {!job&&<button onClick={()=>void start()} disabled={starting||!game.moves.length}>Avvia revisione</button>}
            {starting&&<span role="status">Preparo Stockfish e la partita…</span>}
        </div>
        {error&&<p role="alert" className="error-message">{error}</p>}
        {!job&&saved.length>0&&<section><h2>Revisioni salvate</h2><ul>{saved.map(entry=><li key={entry.id}>
            <button disabled={starting} onClick={()=>void start(entry.id)}>{PRESETS[entry.preset].label} · {entry.reviewed}/{entry.plies} {entry.finished?'completa':'da riprendere'}</button>
            {remove===entry.id?<button onClick={()=>{void local(API+'/'+entry.id,{method:'DELETE'}).then(()=>{setRemove(null);return catalog();}).catch(e=>setError(e.message));}}>Conferma cancellazione</button>:
                <button onClick={()=>setRemove(entry.id)}>Cancella revisione</button>}
        </li>)}</ul></section>}
        {job&&<ReviewRun key={job.id} job={job} onExercise={onExercise} suspended={suspended} memory={memoryEnabled?memory:null} onRestart={()=>{current.current=null;setJob(null);void start(undefined,true,job.header);}}/>}
    </main>;
}

function ReviewRun({job,onRestart,memory,onExercise,suspended}:{job:ReviewEngine;onRestart:()=>void;memory:{game:string;plies:number[]}|null;onExercise?:(exercise:Exercise)=>void;suspended?:boolean}){
    const [studySide,setStudySide]=useState<'w'|'b'|''>('');
    const [exerciseStatus,setExerciseStatus]=useState('');
    const state=useSyncExternalStore(job.subscribe,job.snapshot);
    const [selected,setSelected]=useState(0);
    const [variant,setVariant]=useState<string[]|null>(null);
    const [orientation,setOrientation]=useState<'white'|'black'>('white');
    const [highlight,setHighlight]=useState<string[]>([]);
    const board=useMemo(()=>{
        const {game}=job.header;
        const next=new GameSession(game.root,game.history);
        for(const move of game.moves.slice(0,variant?Math.max(0,selected-1):selected))next.play(move,false);
        if(variant)for(const move of variant)next.play(move,false);
        return next;
    },[job,selected,variant]);
    const row=state.rows[selected-1];
    const ply=job.plies[selected-1];
    const stats=useMemo(()=>statistics(job.plies,state.rows),[job,state.rows]);
    const critical=useMemo(()=>state.rows.filter(item=>!!item.critical),[state.rows]);
    const strong=state.rows.filter(item=>item.confirmed&&item.grade==='Migliore mossa').slice(0,3);
    const phaseWithErrors=stats.filter(item=>item.key.includes(':')&&item.graded>0&&
        ((item.counts['Errore']??0)+(item.counts['Grave errore']??0))>0)
        .sort((a,b)=>(b.counts['Errore']??0)+(b.counts['Grave errore']??0)-(a.counts['Errore']??0)-(a.counts['Grave errore']??0))[0];
    const camps=['w','b'] as const;
    function go(index:number){
        setSelected(index);setHighlight([]);setVariant(null);
    }
    function nextWhere(condition:(item:ReviewRow)=>boolean){
        const index=state.rows.find(item=>item.index+1>selected&&condition(item))?.index;
        if(index!==undefined)go(index+1);
    }
    const total=job.plies.length;
    const scores=Array.from({length:state.rows.length+(state.final||state.rows.length===total?1:0)},(_,idx)=>
        idx===total?(job.plies.at(-1)?.terminal??state.final?.alternatives[0]?.score??null):positionScore(idx,state.rows,job.plies));
    const segments:string[]=[];
    let points:string[]=[];
    for(const [index,score] of scores.entries()){
        if(!score||score.kind!=='terminal'&&score.bound!=='exact'){
            if(points.length)segments.push(points.join(' '));
            points=[];continue;
        }
        points.push(`${index*600/Math.max(total,1)},${105-whiteShare(score)!}`);
    }
    if(points.length)segments.push(points.join(' '));
    const selectedScore=!variant?scores[selected]??null:null;
    const first=Math.max(0,selected-30);
    return <>
        <div className="review-controls">
            <progress value={state.rows.length} max={total} aria-label="Semimosse esaminate"/>
            <span role="status">{PRESETS[job.header.preset].label} · {state.rows.length}/{total} · {state.state==='complete'?'Completata':
                state.state==='running'?(state.phase==='scan'?'Scansione':'Approfondimento'):state.state==='paused'?'In pausa':
                state.state==='cancelled'?'Annullata':state.state==='error'?'Interrotta':'Pronta'}</span>
            {state.state==='running'?<><button onClick={()=>job.pause()}>Pausa</button><button onClick={()=>job.cancel()}>Annulla</button></>:
                <>{state.state!=='complete'&&<button disabled={job.busy} onClick={()=>void job.run()}>Riprendi</button>}
                <button disabled={job.busy} onClick={onRestart}>Rianalizza in memoria</button></>}
        </div>
        {state.error&&<p role="alert" className="error-message">{state.error}</p>}
        <section className="review-graph" aria-label="Andamento della valutazione">
            <h2>Andamento</h2>
            <svg viewBox="0 0 600 110" role="img" aria-label="Valutazioni dalla prospettiva del Bianco">
                <line x1="0" x2="600" y1="55" y2="55"/>
                {segments.map((line,index)=><polyline points={line} key={index}/>)}
                {scores.map((score,index)=>score&&<circle key={index} cx={index*600/Math.max(total,1)} cy={105-whiteShare(score)!}
                    r={index===selected?6:3} onClick={()=>go(index)}><title>Posizione {index} · {scoreText(score)}</title></circle>)}
            </svg>
            <label>Posizione <input aria-label="Posizione nel grafico" type="range" min="0" max={total} value={selected}
                onChange={event=>go(Number(event.target.value))}/> {selected}/{total}</label>
        </section>
        <div className="review-columns">
            <section aria-label="Scacchiera della revisione">
                <div className="board-layout"><EvaluationBar score={selectedScore} orientation={orientation}/>
                    <Board session={board} snapshot={board.getSnapshot()} orientation={orientation} disabled onMove={()=>{}}
                        onShapes={()=>{}} autoShapes={highlight.map(orig=>({orig,brush:'engineBest'}))}/></div>
                <div className="review-controls">
                    <button disabled={!selected} onClick={()=>go(selected-1)}>Precedente</button>
                    <button disabled={selected===total} onClick={()=>go(selected+1)}>Successiva</button>
                    <button onClick={()=>setOrientation(orientation==='white'?'black':'white')}>Inverti scacchiera</button>
                    {variant&&<button onClick={()=>{setVariant(null);setHighlight([]);}}>Esci dalla variante</button>}
                </div>
                <p>{variant?'Variante dalla posizione precedente':selected===0?'Posizione iniziale':job.plies[selected-1]?.move.san} · {scoreText(selectedScore)}</p>
                <label>FEN visualizzata <input readOnly value={board.node().fen}/></label>
            </section>
            <section className="review-notes">
                <h2>Mosse e analisi</h2>
                <div className="review-controls">
                    <button onClick={()=>nextWhere(item=>item.confirmed&&(item.grade==='Errore'||item.grade==='Grave errore'))}>Errore successivo</button>
                    <button onClick={()=>nextWhere(item=>item.confirmed&&item.grade==='Grave errore')}>Grave errore successivo</button>
                    <button onClick={()=>nextWhere(item=>!!item.opportunity)}>Prossima occasione</button>
                    <button onClick={()=>nextWhere(item=>!!item.critical)}>Prossimo momento critico</button>
                </div>
                <ol className="review-moves" start={first+1}>{job.plies.slice(first,first+65).map(item=>{
                    const result=state.rows[item.index];
                    return <li key={item.index}><button aria-current={item.index+1===selected?'step':undefined} onClick={()=>go(item.index+1)}>
                        {item.move.san} · {result?.grade??'In attesa'}{result&&!result.confirmed?' (provvisoria)':''}</button></li>;
                })}</ol>
                {row&&ply&&<article key={selected}>
                    <h3>{ply.move.san} · {row.grade}</h3>
                    <p>{row.confirmed?'Evidenza consolidata':'Esito provvisorio'} · {ply.phase} · profondità {row.depth} · {row.stage==='scan'?'scansione':'approfondimento'}</p>
                    <p>{row.critical??row.sacrifice??(row.loss!==null?`Perdita nella ricerca comparabile: ${row.loss} cp.`:'Le ricerche disponibili non forniscono un confronto comparabile.')}</p>
                    {row.sacrifice&&row.critical&&<p>{row.sacrifice}</p>}
                    {(row.best.alternatives.length>0||row.played?.alternatives.length)&&<ul>{[
                        ...row.best.alternatives.map((line,index)=>({line,label:index?'Alternativa':'Migliore candidata'})),
                        ...(row.played?.alternatives??[]).map(line=>({line,label:'Mossa giocata'})),
                    ].map(({line,label})=><li key={label+line.root_move_uci}><button onClick={()=>{setVariant([...line.moves_uci]);setHighlight([]);}}>
                        {label} · {line.san.slice(0,10).join(' ')} · {scoreText(line.score)}</button></li>)}</ul>}
                    {row.motifs.length>0&&<ul>{row.motifs.map((motif,index)=><li key={index}>{motif.name} · {motif.san} · {motif.level}</li>)}</ul>}
                    {onExercise&&<div><label>Colore da studiare <select value={studySide} onChange={e=>{setStudySide(e.target.value as 'w'|'b'|'');setExerciseStatus('');}}>
                        <option value="">Scegli</option><option value="w">Bianco</option><option value="b">Nero</option>
                    </select></label><button disabled={!studySide} onClick={()=>{
                        const exercise=studySide&&fromReview(job.header.game,row,studySide);
                        if(exercise){job.pause();onExercise(exercise);}
                        else setExerciseStatus('Nessun esercizio verificato per questa semimossa e il colore selezionato.');
                    }}>Ricava esercizio</button>{exerciseStatus&&<p role="status">{exerciseStatus}</p>}</div>}
                    {!suspended&&<ReviewCoach job={job} row={row} after={state.rows[selected]?.best??(selected===total?state.final:null)}
                        observationGame={memory?.plies.includes(row.index)?memory.game:null}
                        onHighlight={setHighlight} onExplore={moves=>{
                            setHighlight([]);
                            setVariant([ply.move.lan,...moves]);
                        }}/>}
                </article>}
            </section>
        </div>
        <section className="review-summary">
            <h2>Riepilogo della partita</h2>
            <p>Risultato {job.header.game.result} · {critical.length} momenti da rivedere · {state.rows.filter(item=>!!item.opportunity).length} opportunità</p>
            <div className="review-stats">{camps.map(color=>{
                const group=stats.find(item=>item.key===color);
                return <section key={color}><h3>{color==='w'?'Bianco':'Nero'}</h3>
                    <p>Accuratezza {group?.accuracy??'—'}{group?.accuracy!=null?'/100':''} · {group?.graded??0}/{group?.reviewed??0} semimosse comparabili · {group?.provisional??0} provvisorie</p>
                    {group&&<ul>{Object.entries(group.counts).map(([name,n])=><li key={name}>{name} · {n}</li>)}</ul>}
                    {stats.filter(item=>item.key.startsWith(color+':')).map(item=><p key={item.key}>{item.key.split(':')[1]} · {item.accuracy??'—'} / 100 · {item.graded}/{item.reviewed} comparabili</p>)}
                </section>;
            })}</div>
            {strong.length>0&&<p>Migliori mosse consolidate da rivedere · {strong.map(item=>
                <button key={item.index} onClick={()=>go(item.index+1)}>{job.plies[item.index].move.san}</button>)}</p>}
            {phaseWithErrors&&<p>Più errori rilevati in {phaseWithErrors.key.split(':')[1].toLowerCase()} per il {phaseWithErrors.key.startsWith('w')?'Bianco':'Nero'}.</p>}
            {critical.length>0&&<ol>{critical.map(item=><li key={item.index}><button onClick={()=>go(item.index+1)}>
                {job.plies[item.index].move.san} · {item.critical}</button></li>)}</ol>}
            {critical.length>0&&<p>Rivedi le risposte avversarie nei momenti segnalati, poi confrontale con la prima linea alternativa.</p>}
        </section>
    </>;
}

function ReviewCoach({job,row,after,onHighlight,onExplore,observationGame}:{job:ReviewEngine;row:ReviewRow;after:EvidencePacket|null;observationGame:string|null;
    onHighlight:(squares:string[])=>void;onExplore:(moves:string[])=>void}){
    const [notes,setNotes]=useState<Block[]>([]);
    const [ai,setAi]=useState<Block[]>([]);
    const [status,setStatus]=useState('');
    const [infer,setInfer]=useState(false);
    const [remember,setRemember]=useState(false);
    useEffect(()=>{
        const controller=new AbortController(), {signal}=controller;
        setNotes([]);setAi([]);setStatus('');
        async function fetchEvidence(){
            const payload=await coachReviewPayload(job.header,job.coachSession,job.plies[row.index],row,after,job.nextCoachRevision());
            const optedIn=!!observationGame&&!!after&&remember;
            const response=await fetch('/api/v1/coach/jobs',{...json('POST',{...payload,infer,remember:optedIn,
                observation_game:optedIn?observationGame:null}),signal});
            await stream(response,signal,event=>{
                if(event.context.position_key!==payload.packet.context.position_key||
                    event.context.session_id!==payload.packet.context.session_id||event.context.revision!==payload.packet.context.revision)return;
                if(event.kind==='deterministic')setNotes(event.blocks??[]);
                if(event.kind==='block'&&event.block){const block=event.block;setAi(previous=>[...previous,block]);}
                if(event.kind==='fallback'){setAi([]);setStatus('Gemma non ha fornito una spiegazione validata.');}
                if(event.kind==='complete')setStatus('Spiegazione validata.');
            });
        }
        void fetchEvidence().catch(()=>{if(!signal.aborted)setStatus('Coach locale non raggiungibile.');});
        return ()=>controller.abort();
    },[job,row,after,infer,remember,observationGame]);
    const evidence=(blocks:Block[])=><ul>{blocks.map(block=><li key={block.id}>
        <p>{block.text}</p>{block.condition&&<small>{block.condition}</small>}
        <div>{block.squares.length>0&&<button onClick={()=>onHighlight(block.squares)}>Mostra {block.squares.join(', ')}</button>}
            {block.moves.length>0&&<button onClick={()=>onExplore(block.moves)}>Esplora {block.san[0]}</button>}</div>
    </li>)}</ul>;
    return <section aria-label="Spiegazioni della revisione">
        <h3>Evidenze del coach</h3>{notes.length>0&&evidence(notes)}
        <button onClick={()=>setInfer(value=>!value)}>{infer?'Interrompi spiegazione AI':'Spiega con Gemma'}</button>
        {observationGame&&after&&<label><input type="checkbox" checked={remember}
            onChange={event=>setRemember(event.target.checked)}/> Collega questa mossa alla memoria, se già abilitata</label>}
        {status&&<p role="status">{status}</p>}
        {ai.length>0&&evidence(ai)}
    </section>;
}
