import {curriculum, exercises, projectAttempt, type Attempt, type Lesson, type Outcome} from './model.ts';

export const DAY=86_400_000;
export type Level=1|2|3;
export type Skill={id:string;attempts:number;correct:number;wrong:number;hints:number;autonomous:number;
    assisted:number;revealed:number;last:number;due:number;streak:number;difficulty:number;observations:number;distinct:number;autonomousDay:number;autonomousPositions:number};
export type Summary=ReturnType<typeof summarize>;
type Observation={category:string;count:number};
export function summarize(attempts:readonly Attempt[],now:number,observations:readonly Observation[]=[]){
    const skills=new Map<string,Skill>();
    const seen=new Set<string>();
    const solved=new Set<string>();
    const byExercise=new Map<string,number>();
    const distinct=new Map<string,Set<string>>();
    const independent=new Map<string,Set<string>>();
    const history:{at:number;result:Outcome}[]=[];
    for(const attempt of [...attempts].sort((a,b)=>a.updated-b.updated||a.id.localeCompare(b.id))){
        if(seen.has(attempt.id))continue;
        seen.add(attempt.id);
        const exercise=attempt.custom??exercises.get(attempt.exercise);
        if(!exercise)continue;
        const end=projectAttempt(exercise,attempt.actions);
        if(end.phase==='attempt'||end.phase==='continuation')continue;
        const skill=skills.get(exercise.concept)??{id:exercise.concept,attempts:0,correct:0,wrong:0,hints:0,
            autonomous:0,assisted:0,revealed:0,last:0,due:0,streak:0,difficulty:exercise.difficulty,observations:0,distinct:0,autonomousDay:-1,autonomousPositions:0};
        skill.attempts++;
        skill.wrong+=end.wrong;
        skill.hints+=end.hints;
        if(end.phase==='autonomous'||end.phase==='assisted'){
            solved.add(exercise.id);
            skill.correct++;
        }
        if(end.phase==='autonomous'){
            skill.autonomous++;
            const unique=independent.get(exercise.concept)??new Set<string>();
            unique.add(exercise.root+' '+exercise.history.join(' '));
            independent.set(exercise.concept,unique);
            skill.autonomousPositions=unique.size;
        }
        if(end.phase==='assisted')skill.assisted++;
        if(end.phase==='revealed')skill.revealed++;
        const day=Math.floor(attempt.updated/DAY);
        const spaced=end.phase==='autonomous'&&day>skill.autonomousDay;
        if(spaced){skill.streak++;skill.autonomousDay=day;}
        else if(end.phase!=='autonomous')skill.streak=0;
        if(end.phase==='autonomous'||end.phase==='assisted'){
            const seenPositions=distinct.get(exercise.concept)??new Set<string>();
            seenPositions.add(exercise.root+' '+exercise.history.join(' '));
            distinct.set(exercise.concept,seenPositions);
            skill.distinct=seenPositions.size;
        }
        const baseInterval=skill.streak?[1,3,7,14,30,60][Math.min(5,skill.streak-1)]:1;
        const interval=skill.difficulty===3?Math.ceil(baseInterval*.75):baseInterval;
        skill.last=attempt.updated;
        if(spaced||end.phase!=='autonomous'||!skill.due)skill.due=attempt.updated+interval*DAY;
        skill.difficulty=exercise.difficulty;
        skills.set(exercise.concept,skill);
        byExercise.set(exercise.id,attempt.updated);
        history.push({at:attempt.updated,result:end.phase});
    }
    for(const {id,difficulty} of curriculum.concepts){
        const concept=id==='mate'?'missed_mate_in_one':id==='protect'?'capture_after_error':'';
        const count=observations.find(item=>item.category===concept)?.count??0;
        const skill=skills.get(id);
        if(skill)skill.observations=count;
        else if(count)skills.set(id,{id,attempts:0,correct:0,wrong:0,hints:0,autonomous:0,assisted:0,revealed:0,
            last:0,due:0,streak:0,difficulty,observations:count,distinct:0,autonomousDay:-1,autonomousPositions:0});
    }
    const completed=curriculum.concepts.filter(lesson=>lesson.exercises.length>0&&lesson.exercises.every(id=>solved.has(id)));
    const states=new Map(curriculum.concepts.map(lesson=>{
        const s=skills.get(lesson.id);
        return [lesson.id,!s?.attempts?'Non valutato':s.due<=now?'Da ripassare':s.streak>=3&&s.autonomousPositions>=2?'Consolidato':
            s.attempts>=2&&s.autonomous<s.attempts/2?'Da consolidare':'In apprendimento'];
    }));
    return {skills,states,history,byExercise,completed,solved,now};
}

export function adaptiveCeiling(summary:Summary,level:Level):Level{
    const recent=summary.history.slice(-6);
    if(recent.length<4)return level;
    const independent=recent.filter(item=>item.result==='autonomous').length;
    if(independent<=1)return Math.max(1,level-1) as Level;
    if(independent>=4)return Math.min(3,level+1) as Level;
    return level;
}

export function recommendations(summary:Summary,level:Level,limit=4,excluded:ReadonlySet<string>=new Set()){
    const ceiling=adaptiveCeiling(summary,level);
    const eligible=curriculum.concepts.filter(lesson=>lesson.exercises.length&&lesson.difficulty<=ceiling&&
        lesson.requires.every(id=>(summary.skills.get(id)?.autonomousPositions??0)>=2)&&
        lesson.exercises.some(id=>!excluded.has(id)));
    const priority=(lesson:Lesson)=>{
        const s=summary.skills.get(lesson.id);
        if(!s?.attempts)return s&&s.observations>=3?3:2;
        if(s.due<=summary.now)return 5;
        if(s.attempts>=2&&s.autonomous<s.attempts/2)return 4;
        return s.streak>=3?0:1;
    };
    return eligible.sort((a,b)=>priority(b)-priority(a)||(summary.skills.get(a.id)?.last??0)-(summary.skills.get(b.id)?.last??0))
        .slice(0,limit).map(lesson=>({
            lesson,exercise:[...lesson.exercises].filter(id=>!excluded.has(id))
                .sort((a,b)=>(summary.byExercise.get(a)??0)-(summary.byExercise.get(b)??0))[0],
        }));
}

export function plan(summary:Summary,level:Level,minutes:number){
    const budget=Number.isFinite(minutes)?Math.min(120,Math.max(5,Math.floor(minutes))):10;
    let left=budget-1;
    const used=new Set<string>();
    const blocks:{id:string;kind:string;minutes:number}[]=[];
    while(left>=2){
        const next=recommendations(summary,level,1,used)[0];
        if(!next)break;
        used.add(next.exercise);
        const time=Math.min(left,1+next.lesson.difficulty);
        blocks.push({id:next.exercise,kind:summary.states.get(next.lesson.id)==='Da ripassare'?'Ripasso':
            summary.byExercise.has(next.exercise)?'Applicazione':'Lezione ed esercizio',minutes:time});
        left-=time;
    }
    return {budget,blocks,total:budget-left,summaryMinutes:1,general:summary.history.length<5};
}

export function diagnosticLevel(results:readonly Outcome[]):Level{
    // Progressive ladder, advances only after observing at least two autonomous results in the current band.
    let reached:Level=1;
    for(let i=0;i<results.length;i+=2){
        if(results.slice(i,i+2).length<2||!results.slice(i,i+2).every(result=>result==='autonomous'))break;
        reached=Math.min(3,reached+1) as Level;
    }
    return reached;
}
