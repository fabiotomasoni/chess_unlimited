import {useEffect,useMemo,useRef,useState} from 'react';
import type {GameSession} from '../../domain/game.ts';
import {GameSession as Study} from '../../domain/game.ts';
import type {AnalysisService} from '../../engine/service.ts';
import {positionKey} from '../../domain/position.ts';
import {profile} from '../../engine/profile.ts';
import {evidencePacket} from '../../engine/evidence.ts';
import {Board} from '../board/Board.tsx';
import {stream,type Block} from '../coach/CoachPanel.tsx';
import {curriculum,exercises,lessons,consequence,fromPosition,legalInput,moveLabel,outcome,projectAttempt,replayExercise,solution,transition,VERSION,
    type Action,type Attempt,type Exercise,type Outcome} from './model.ts';
import {diagnosticLevel,plan,recommendations,summarize,type Level} from './adaptive.ts';
import './learning.css';

function focusHeading(element: HTMLHeadingElement | null) {
    element?.focus();
}

type Preferences={consent:boolean;level:Level;minutes:number};
type Portfolio={preferences:Preferences;attempts:Attempt[];observations:{category:string;count:number}[]};
type View='lessons'|'exercises'|'plan'|'review'|'progress'|'activity';
const API='/api/v1/learning';
const defaults:Preferences={consent:false,level:1,minutes:10};
const initial:Portfolio={preferences:defaults,attempts:[],observations:[]};
const levels=['Principiante','Intermedio','Avanzato'];
const quiz=['capture','check','coordinate','king-end','fork','mate-two'];

