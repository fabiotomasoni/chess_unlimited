import type { SearchScheduler } from '../../engine/scheduler.ts';
import { evidencePacket, type EvidencePacket } from '../../engine/evidence.ts';
import type { ContextRef, Delivery, SearchRequest, Snapshot } from '../../engine/types.ts';
import { RULE_VERSION, PRESETS, classify, needsDeep, reviewContext, reviewPlan, type ReviewHeader,
    type ReviewRow, type Ply, type Preset } from './model.ts';

export type Checkpoint = {
    rows:ReviewRow[]; deepDone:number[]; final:EvidencePacket|null;
};
type State = 'ready'|'running'|'paused'|'cancelled'|'complete'|'error';
export type ReviewState = Checkpoint & {state:State; phase:'scan'|'deep'; error:string|null};

export class ReviewEngine {
    private state:ReviewState;
    private listeners=new Set<()=>void>();
    private active:AbortController|null=null;
    private scanIndex:number;
    private refined:Set<number>;
    readonly coachSession=crypto.randomUUID();
    private coachRevision=0;
    nextCoachRevision(){return ++this.coachRevision;}
    markRestoredComplete(){this.patch({state:'complete',phase:'deep'});}
    readonly id:string;
    readonly header:ReviewHeader;
    readonly plies:Ply[];
    private scheduler:SearchScheduler;
    private save?: (row:ReviewRow|null,state:ReviewState)=>Promise<void>;
    constructor(id:string,header:ReviewHeader,plies:Ply[],scheduler:SearchScheduler,
        saved:Checkpoint={rows:[],deepDone:[],final:null},save?:(row:ReviewRow|null,state:ReviewState)=>Promise<void>){
        this.id=id;
        this.header=header;
        this.plies=plies;
        this.scheduler=scheduler;
        this.save=save;
        if(header.version!==RULE_VERSION)throw new Error('Versione revisione incompatibile.');
        this.scanIndex=saved.rows.length;
        this.refined=new Set(saved.deepDone);
        this.state={...saved,state:'ready',phase:'scan',error:null};
    }
    static async restore(id:string,header:ReviewHeader,scheduler:SearchScheduler,saved?:Checkpoint,
        save?:(row:ReviewRow|null,state:ReviewState)=>Promise<void>,signal?:AbortSignal){
        return new ReviewEngine(id,header,await reviewPlan(header.game,signal),scheduler,saved,save);
    }
    snapshot=()=>this.state;
    subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn);};};
    private patch(update:Partial<ReviewState>){
        this.state={...this.state,...update};
        for(const fn of this.listeners)fn();
    }
    pause(){this.stop('paused');}
    cancel(){this.stop('cancelled');}
    private stop(state:'paused'|'cancelled'){
        if(this.state.state==='complete')return;
        this.active?.abort();
        this.patch({state});
    }
    async run(){
        if(this.active||this.state.state==='complete')return;
        const controller=new AbortController(), {signal}=controller;
        this.active=controller;
        this.patch({state:'running',error:null,phase:this.scanIndex<this.plies.length?'scan':'deep'});
        try{
            while(this.scanIndex<this.plies.length){
                const row=await this.analyze(this.plies[this.scanIndex],'scan',signal);
                signal.throwIfAborted();
                const rows=[...this.state.rows,row];
                await this.save?.(row,{...this.state,rows});
                ++this.scanIndex;
                this.patch({rows});
                signal.throwIfAborted();
            }
            this.patch({phase:'deep'});
            for(const row of this.state.rows){
                signal.throwIfAborted();
                if(this.refined.has(row.index)||!needsDeep(row,this.header.preset))continue;
                const enhanced=await this.analyze(this.plies[row.index],'deep',signal);
                signal.throwIfAborted();
                // A timed-out refinement must not replace an already supported decision.
                const chosen=enhanced.confirmed||(!row.confirmed&&enhanced.depth>=row.depth)?enhanced:row;
                const rows=this.state.rows.map(item=>item.index===row.index?chosen:item);
                const deepDone=[...this.refined,row.index];
                await this.save?.(chosen,{...this.state,rows,deepDone});
                this.refined.add(row.index);
                this.patch({rows,deepDone});
            }
            const last=this.plies.at(-1);
            if(last&&!last.terminal&&!this.state.final){
                const ctx=await reviewContext(last.after,this.id,this.plies.length);
                const final=await this.search(last.after,ctx,this.header.preset,'scan',signal);
                signal.throwIfAborted();
                this.patch({final:evidencePacket(final,last.move.lan)});
            }
            signal.throwIfAborted();
            await this.save?.(null,{...this.state,state:'complete'});
            this.patch({state:'complete'});
        }catch(error){
            if(!signal.aborted)this.patch({state:'error',error:error instanceof Error?error.message:'Revisione non riuscita.'});
        }finally{
            this.active=null;
            // Notify again after cleanup so Resume cannot race an outstanding checkpoint write.
            this.patch({});
        }
    }
    get busy(){return this.active!==null;}
    private async search(position:Ply['position'],context:ContextRef,preset:Preset,stage:ReviewRow['stage'],
        signal:AbortSignal,move?:string,progress?:(delivery:Delivery)=>void){
        signal.throwIfAborted();
        const settings=PRESETS[preset];
        const req:SearchRequest={
            schema_version:1,request_id:crypto.randomUUID(),context,position,profile:this.header.engine,
            budget:{max_time_ms:stage==='scan'?settings.time:settings.deepTime,
                max_depth:stage==='scan'?settings.scan:settings.deep,max_nodes:null},
            multipv:move?1:settings.multipv,searchmoves_uci:move?[move]:null,
            purpose:stage==='scan'?'review':'review_deep',
        };
        const ticket=this.scheduler.submit(req,progress);
        signal.addEventListener('abort',ticket.cancel,{once:true});
        try{return await ticket.completed;}
        finally{signal.removeEventListener('abort',ticket.cancel);}
    }
    private async analyze(ply:Ply,stage:ReviewRow['stage'],signal:AbortSignal):Promise<ReviewRow>{
        const context=await reviewContext(ply.position,this.id,ply.index);
        const bestDepths=new Map<number,Delivery>();
        const playedDepths=new Map<number,Delivery>();
        const collect=(map:Map<number,Delivery>)=>(d:Delivery)=>{
            const first=d.analysis.lines[0];
            if(d.analysis.multipv_complete&&first&&first.score.kind!=='terminal'&&first.score.bound==='exact'){
                map.set(first.depth,d);
            }
        };
        let best=await this.search(ply.position,context,this.header.preset,stage,signal,undefined,collect(bestDepths));
        let played:Delivery|null=null;
        // If MultiPV already contains the played move at the same completed depth, it supplies its score.
        const actual=best.analysis.lines.find(line=>line.root_move_uci===ply.move.lan);
        if(!ply.forced){
            if(actual&&best.analysis.multipv_complete&&actual.score.kind!=='terminal'&&actual.score.bound==='exact'&&
                best.analysis.lines[0]?.score.kind!=='terminal'&&best.analysis.lines[0]?.score.bound==='exact'){
                const snapshot:Snapshot={...best.analysis,multipv_requested:1,lines:[{...actual,rank:1}],bestmove:actual.root_move_uci,ponder:null};
                played={...best,analysis:snapshot};
            }else{
                signal.throwIfAborted();
                played=await this.search(ply.position,context,this.header.preset,stage,signal,ply.move.lan,collect(playedDepths));
                const common=[...bestDepths.keys()].filter(depth=>playedDepths.has(depth)).sort((a,b)=>b-a)[0];
                if(common!==undefined){
                    best=bestDepths.get(common)!;
                    played=playedDepths.get(common)!;
                }
            }
        }
        const result=classify(ply,best,played,stage,this.header.preset);
        return {...result,best:{...evidencePacket(best),position:ply.position},played:played?{...evidencePacket(played),position:ply.position}:null};
    }
}

export async function coachReviewPayload(header:ReviewHeader,id:string,ply:Ply,row:ReviewRow,
    after:EvidencePacket|null,revision:number){
    const parentContext={...row.best.context,session_id:id+':coach',revision};
    const context={...await reviewContext(ply.after,id+':coach',ply.index+1),revision};
    const parent={...row.best,context:parentContext};
    const compared=row.played?{...row.played,context:parentContext}:null;
    const comparison=compared&&row.confirmed&&row.loss!==null?{
        state:'consolidated' as const,label:row.grade,loss_cp:row.loss,before:parent.alternatives[0]?.score??null,
        played:compared.alternatives[0]?.score??null,after:after?.alternatives[0]?.score??ply.terminal,
        depth:row.depth,reason:'Revisione comparabile',evidence_ids:[parent.engine.source_request_id,compared.engine.source_request_id],
    }:null;
    const packet=after?{...after,context,played_move_uci:ply.move.lan,comparison}:{
        ...parent,context,position:ply.after,played_move_uci:ply.move.lan,alternatives:[],comparison,
        engine:{...parent.engine,source_context:context,profile:header.engine},
        quality:{...parent.quality,multipv_complete:false,stop_reason:'running' as const},
    };
    return {packet,parent,compared};
}
