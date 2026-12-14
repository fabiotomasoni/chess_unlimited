import assert from 'node:assert/strict';
import test from 'node:test';
import {Chess} from 'chess.js';
import {curriculum,exercises,fromPosition,fromReview,hint,legalInput,outcome,replayExercise,solution,type Attempt,type Outcome} from '../../apps/web/src/features/learning/model.ts';
import {adaptiveCeiling,DAY,diagnosticLevel,plan,recommendations,summarize,type Level} from '../../apps/web/src/features/learning/adaptive.ts';
import {GameSession} from '../../apps/web/src/domain/game.ts';
import type {ReviewRow} from '../../apps/web/src/features/review/model.ts';

test('catalog preserves 159 unique usable positions and every supplied legal defense/solution',()=>{
    assert.equal(curriculum.concepts.length,33);
    assert.equal(curriculum.exercises.length,159);
    const placements=new Set();
    for(const exercise of exercises.values()){
        const board=replayExercise(exercise);
        assert(!board.isGameOver());
        assert(!placements.has(board.fen().split(' ')[0]));
        placements.add(board.fen().split(' ')[0]);
        for(const [move,replies] of Object.entries(exercise.proof)){
            const after=new Chess(board.fen({forceEnpassantSquare:true}));
            assert(legalInput(after,move));
            after.move(legalInput(after,move)!);
            if(exercise.goal==='mate')assert(after.isCheckmate());
            if(exercise.goal==='mate-two'&&Object.keys(replies).length){
                assert.deepEqual(Object.keys(replies).sort(),after.moves({verbose:true}).map(m=>m.lan).sort());
                for(const [reply,mates] of Object.entries(replies)){
                    const branch=new Chess(after.fen({forceEnpassantSquare:true}));
                    branch.move(legalInput(branch,reply)!);
                    const all=branch.moves({verbose:true}).filter(m=>m.san.endsWith('#')).map(m=>m.lan).sort();
                    assert.deepEqual(mates,all);
                }
            }
            assert.equal(outcome(exercise,[{kind:'move',uci:move}]).phase,
                Object.keys(replies).length?'continuation':'autonomous');
        }
    }
});

test('accepts alternative mates and all promotions, and never upgrades a result after a reveal',()=>{
    const promotion=curriculum.exercises.find(item=>item.goal==='promote')!;
    assert(new Set(Object.keys(promotion.proof).map(uci=>uci.at(-1))).size===4);
    const mate=curriculum.exercises.find(item=>item.goal==='mate'&&Object.keys(item.proof).length>1)!;
    for(const uci of Object.keys(mate.proof))assert.equal(outcome(mate,[{kind:'move',uci}]).phase,'autonomous');
    const uci=Object.keys(mate.proof)[0];
    const after=outcome(mate,[{kind:'hint'},{kind:'move',uci}]);
    assert.equal(after.phase,'assisted');
    const exposed=outcome(mate,[{kind:'preview'},{kind:'move',uci}]);
    assert.equal(exposed.phase,'assisted');
    assert.equal(exposed.hints,0);
    assert.equal(outcome(mate,[{kind:'leave'}]).phase,'abandoned');
    assert.throws(()=>outcome(mate,[{kind:'hint'},{kind:'hint'},{kind:'hint'},{kind:'hint'},{kind:'move',uci}]),/ATTEMPT_CLOSED/);
    assert.throws(()=>outcome(mate,[{kind:'move',uci:'a1h8'}]),/ILLEGAL/);
    assert(!hint(mate,outcome(mate,[]),1).includes(uci));
});

test('multi-move exercise requires the actual continuation after a defense',()=>{
    const exercise=curriculum.exercises.find(item=>item.goal==='mate-two')!;
    const {moves}=solution(exercise);
    assert.equal(moves.length,3);
    assert.equal(outcome(exercise,[{kind:'move',uci:moves[0]}]).phase,'continuation');
    assert.equal(outcome(exercise,[{kind:'move',uci:moves[0]},{kind:'move',uci:moves[2]}]).phase,'autonomous');
});