async function request<T>(path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
    const response=await fetch(path,{method,signal,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
    if(!response.ok)throw new Error('LEARNING_REQUEST_'+response.status);
    return response.json();
}
function customRequest(exercise:Exercise){
    return {root:exercise.root,history:exercise.history,color:exercise.origin?.color,played:exercise.origin?.played??null,
        target:exercise.target,kind:exercise.origin?.kind};
}
function upsert(previous:Portfolio,attempt:Attempt):Portfolio{
    return {...previous,attempts:[...previous.attempts.filter(item=>item.id!==attempt.id),attempt]};
}

export function LearningPanel({source,service,proposal,onClose}:{source:GameSession;service:AnalysisService;proposal:Exercise|null;onClose:()=>void}){
    const [portfolio,setPortfolio]=useState(initial);
    const [loaded,setLoaded]=useState(false);
    const [online,setOnline]=useState(false);
    const [view,setView]=useState<View>('lessons');
    const [active,setActive]=useState<Attempt|null>(null);
    const [chosen,setChosen]=useState<Exercise|null>(null);
    const [showDemo,setShowDemo]=useState(false);
    const [demoStep,setDemoStep]=useState(0);
    const [concept,setConcept]=useState<string|null>(null);
    const [busy,setBusy]=useState(false);
    const [notice,setNotice]=useState('');
    const [entry,setEntry]=useState('');
    const [promotion,setPromotion]=useState<{from:string;to:string;roles:string[]}|null>(null);
    const [sourceColor,setSourceColor]=useState<'w'|'b'|''>('');
    const [quizResults,setQuizResults]=useState<Outcome[]|null>(null);
    const [confirm,setConfirm]=useState(false);
    const [ai,setAi]=useState<Block[]>([]);
    const [aiStatus,setAiStatus]=useState('');
    const operation=useRef(false);
    const alive=useRef(true);
    const coach=useRef<AbortController|null>(null);
    const generation=useRef<AbortController|null>(null);
    const failures=useRef(new Map<string,Action>());
    const viewed=useRef(new Map<string,number>());
    const previewAck=useRef(new Set<string>());
    const summary=useMemo(()=>summarize(portfolio.attempts,Date.now(),portfolio.observations),[portfolio]);
    const state=useMemo(()=>chosen&&active?outcome(chosen,active.actions):null,[chosen,active]);
    const closed=!!state&&state.phase!=='attempt'&&state.phase!=='continuation';
    const lesson=chosen?lessons.get(chosen.concept):null;
    const demo=useMemo(()=>chosen&&(showDemo||closed)?solution(chosen,state??undefined):null,[chosen,showDemo,closed,state]);
    const board=useMemo(()=>{
        if(!chosen)return null;
        const copy=new Study(chosen.root,false);
        for(const move of chosen.history)copy.play(move);
        const plies=showDemo&&demo?demo.moves.slice(0,demoStep):state?.plies??[];
        for(const move of plies)copy.play(move);
        return copy;
    },[chosen,state,showDemo,demo,demoStep]);

    useEffect(()=>{
        alive.current=true;
        const controller=new AbortController();
        void request<Portfolio>(API,'GET',undefined,controller.signal).then(value=>{
            if(!controller.signal.aborted){setPortfolio(value);setOnline(true);}
        }).catch(()=>{}).finally(()=>{if(!controller.signal.aborted)setLoaded(true);});
        return ()=>{alive.current=false;controller.abort();coach.current?.abort();generation.current?.abort();};
    },[]);

    function clearWork(){
        coach.current?.abort();generation.current?.abort();setAi([]);setAiStatus('');
        setPromotion(null);setEntry('');setShowDemo(false);setDemoStep(0);setNotice('');
    }

    function open(exercise:Exercise,demoMode=false,resume?:Attempt){
        clearWork();
        setChosen(exercise);setShowDemo(demoMode);
        const started=Date.now();
        const exposed=viewed.current.get(exercise.id)===Math.floor(started/86_400_000)||portfolio.attempts.some(attempt=>attempt.exercise===exercise.id&&
            (attempt.actions.some(action=>action.kind==='preview')||projectAttempt(exercise,attempt.actions).phase==='revealed')&&
            Math.floor(attempt.updated/86_400_000)===Math.floor(started/86_400_000));
        setActive(resume?{...resume,resume_events:resume.actions.length}:{id:crypto.randomUUID(),started,updated:started,exercise:exercise.id,
            ...(exercise.origin?{custom:exercise}:{}) ,actions:exposed&&!demoMode?[{kind:'preview'}]:[]});
        setView('activity');
    }

    async function loadProposal(exercise:Exercise){
        if(operation.current)return;
        clearWork();
        const controller=new AbortController();
        generation.current=controller;
        operation.current=true;setBusy(true);
        try{
            let verified=exercise;
            if(online){
                const result=await request<Exercise>(API+'/generate','POST',customRequest(exercise),controller.signal);
                verified={...result,reviewEvidence:exercise.reviewEvidence};
            }else{
                const checked=replayExercise(exercise);
                const position={variant:'standard' as const,root_fen:exercise.root,moves_uci:exercise.history,
                    history_complete:false,fen:checked.fen()};
                const fingerprint=await positionKey(position);
                verified={...exercise,id:'local-'+fingerprint.slice(0,24)+'-'+exercise.goal+(exercise.target??'')};
            }
            if(!controller.signal.aborted&&alive.current)open(verified);
        }catch(error){
            if(!controller.signal.aborted&&alive.current)setNotice(error instanceof Error&&error.message.endsWith('422')?
                'La posizione non ha superato la verifica indipendente.':'Impossibile verificare la posizione con il servizio locale.');
        }finally{operation.current=false;if(alive.current)setBusy(false);}
    }

    async function action(next:Action){
        if(!loaded||operation.current||!chosen||!state||!active||closed||showDemo)return;
        if(active.actions.length>=80){setNotice('Limite del tentativo raggiunto. Avvia un nuovo tentativo.');return;}
        const pending=failures.current.get(active.id);
        if(pending&&JSON.stringify(pending)!==JSON.stringify(next)){
            setNotice('Ritenta la sincronizzazione prima di inviare un’altra risposta.');
            return;
        }
        let updated:ReturnType<typeof transition>;
        try{updated=transition(chosen,state,next);}
        catch{setNotice('Mossa non legale nella posizione corrente.');return;}
        operation.current=true;setBusy(true);setNotice('');
        try{
            let attempt:Attempt={...active,updated:Date.now(),actions:[...active.actions,next]};
            if(portfolio.preferences.consent){
                try{
                    const custom=chosen.origin?{custom:customRequest(chosen)}:{};
                    if(active.actions.length===1&&active.actions[0].kind==='preview'&&active.resume_events!==1&&!previewAck.current.has(active.id)){
                        await request<Attempt>(API+'/attempts/'+active.id,'PUT',{
                            version:VERSION,exercise:active.exercise,expected:0,action:active.actions[0],...custom,
                        });
                        previewAck.current.add(active.id);
                    }
                    attempt=await request<Attempt>(API+'/attempts/'+active.id,'PUT',{
                        version:VERSION,exercise:active.exercise,expected:active.actions.length,action:next,
                        ...(active.actions.length===0?custom:{}),
                    });
                    attempt.resume_events=attempt.actions.length;
                }catch{
                    failures.current.set(active.id,next);
                    setNotice('Il salvataggio non è confermato. Puoi ritentare senza duplicare il tentativo.');
                    return;
                }
            }
            failures.current.delete(active.id);
            if(!alive.current)return;
            setActive(attempt);
            if(updated.phase==='revealed')viewed.current.set(chosen.id,Math.floor(Date.now()/86_400_000));
            if(quizResults&&updated.phase!=='attempt'&&updated.phase!=='continuation'){
                setQuizResults([...quizResults,updated.phase]);
            }
            setPortfolio(value=>upsert(value,attempt));
            if(next.kind==='hint'&&updated.phase==='revealed')setDemoStep(solution(chosen,updated).moves.length);
        }finally{operation.current=false;if(alive.current)setBusy(false);}
    }

    function boardMove(from:string,to:string){
        if(!chosen||!state||closed||showDemo)return;
        const options=replayExercise(chosen,state.plies).moves({verbose:true}).filter(move=>move.from===from&&move.to===to);
        if(options.length>1){
            setPromotion({from,to,roles:options.flatMap(move=>move.promotion?[move.promotion]:[])});
            return;
        }
        if(options[0])void action({kind:'move',uci:options[0].lan});
    }

    async function change(prefs:Preferences,erase=false){
        if(operation.current)return;
        operation.current=true;setBusy(true);
        try{
            if(online){
                const previousConsent=portfolio.preferences.consent;
                const result=await request<Portfolio>(API+(erase?'':'/preferences'),erase?'DELETE':'PUT',erase?undefined:prefs);
                setPortfolio(erase||previousConsent||prefs.consent?result:{...result,attempts:portfolio.attempts});
                if(erase||previousConsent!==prefs.consent){
                    failures.current.clear();viewed.current.clear();previewAck.current.clear();setActive(null);setChosen(null);clearWork();setView('progress');
                }
            }else if(!prefs.consent&&!erase)setPortfolio(previous=>({...previous,preferences:prefs}));
            setNotice(erase?'Dati didattici cancellati.':'Preferenze aggiornate.');
        }catch{setNotice('L’archivio didattico non ha confermato la modifica.');}
        finally{operation.current=false;if(alive.current)setBusy(false);setConfirm(false);}
    }

    function selectTab(next:View){
        clearWork();setQuizResults(null);setView(next);
    }

    function startQuiz(){
        setQuizResults([]);open(exercises.get(lessons.get(quiz[0])!.exercises[0])!);
    }

    async function ask(packet:ReturnType<typeof evidencePacket>,signal:AbortSignal){
        const context=packet.context;
        const played=chosen&&state?.plies[0]?moveLabel(replayExercise(chosen),state.plies[0]):null;
        const question='Spiega il concetto «'+(lesson?.title??'obiettivo')+'» con le evidenze disponibili.'+
            (played?' Confronta le alternative per la mossa '+played+' dove le varianti lo consentono.':'');
        const response=await fetch('/api/v1/coach/jobs',{method:'POST',signal,headers:{'Content-Type':'application/json'},
            body:JSON.stringify({packet,question,infer:true,remember:false})});
        await stream(response,signal,event=>{
            if(event.context.session_id!==context.session_id||event.context.position_key!==context.position_key)return;
            if(event.kind==='block'&&event.block){const block=event.block;setAi(value=>[...value,block]);}
            if(event.kind==='fallback'){setAi([]);setAiStatus('Gemma non ha prodotto una spiegazione validata.');}
            if(event.kind==='complete')setAiStatus('Spiegazione validata.');
        });
    }

    async function explain(){
        if(!chosen||!closed||!online)return;
        coach.current?.abort();
        const controller=new AbortController();
        coach.current=controller;
        const {signal}=controller;
        setAi([]);setAiStatus('Preparo le evidenze della posizione…');
        try{
            const verified=chosen.reviewEvidence;
            if(verified&&verified.position.root_fen===chosen.root&&
                JSON.stringify(verified.position.moves_uci)===JSON.stringify(chosen.history)){
                const context={...verified.context,session_id:crypto.randomUUID(),game_id:null,node_id:null,revision:0};
                await ask({...verified,context},signal);
                return;
            }
            const local=replayExercise(chosen);
            if(local.isGameOver())throw new Error('TERMINAL');
            const status=await service.client.initialize();
            signal.throwIfAborted();
            if(status.state==='error'||status.state==='disposed')throw new Error('ENGINE_UNAVAILABLE');
            const position={variant:'standard' as const,root_fen:chosen.root,moves_uci:chosen.history,
                history_complete:false,fen:local.fen({forceEnpassantSquare:true})};
            // Preserve the exact root or the canonical en passant field after replay.
            if(!chosen.history.length)position.fen=chosen.root;
            else {
                const replay=new Study(chosen.root,false);
                for(const move of chosen.history)replay.play(move);
                position.fen=replay.context().fen;
            }
            const position_key=await positionKey(position);
            signal.throwIfAborted();
            const context={session_id:crypto.randomUUID(),game_id:null,node_id:null,revision:0,position_key};
            const ticket=service.scheduler.submit({schema_version:1,request_id:crypto.randomUUID(),context,position,
                profile:profile(status.threads===2?2:1,status.hash_mib===32?32:64),purpose:'selected',
                budget:{max_time_ms:250,max_depth:8,max_nodes:null},multipv:3,searchmoves_uci:null});
            signal.addEventListener('abort',ticket.cancel,{once:true});
            try{
                const packet=evidencePacket(await ticket.completed);
                signal.throwIfAborted();
                await ask(packet,signal);
            }finally{signal.removeEventListener('abort',ticket.cancel);}
        }catch{if(!signal.aborted){setAi([]);setAiStatus('Approfondimento non disponibile. Il feedback della lezione resta visibile.');}}
    }

    const recommended=recommendations(summary,portfolio.preferences.level);
    const workout=plan(summary,portfolio.preferences.level,portfolio.preferences.minutes);
    const activeLesson=concept?lessons.get(concept):null;
    const activeProgress=activeLesson?activeLesson.exercises.filter(id=>summary.solved.has(id)).length:0;
    const availableQuiz=quizResults&&quizResults.length<quiz.length&&quizResults.every((result,index)=>
        index===quizResults.length-1&&index%2===0||result==='autonomous');
    const navigation:[View,string][]=[['lessons','Lezioni'],['exercises','Esercizi'],['plan','Allenamento'],['review','Dal gioco'],['progress','Progressi']];
    return <main className="learning-page">
        <header><h1 tabIndex={-1} ref={focusHeading}>Lezioni e allenamento</h1><button disabled={busy} onClick={onClose}>Torna {proposal?'alla revisione':'allo studio'}</button></header>
        <nav aria-label="Sezioni didattiche">{navigation.map(([id,label])=><button key={id} disabled={busy} aria-current={view===id?'page':undefined}
            onClick={()=>selectTab(id)}>{label}</button>)}</nav>
        {notice&&<p role="status">{notice}</p>}
        {view==='lessons'&&<section aria-label="Curriculum">
            <h2>Curriculum</h2>
            <button disabled={!loaded} onClick={startQuiz}>Prova la diagnosi facoltativa</button>
            <label>Livello dichiarato <select value={portfolio.preferences.level} disabled={!loaded||busy}
                onChange={e=>void change({...portfolio.preferences,level:Number(e.target.value) as Level})}>
                {levels.map((name,i)=><option key={name} value={i+1}>{name}</option>)}</select></label>
            <div className="learning-grid">{[...new Set(curriculum.concepts.map(item=>item.area))].map(area=><section key={area}>
                <h3>{area}</h3><ul>{curriculum.concepts.filter(item=>item.area===area).map(item=><li key={item.id}>
                    <button onClick={()=>setConcept(item.id)} aria-pressed={concept===item.id}>{item.title}</button>
                    <small>{!item.exercises.length?'Indisponibile':summary.states.get(item.id)}</small>
                </li>)}</ul></section>)}</div>
            <details><summary>Concetti ancora da sviluppare</summary><p>Opposizione, regola del quadrato, finali fondamentali di torre,
                infilate, eliminazione del difensore, sacrifici con compensazione, pianificazione strategica e migliore mossa secondo una ricerca esaustiva.</p></details>
            {activeLesson&&<article className="learning-card"><h3>{activeLesson.title}</h3><p>{activeLesson.explanation}</p>
                <p>Completati {activeProgress}/{activeLesson.exercises.length}. {activeLesson.requires.length?
                    'Prerequisiti consigliati · '+activeLesson.requires.map(id=>lessons.get(id)?.title).join(', '):'Nessun prerequisito.'}</p>
                {activeLesson.mode==='guided'&&activeLesson.exercises[0]&&<button onClick={()=>open(exercises.get(activeLesson.exercises[0])!,true)}>Dimostrazione guidata</button>}
                {activeLesson.exercises.length>0&&<button onClick={()=>open(exercises.get(activeLesson.exercises.find(id=>!summary.solved.has(id))??activeLesson.exercises[0])!)}>
                    {activeProgress===activeLesson.exercises.length?'Ripeti lezione':'Continua lezione'}</button>}
            </article>}
        </section>}
        {view==='exercises'&&<section><h2>Esercizi</h2><h3>Consigliati</h3><ul>{recommended.map(item=><li key={item.exercise}>
            <button onClick={()=>open(exercises.get(item.exercise)!)}>{item.lesson.title}</button></li>)}</ul>
            <h3>Ripassi disponibili</h3><ul>{[...summary.skills.values()].filter(skill=>skill.attempts&&skill.due<=summary.now).map(skill=>{
                const lesson=lessons.get(skill.id);
                return lesson?.exercises.length?<li key={skill.id}><button onClick={()=>open(exercises.get(lesson.exercises[0])!)}>{lesson.title}</button></li>:null;
            })}</ul>
            <label>Concetto <select value={concept??''} onChange={e=>setConcept(e.target.value||null)}>
                <option value="">Scegli un concetto</option>{curriculum.concepts.map(item=><option value={item.id} key={item.id}>{item.title}</option>)}</select></label>
            <ul>{activeLesson?.exercises.map((id,i)=><li key={id}><button onClick={()=>open(exercises.get(id)!)}>Posizione {i+1}</button></li>)}</ul>
        </section>}
        {view==='plan'&&<section><h2>Allenamento personale</h2>
            <label>Minuti stimati <input type="number" min="5" max="120" defaultValue={portfolio.preferences.minutes} key={portfolio.preferences.minutes}
                onBlur={e=>{const value=Number(e.target.value);if(value>=5&&value<=120&&value!==portfolio.preferences.minutes)
                    void change({...portfolio.preferences,minutes:Math.round(value)});}}/></label>
            <p>{workout.general?'Percorso generale: osservazioni ancora insufficienti.':'Piano basato sui tentativi disponibili.'} Durata stimata {workout.total} min, incluso il riepilogo.</p>
            <ol>{workout.blocks.map(item=><li key={item.id}><button onClick={()=>open(exercises.get(item.id)!)}>
                {item.kind} · {lessons.get(exercises.get(item.id)!.concept)?.title} · {item.minutes} min</button></li>)}</ol>
        </section>}
        {view==='review'&&<section><h2>Dal gioco</h2>
            {proposal&&<button disabled={busy||!loaded} onClick={()=>void loadProposal(proposal)}>Esercizio dalla revisione</button>}
            <p>Una prova viene proposta solo se il matto immediato o la difesa richiesta sono verificabili.</p>
            <label>Colore da studiare <select value={sourceColor} onChange={e=>setSourceColor(e.target.value as 'w'|'b'|'')}>
                <option value="">Scegli il colore</option><option value="w">Bianco</option><option value="b">Nero</option></select></label>
            <button disabled={!sourceColor||busy||!loaded} onClick={()=>{
                const local=source.context();
                const exercise=sourceColor&&fromPosition(local.root_fen,local.moves_uci,sourceColor);
                if(exercise)void loadProposal(exercise);
                else setNotice('Nessun matto in una mossa verificato per questo colore nella posizione selezionata.');
            }}>Verifica la posizione dello studio</button>
        </section>}
        {view==='progress'&&<section><h2>Progressi</h2>
            <p>Lezioni completate {summary.completed.length} · posizioni risolte {summary.solved.size} · tentativi conclusi {summary.history.length}</p>
            <p>Autonomi {summary.history.filter(item=>item.result==='autonomous').length} · assistiti {summary.history.filter(item=>item.result==='assisted').length} · soluzione mostrata {summary.history.filter(item=>item.result==='revealed').length}</p>
            <ul>{[...summary.skills.values()].map(item=><li key={item.id}>
                {lessons.get(item.id)?.title} · {summary.states.get(item.id)} · {item.attempts} tentativi · {item.observations} osservazioni da partite
                {!!item.attempts&&<small> · ripasso {new Date(item.due).toLocaleDateString('it-IT')}</small>}</li>)}</ul>
            {portfolio.attempts.filter(item=>{
                const exercise=item.custom??exercises.get(item.exercise);
                return exercise&&['attempt','continuation'].includes(projectAttempt(exercise,item.actions).phase);
            }).map(item=><button key={item.id} onClick={()=>open(item.custom??exercises.get(item.exercise)!,false,item)}>Riprendi {lessons.get((item.custom??exercises.get(item.exercise))!.concept)?.title}</button>)}
            <label><input type="checkbox" checked={portfolio.preferences.consent} disabled={!online||busy}
                onChange={e=>void change({...portfolio.preferences,consent:e.target.checked})}/> Conserva localmente tentativi e competenze</label>
            <p>{online?(portfolio.preferences.consent?'Archivio locale attivo.':'I tentativi nuovi restano in questa sessione.'):'Archivio locale non raggiungibile. I tentativi restano in memoria.'}</p>
            <button disabled={!online||busy} onClick={()=>setConfirm(true)}>Cancella dati didattici</button>
            {confirm&&<button disabled={busy} onClick={()=>void change(defaults,true)}>Conferma cancellazione</button>}
        </section>}
        {view==='activity'&&chosen&&board&&state&&<section className="learning-activity">
            <div className="board-layout"><Board session={board} snapshot={board.getSnapshot()} orientation={replayExercise(chosen).turn()==='w'?'white':'black'}
                disabled={!loaded||closed||showDemo||busy||!!promotion} onMove={boardMove} onShapes={()=>{}}/></div>
            <article className="learning-card">
                <h2>{lesson?.title}</h2>
                {quizResults&&<p>Diagnosi · {quizResults.length}/{quiz.length} prove concluse</p>}
                {lesson&&<p>Lezione · {summary.solved.has(chosen.id)?'posizione risolta':'posizione da risolvere'} · {lesson.exercises.filter(id=>summary.solved.has(id)).length}/{lesson.exercises.length}</p>}
                <p>{chosen.prompt}</p>
                <p aria-live="polite">{showDemo?lesson?.explanation:state.feedback}</p>
                {chosen.origin?.played&&closed&&<p>Mossa originale · {moveLabel(replayExercise(chosen),chosen.origin.played)}. Il nuovo tentativo segue l’obiettivo dell’esercizio.</p>}
                {!closed&&!showDemo&&<><form onSubmit={e=>{
                    e.preventDefault();const move=legalInput(replayExercise(chosen,state.plies),entry);
                    if(move){setEntry('');void action({kind:'move',uci:move.lan});}else setNotice('Mossa non legale nella posizione corrente.');
                }}><label>Mossa SAN o UCI <input value={entry} maxLength={12} onChange={e=>setEntry(e.target.value)}/></label>
                <button disabled={!loaded||busy||!entry}>Verifica mossa</button></form>
                <button disabled={!loaded||busy} onClick={()=>void action({kind:'hint'})}>Suggerimento {state.hints}/4</button>
                <button disabled={busy} onClick={()=>void action({kind:'leave'})}>Termina tentativo</button>
                {active&&failures.current.has(active.id)&&<button disabled={busy}
                    onClick={()=>void action(failures.current.get(active.id)!)}>Ritenta salvataggio</button>}</>}
                {promotion&&<fieldset><legend>Scegli la promozione</legend>{promotion.roles.map(role=><button key={role} onClick={()=>{
                    void action({kind:'move',uci:promotion.from+promotion.to+role});setPromotion(null);
                }}>{({q:'Donna',r:'Torre',b:'Alfiere',n:'Cavallo'})[role]}</button>)}</fieldset>}
                {showDemo&&demo&&<><p>Dimostrazione {demoStep}/{demo.moves.length} · {demo.san.slice(0,demoStep).join(' ')}</p>
                    <button disabled={demoStep===0} onClick={()=>setDemoStep(n=>n-1)}>Passo precedente</button>
                    <button disabled={demoStep===demo.moves.length} onClick={()=>{viewed.current.set(chosen.id,Math.floor(Date.now()/86_400_000));setDemoStep(n=>n+1);}}>Passo successivo</button>
                    <button onClick={()=>open(chosen)}>Prova dalla posizione</button></>}
                {closed&&demo&&<><p>Esito · {({autonomous:'Risoluzione autonoma',assisted:'Risoluzione assistita',revealed:'Soluzione mostrata',abandoned:'Non completato'})[state.phase as 'autonomous']}</p>
                    <p>Una linea verificata · {demo.san.join(' ')}. {lesson?.explanation}</p>
                    {state.phase!=='abandoned'&&<button onClick={()=>{setShowDemo(true);setDemoStep(0);}}>Rivedi i passi</button>}
                    <button onClick={()=>{setQuizResults(null);open(chosen);}}>Nuovo tentativo</button>
                    {lesson?.mode==='comparative'&&<details><summary>Confronta le alternative</summary><ul>
                        {replayExercise(chosen).moves({verbose:true}).sort((a,b)=>Number(b.lan in chosen.proof)-Number(a.lan in chosen.proof) ||
                            (chosen.engineLines?.[b.lan]?.cp??0)-(chosen.engineLines?.[a.lan]?.cp??0))
                            .slice(0,Math.max(2,Math.min(4,Object.keys(chosen.proof).length+1))).map(move=><li key={move.lan}>
                                {move.san} · {move.lan in chosen.proof?'soddisfa l’obiettivo':'fuori obiettivo'}. {consequence(replayExercise(chosen),move)}
                                {chosen.engineLines?.[move.lan]&&<> Stockfish d14 · {chosen.engineLines[move.lan].cp} cp dal lato al tratto.</>}</li>)}</ul></details>}
                    {!quizResults&&lesson&&lesson.exercises.some(id=>!summary.solved.has(id)&&id!==chosen.id)&&
                        <button onClick={()=>open(exercises.get(lesson.exercises.find(id=>!summary.solved.has(id)&&id!==chosen.id)!)!)}>Prossimo esercizio</button>}
                    {quizResults&&(availableQuiz?<button onClick={()=>open(exercises.get(lessons.get(quiz[quizResults.length])!.exercises[0])!)}>Prossima prova</button>:
                        <p>Livello didattico suggerito · {levels[diagnosticLevel(quizResults)-1]}. Puoi scegliere il livello nella sezione Lezioni.</p>)}
                    <button disabled={!online} onClick={()=>void explain()}>Approfondisci con Gemma</button>
                    {aiStatus&&<p role="status">{aiStatus}</p>}
                    {ai.length>0&&<ul>{ai.map((block,i)=><li key={block.id+i}>{block.text} {block.condition}</li>)}</ul>}</>}
            </article>
        </section>}
    </main>;
}
