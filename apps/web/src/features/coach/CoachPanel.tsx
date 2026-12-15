import {useEffect, useLayoutEffect, useRef, useState, type FormEvent} from 'react';
import type {AnalysisService, AnalysisView} from '../../engine/service.ts';
import {evidencePacket} from '../../engine/evidence.ts';
import type {ContextRef} from '../../engine/types.ts';
import {scoreText} from '../../engine/assessment.ts';
import './coach.css';

type Level = 'beginner' | 'intermediate' | 'advanced';
export type Block = {id:string; text:string; condition:string; certainty:string; category:string; squares:string[]; moves:string[]; san:string[]; suggestion:string};
type Prefs = {level:Level; remember:boolean; observations:{category:string;count:number;recurring:boolean}[]};
type Output = {key:string; deterministic:Block[]; ai:Block[]; status:string; answer:string; limit:string};
type Event = {kind:string; context:ContextRef; blocks?:Block[]; block?:Block; reason?:string; limit?:string};
const API = '/api/v1/coach';
const DEFAULT_PREFS: Prefs = {level:'beginner',remember:false,observations:[]};
const TYPES: Record<string,string> = {fact:'Fatto',legal:'Mossa verificata',geometry:'Schema geometrico',engine:'Analisi Stockfish',heuristic:'Indizio posizionale'};
const fresh = (key:string, status='', answer=''): Output => ({key, status, answer, deterministic:[], ai:[],limit:''});
const jsonHeader = {'Content-Type':'application/json'};