test('review derives exercise only for a supported position and explicit matching color',()=>{
    const root='7k/5Q2/6K1/8/8/8/8/8 w - - 0 1';
    const position=new GameSession(root,false);
    const game={root,history:false,moves:['f7f1'],result:'*' as const,claimed:false};
    const row={best:{position:position.context()},index:0,confirmed:false,opportunity:'Matto in una mossa disponibile con Qf8#'} as ReviewRow;
    const exercise=fromReview(game,row,'w');
    assert(exercise);
    assert.equal(exercise.goal,'mate');
    assert.equal(exercise.origin?.played,'f7f1');
    assert.equal(fromReview(game,row,'b'),null);
    assert.equal(fromReview(game,{...row,opportunity:null},'w'),null);
    assert.equal(position.context().moves_uci.length,0);
    assert.equal(fromPosition('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1',[],'b'),null);
    assert.equal(fromPosition(new Chess().fen(),[],'w'),null);
});
function scenario(name:string,id:string,values:Outcome[]):Attempt[]{
    const exercise=exercises.get(id)!;
    const move=Object.keys(exercise.proof)[0];
    return values.map((value,i)=>({id:name+i,exercise:id,started:i*DAY,updated:i*DAY,actions:
        value==='revealed'?[{kind:'hint'},{kind:'hint'},{kind:'hint'},{kind:'hint'}]:
        value==='assisted'?[{kind:'hint'},{kind:'move',uci:move}]:[{kind:'move',uci:move}]}));
}

test('seven synthetic trajectories preserve prerequisites, evidence thresholds, review intervals and diversity',()=>{
    const ids=['knight','capture','check','mate','king-end'].map(id=>curriculum.concepts.find(item=>item.id===id)!.exercises[0]);
    const cases:[string,Attempt[],Level][]=[
        ['principiante',scenario('a',ids[0],['assisted']),1],
        ['intermedio',ids.slice(0,3).flatMap((id,i)=>scenario('i'+i,id,['autonomous','autonomous'])),2],
        ['tattica',scenario('t',ids[3],['revealed','assisted','assisted']),2],
        ['finali',scenario('f',ids[4],['assisted','revealed']),2],
        ['insufficiente',[],1],
        ['graduale',curriculum.concepts[0].exercises.slice(0,3).flatMap((id,i)=>scenario('g'+i,id,['autonomous']).map(
            attempt=>({...attempt,updated:i*DAY,started:i*DAY}))),2],
        ['aiuto',scenario('h',ids[0],['assisted','assisted','assisted','assisted']),2],
    ];
    for(const [label,attempts,level] of cases){
        const summary=summarize(attempts,5*DAY,[{category:'missed_mate_in_one',count:label==='tattica'?3:0}]);
        const proposed=recommendations(summary,level);
        assert(proposed.length>0);
        assert(proposed.every(item=>item.lesson.difficulty<=adaptiveCeiling(summary,level)&&
            item.lesson.requires.every(id=>(summary.skills.get(id)?.autonomous??0)>=2)));
        const workout=plan(summary,level,10);
        assert(workout.total<=10);
        assert.equal(new Set(workout.blocks.map(item=>item.id)).size,workout.blocks.length);
        if(label==='insufficiente'){assert(workout.general);assert.equal(summary.states.get('mate'),'Non valutato');}
        if(label==='aiuto'){assert.equal(adaptiveCeiling(summary,level),1);assert.equal(summary.skills.get('knight')?.streak,0);assert.equal(summary.states.get('knight'),'Da ripassare');}
        if(label==='graduale'){assert.equal(summary.states.get('knight'),'Consolidato');assert.equal(summary.skills.get('knight')?.due,9*DAY);}
    }
    const intermedio=cases.find(item=>item[0]==='intermedio')!;
    assert.equal(adaptiveCeiling(summarize(intermedio[1],5*DAY),2),3);
    assert.equal(diagnosticLevel(['autonomous','autonomous','autonomous','assisted']),2);
    assert.equal(diagnosticLevel(['autonomous','assisted']),1);
    const [first]=cases[0][1];
    assert.equal(summarize([first,first],0).skills.get('knight')?.attempts,1);
});