export async function stream(response:Response, signal:AbortSignal, receive:(event:Event)=>void) {
    if(!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('application/x-ndjson')) {
        throw new Error('COACH_UNAVAILABLE');
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    try {
        while(!signal.aborted) {
            const part = await reader.read();
            if(part.done) break;
            buffer += part.value;
            const lines = buffer.split('\n');
            buffer = lines.pop()!;
            if(buffer.length > 120_000) throw new Error('COACH_RESPONSE_LIMIT');
            for(const line of lines) if(line && !signal.aborted) receive(JSON.parse(line) as Event);
        }
    } finally {
        await reader.cancel().catch(()=>{});
        reader.releaseLock();
    }
}

export function CoachPanel({view,service,sessionId,revision,nodeId,played,rememberEligible,onExplore,onHighlight}:{
    view:AnalysisView;service:AnalysisService;sessionId:string;revision:number;nodeId:string;played:string|null;rememberEligible:boolean;
    onExplore:(moves:readonly string[])=>void;onHighlight:(squares:readonly string[])=>void;
}) {
    const candidate = view.delivery;
    const delivery = candidate?.context.session_id === sessionId && candidate.context.revision === revision &&
        candidate.context.node_id === nodeId ? candidate : null;
    const key = JSON.stringify([sessionId,revision,nodeId,delivery?.context.position_key??null,view.mode]);
    const [prefs,setPrefs] = useState(DEFAULT_PREFS);
    const [availability,setAvailability] = useState('checking');
    const [output,setOutput] = useState(()=>fresh(key));
    const [question,setQuestion] = useState('');
    const [memoryNotice,setMemoryNotice] = useState('');
    const [useGemma,setUseGemma] = useState(true);
    const [saving,setSaving] = useState(false);
    const running = useRef<AbortController|null>(null);
    const panel = useRef<HTMLElement>(null);
    const timedRequest = useRef<{start:number;controller:AbortController}|null>(null);
    const past = useRef<{key:string;questions:string[]}>({key,questions:[]});
    const explicit = useRef('');
    const latest = useRef({delivery,view,rememberEligible,played,prefs,useGemma});
    latest.current = {delivery,view,rememberEligible,played,prefs,useGemma};

    useEffect(()=>{
        const controller = new AbortController();
        void fetch(API+'/health',{signal:controller.signal}).then(async response=>{
            if(!response.ok)throw new Error('COACH_OFFLINE');
            const status=await response.json() as {gemma:string};
            if(!controller.signal.aborted)setAvailability(status.gemma);
        }).catch(()=>{if(!controller.signal.aborted)setAvailability('offline');});
        void fetch(API+'/preferences',{signal:controller.signal}).then(async response=>{
            if(response.ok&&!controller.signal.aborted)setPrefs(await response.json() as Prefs);
        }).catch(()=>{});
        return ()=>controller.abort();
    },[]);

    useEffect(()=>{
        past.current={key,questions:[]};
        explicit.current='';
        return ()=>{running.current?.abort();running.current=null;};
    },[key]);

    async function run(controller:AbortController, prompt:string, infer:boolean, alternative='') {
        const signal=controller.signal;
        if(new URLSearchParams(location.search).has('m1-metrics')){
            timedRequest.current={start:performance.now(),controller};
            panel.current?.removeAttribute('data-first-validated-frame-ms');
        }
        const {delivery,view,played,prefs,rememberEligible}=latest.current;
        if(!delivery||signal.aborted)return;
        const context=delivery.context;
        try {
            const comparePlayed=played&&!alternative&&/(perché|perche|miglior|confront|alternativ|error|sbagli|minacc)/i.test(prompt);
            if(comparePlayed&&!view.assessmentProof)await service.coachComparison(signal);
            if(signal.aborted)return;
            const updated=service.getSnapshot();
            const current=updated.delivery?.context;
            if(!current||current.position_key!==context.position_key||current.revision!==context.revision||
                current.session_id!==context.session_id||current.node_id!==context.node_id)return;
            const proof=updated.assessmentProof;
            const packet=evidencePacket(delivery,played,proof?updated.assessment:null);
            const parent=proof?evidencePacket(proof.parent):null;
            const compared=proof?.played?evidencePacket(proof.played):null;
            const alternate=alternative?await service.coachAlternative(alternative,signal).catch(()=>null):null;
            if(signal.aborted)return;
            const response=await fetch(API+'/jobs',{method:'POST',headers:jsonHeader,signal,
                body:JSON.stringify({packet,parent,compared,alternate,question:prompt,
                    history:prompt?past.current.questions:[],level:prefs.level,infer,remember:rememberEligible&&prefs.remember})});
            await stream(response,signal,event=>{
                const found=event.context;
                if(found.session_id!==context.session_id||found.node_id!==context.node_id||
                    found.revision!==context.revision||found.position_key!==context.position_key)return;
                if(event.kind==='deterministic')setOutput(previous=>({
                    ...(previous.key===key?previous:fresh(key)),deterministic:event.blocks??[],ai:[],answer:prompt,
                    limit:[alternative&&!alternate?'La mossa richiesta non dispone di una linea verificata in questa posizione.':'',event.limit].filter(Boolean).join(' '),
                    status:infer?'Elaborazione con Gemma…':'Feedback deterministico disponibile',
                }));
                if(event.kind==='block'&&event.block){
                    const block=event.block;
                    setAvailability('ready');
                    setOutput(previous=>previous.key===key?{...previous,ai:[...previous.ai,block]}:previous);
                }
                if(event.kind==='fallback')setOutput(previous=>previous.key===key?{
                    ...previous,ai:[],status:event.reason==='OLLAMA_UNAVAILABLE'?'Gemma non disponibile · feedback deterministico':'Feedback deterministico disponibile',
                }:previous);
                if(event.kind==='complete')setOutput(previous=>previous.key===key?{...previous,status:'Spiegazione validata'}:previous);
                if(event.kind==='storage_unavailable')setMemoryNotice('Memoria locale non disponibile.');
            });
            if(prompt&&!signal.aborted&&past.current.key===key)past.current.questions=[...past.current.questions,prompt].slice(-2);
        } catch {
            if(!signal.aborted)setOutput(previous=>({
                ...(previous.key===key?previous:fresh(key)),ai:[],status:'Coach locale non disponibile · analisi Stockfish disponibile',
            }));
        }
    }

    const ready = !!delivery?.analysis.lines.length;
    const refined = view.phase==='done' || view.phase==='idle';
    const proofReady = !!view.assessmentProof;
    const preferenceLevel = prefs.level;
    const assessmentPending = view.mode==='training' && !!played && !proofReady && !view.assessment;
    useEffect(()=>{
        if(!ready || explicit.current===key)return;
        const controller=new AbortController();
        const timer=setTimeout(()=>{
            running.current?.abort();
            running.current=controller;
            void run(controller,'',refined&&!assessmentPending&&latest.current.useGemma);
        },refined?350:35);
        return ()=>{clearTimeout(timer);controller.abort();};
    // Search progress changes many times per frame. Key, phase and proof availability delimit submissions.
    },[key,ready,refined,proofReady,assessmentPending,preferenceLevel,useGemma]);

    function ask(event:FormEvent<HTMLFormElement>){
        event.preventDefault();
        const prompt=question.trim();
        if(!delivery||!prompt)return;
        const alternative=prompt.match(/\b([a-h][1-8][a-h][1-8][qrbn]?)\b/i)?.[1].toLowerCase()??
            prompt.match(/(?:gioco|confronta|catturo|provo)\s+((?:[O0]-[O0](?:-[O0])?|[KQRBN]?[a-h1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?)(?=\s|[?.!,]|$)/)?.[1]??'';
        running.current?.abort();
        const controller=new AbortController();
        running.current=controller;
        explicit.current=key;
        setOutput(previous=>({...fresh(key,'Consulto le evidenze…',prompt),deterministic:previous.key===key?previous.deterministic:[]}));
        void run(controller,prompt,useGemma,alternative);
        setQuestion('');
    }

    async function update(next:Prefs){
        setSaving(true);
        try {
            const response=await fetch(API+'/preferences',{method:'PUT',headers:jsonHeader,
                body:JSON.stringify({level:next.level,remember:next.remember})});
            if(!response.ok)throw new Error('STORAGE_UNAVAILABLE');
            setPrefs(await response.json() as Prefs);
            setMemoryNotice('');
        } catch {
            setPrefs({...prefs,level:next.level});
            setMemoryNotice('Preferenze permanenti non disponibili.');
        } finally {setSaving(false);}
    }

    async function erase(){
        setSaving(true);
        running.current?.abort();
        try {
            const response=await fetch(API+'/memory',{method:'DELETE',headers:jsonHeader});
            if(!response.ok)throw new Error('STORAGE_UNAVAILABLE');
            setPrefs(DEFAULT_PREFS);past.current={key,questions:[]};setQuestion('');setOutput(fresh(key));explicit.current='';
            setMemoryNotice('Dati locali del coach cancellati.');
        } catch {setMemoryNotice('Cancellazione non riuscita.');}
        finally {setSaving(false);}
    }

    function blocks(values:Block[]){
        return <ul className="coach-blocks">{values.map(block=><li key={block.id}>
            <small>{TYPES[block.certainty]}</small><p>{block.text}</p>
            {block.condition&&<small>{block.condition}</small>}{block.suggestion&&<p>{block.suggestion}</p>}
            <div className="coach-links">
                {block.squares.length>0&&<button onClick={()=>onHighlight(block.squares)}>Mostra {block.squares.join(', ')}</button>}
                {block.moves.length>0&&<button onClick={()=>onExplore(block.moves)}>Esplora {block.san[0]}</button>}
            </div>
        </li>)}</ul>;
    }

    const visible=output.key===key?output:fresh(key);
    useLayoutEffect(()=>{
        const measure=timedRequest.current;
        const element=panel.current;
        if(!visible.ai.length||!element||!measure||measure.controller.signal.aborted||
            element.hasAttribute('data-first-validated-frame-ms'))return;
        const frame=requestAnimationFrame(()=>{
            if(timedRequest.current===measure&&!measure.controller.signal.aborted){
                element.setAttribute('data-first-validated-frame-ms',String(performance.now()-measure.start));
            }
        });
        return ()=>cancelAnimationFrame(frame);
    },[visible.ai]);
    return <section ref={panel} className="card coach-card" aria-label="Istruttore locale">
        <header className="card-header"><h2>Istruttore locale</h2><small>{({
            ready:'Gemma disponibile',checking:'Verifica Gemma…',model_missing:'Modello assente',offline:'Gemma non raggiungibile',
        } as Record<string,string>)[availability]}</small></header>
        <div className="coach-settings">
            <label>Livello didattico<select value={prefs.level} disabled={saving} onChange={e=>void update({...prefs,level:e.target.value as Level})}>
                <option value="beginner">Principiante</option><option value="intermediate">Intermedio</option><option value="advanced">Avanzato</option>
            </select></label>
            <label><input type="checkbox" checked={useGemma} onChange={e=>{running.current?.abort();explicit.current='';setUseGemma(e.target.checked);}}/> Usa Gemma</label>
        </div>
        <p role="status">{visible.status||(view.phase==='terminal'?'Partita conclusa.':!ready?'In attesa di un’analisi Stockfish.':'Preparo il feedback…')}</p>
        {visible.answer&&<p className="coach-question">{visible.answer}</p>}
        <h3>Feedback deterministico</h3>
        {visible.limit&&<p>{visible.limit}</p>}
        {visible.deterministic.length?blocks(visible.deterministic):delivery?.analysis.lines[0]&&
            <p>Stockfish propone {delivery.analysis.lines[0].san[0]} ({scoreText(delivery.analysis.lines[0].score)}).</p>}
        {visible.ai.length>0&&<><h3>Spiegazione AI validata</h3>{blocks(visible.ai)}</>}
        <form onSubmit={ask}><label>Domanda sulla posizione<input maxLength={600} value={question} onChange={e=>setQuestion(e.target.value)}
            placeholder="Perché questa mossa? Oppure confronta e2e4"/></label>
            <button disabled={!ready||!question.trim()}>Chiedi</button></form>
        {running.current&&!running.current.signal.aborted&&visible.status.includes('…')&&
            <button onClick={()=>{running.current?.abort();setOutput(previous=>({...previous,status:'Richiesta interrotta.'}));}}>Interrompi</button>}
        <details><summary>Memoria locale</summary>
            <label><input type="checkbox" disabled={saving} checked={prefs.remember}
                onChange={e=>void update({...prefs,remember:e.target.checked})}/> Registra le osservazioni di allenamento</label>
            {prefs.observations.map(row=><p key={row.category}>{row.category==='missed_mate_in_one'?'Matto in una mossa mancato':'Cattura nella risposta a un errore'}: {row.count}
                {row.recurring?' · ricorrente nel campione':''}</p>)}
            <button type="button" disabled={saving} onClick={()=>void erase()}>Cancella dati locali del coach</button>
            {memoryNotice&&<p role="status">{memoryNotice}</p>}
        </details>
    </section>;
}
