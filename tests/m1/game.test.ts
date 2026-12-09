import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess,DEFAULT_POSITION } from 'chess.js';
import {GameSession} from '../../apps/web/src/domain/game.ts';
import {canonicalFen,validateFen,positionKey} from '../../apps/web/src/domain/position.ts';
import {importPgn,exportPgn} from '../../apps/web/src/domain/pgn.ts';

const sequence=(g:GameSession,moves:string[])=>{for(const move of moves)g.play(move);return g;};
const cycle=['Nf3','Nf6','Ng1','Ng8'];
test('initial position has correct kings, queens, rights, turn and twenty legal moves',()=>{
 const g=new GameSession();assert.equal(g.node().fen,DEFAULT_POSITION);assert.equal(g.legalMoves().length,20);
 for(const [square,role,color] of [['d1','q','w'],['e1','k','w'],['d8','q','b'],['e8','k','b']] as const){assert.equal(g.piece(square)?.type,role);assert.equal(g.piece(square)?.color,color);}
});
test('illegal moves are atomic and preserve revision, FEN and tree',()=>{
 const g=new GameSession(),before=g.serialize(),rev=g.getSnapshot().revision;
 for(const move of ['e2e5','a1a8','Ke2','invalid'])assert.throws(()=>g.play(move));
 assert.deepEqual(g.serialize(),before);assert.equal(g.getSnapshot().revision,rev);
});
test('turns, captures, UCI, SAN and halfmove reset derive from actual moves',()=>{
 const g=sequence(new GameSession(),['e2e4','d5','exd5']);assert.equal(g.turn(),'b');assert.equal(g.node().san,'exd5');assert.equal(g.node().fen.split(' ')[4],'0');assert.equal(g.piece('d5')?.color,'w');assert.equal(g.piece('e4'),undefined);
});
test('short and long castling update both pieces',()=>{
 for(const [san,king,rook] of [['O-O','g1','f1'],['O-O-O','c1','d1']] as const){const g=new GameSession('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',false);g.play(san);assert.equal(g.piece(king)?.type,'k');assert.equal(g.piece(rook)?.type,'r');assert.equal(g.node().fen.split(' ')[2],'kq');}
});
test('castling through check and with missing rook is rejected',()=>{
 const g=new GameSession('5rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1',false);assert.throws(()=>g.play('O-O'));
 assert.throws(()=>validateFen('4k3/8/8/8/8/8/8/4K3 w K - 0 1'));
});
test('en passant removes the correct pawn and restores exactly through navigation',()=>{
 const g=sequence(new GameSession(),['e4','a6','e5','d5']),before=g.node().id,fen=g.node().fen;
 assert.equal(fen.split(' ')[3],'d6');g.play('exd6');assert.equal(g.piece('d5'),undefined);assert.equal(g.piece('d6')?.color,'w');g.navigate(before);assert.equal(g.node().fen,fen);assert.ok(g.legalMoves().some(m=>m.from==='e5'&&m.to==='d6'));
});
test('en passant exposing the king is illegal; repetition ignores its unusable target',()=>{
 const g=new GameSession('k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 2',false);assert.throws(()=>g.play('exd6'));assert.equal(g.node().repetition.split(' ')[3],'-');
});
for(const role of ['q','r','b','n'])test('explicit promotion to '+role,()=>{
 const g=new GameSession('7k/P7/8/8/8/8/8/7K w - - 0 1',false);assert.throws(()=>g.play({from:'a7',to:'a8'}));g.play({from:'a7',to:'a8',promotion:role});assert.equal(g.piece('a8')?.type,role);
});
test('checkmate takes precedence over the 75-move threshold',()=>{
 const g=new GameSession('7k/8/5KQ1/8/8/8/8/8 w - - 149 80',false);g.play('Qg7#');assert.equal(g.status().result,'1-0');assert.equal(g.status().reason,'Scacco matto');assert.throws(()=>g.play('Kh7'));
});
test('stalemate and insufficient material are automatic, not claimable',()=>{
 const stale=new GameSession('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',false);assert.equal(stale.status().reason,'Stallo');
 for(const fen of ['7k/8/8/8/8/8/8/K7 w - - 0 1','7k/8/8/8/8/8/8/KN6 w - - 0 1','7k/8/8/8/8/8/8/KB6 w - - 0 1']){const g=new GameSession(fen,false);assert.equal(g.status().reason,'Materiale insufficiente');assert.equal(g.legalMoves().length,0);}
});
test('third repetition is claimable and allows continuation until the fifth',()=>{
 const g=new GameSession();sequence(g,[...cycle,...cycle]);assert.equal(g.status().terminal,false);assert.ok(g.status().claimable.includes('threefold'));assert.equal(g.status().occurrences,3);
 sequence(g,[...cycle,...cycle]);assert.equal(g.status().occurrences,5);assert.equal(g.status().terminal,true);assert.match(g.status().reason,/Quinta/);assert.throws(()=>g.play('Nf3'));
});
test('claiming prospective third repetition does not execute the announced move',()=>{
 const g=sequence(new GameSession(),[...cycle,'Nf3','Nf6','Ng1']);const before=g.node().fen;
 assert.ok(g.claimOptions().some(x=>x.reason==='threefold'&&x.intended==='f6g8'));
 g.claimDraw({reason:'threefold',intended:'f6g8'});assert.equal(g.node().fen,before);assert.equal(g.status().terminal,true);assert.equal(g.status().result,'1/2-1/2');
});
test('false draw claim is rejected atomically',()=>{
 const g=new GameSession(),before=g.node().fen;assert.throws(()=>g.claimDraw({reason:'threefold'}));assert.equal(g.node().fen,before);assert.equal(g.status().terminal,false);
});
test('50 moves require a claim; 75 moves are automatic',()=>{
 const g=new GameSession('7k/8/8/8/8/8/R7/K7 w - - 99 50',false);
 assert.ok(g.claimOptions().some(x=>x.reason==='fifty'&&x.intended==='a2a3'));g.play('Ra3');assert.equal(g.status().terminal,false);assert.ok(g.status().claimable.includes('fifty'));g.play('Kh7');
 const auto=new GameSession('7k/8/8/8/8/8/R7/K7 w - - 150 80',false);assert.equal(auto.status().terminal,true);assert.match(auto.status().reason,/75/);
});
test('navigation preserves live endpoint, context, rights, counters and revisions',async()=>{
 const g=sequence(new GameSession(),['e4','e5','Nf3','Nc6','Bb5','a6']),last=g.getSnapshot().live,fen=g.node().fen,context=g.context();
 const rev=g.getSnapshot().revision;g.first();assert.equal(g.getSnapshot().live,last);assert.equal(g.node().fen,DEFAULT_POSITION);g.next();assert.equal(g.node().fen.split(' ')[3],'e3');
 g.last();assert.equal(g.node().fen,fen);assert.deepEqual(g.context(),context);assert.ok(g.getSnapshot().revision>rev);
 assert.equal((await g.identity()).position_key,await positionKey(context));
});
test('undo changes the current endpoint but preserves the previous continuation',()=>{
 const g=sequence(new GameSession(),['e4','e5']),tip=g.getSnapshot().live;g.undo();assert.equal(g.node().san,'e4');assert.notEqual(g.getSnapshot().live,tip);assert.ok(g.node().children.includes(tip));g.next();assert.equal(g.node().id,tip);assert.notEqual(g.getSnapshot().live,tip);
});
test('playing from historical position creates a branch; navigation alone does not',()=>{
 const g=sequence(new GameSession(),['e4','e5']);const old=g.getSnapshot().live,size=g.size;
 g.first();assert.equal(g.size,size);g.play('d4');const branch=g.node().id;assert.equal(g.node('root').children.length,2);g.navigate(old);assert.equal(g.getSnapshot().live,branch);assert.equal(g.node().san,'e5');g.last();assert.equal(g.node().san,'d4');
});
test('repetition counts stay branch-local',()=>{
 const g=sequence(new GameSession(),[...cycle,...cycle]);g.first();g.play('e4');assert.equal(g.node().occurrences,1);assert.equal(g.status().claimable.length,0);
});
test('FEN validation rejects illegal state without claiming full historical reachability',()=>{
 for(const fen of ['bad','8/8/8/8/8/8/8/8 w - - 0 1','8/8/8/8/8/8/k7/K7 w - - 0 1','4k3/8/8/8/8/8/8/4R1K1 w - - 0 1','7k/8/8/3p4/8/8/8/K7 w - d6 1 4'])assert.throws(()=>validateFen(fen));
});
test('position hash separates identical FENs reached with different history',async()=>{
 const a=sequence(new GameSession(),cycle),b=new GameSession(a.node().fen,false);
 assert.equal(a.node().fen,b.node().fen);assert.notEqual((await a.identity()).position_key,(await b.identity()).position_key);
});
test('PGN nested variations, comments, NAGs, headers and manual arrows round-trip',()=>{
 const source='[Event "Studio"]\n[White "Bianco"]\n[Black "Nero"]\n[Result "*"]\n\n{Radice} 1.e4! {Centro [%cal Ge2e4]} (1.d4 $2 d5 (1...Nf6) 2.c4) e5 2.Nf3 Nc6 *';
 const a=importPgn(source),text=exportPgn(a),b=importPgn(text);
 assert.equal(b.size,a.size);assert.deepEqual(b.headers,a.headers);assert.deepEqual(b.path().map(n=>n.san),a.path().map(n=>n.san));assert.equal(b.node('root').children.length,2);
 const rootChild=b.node(b.node('root').children[0]);assert.deepEqual(rootChild.nags,[1]);assert.equal(rootChild.shapes[0].dest,'e4');assert.match(rootChild.comment,/Centro/);
});
test('export is pure: it never changes revision, view or live position',()=>{
 const g=sequence(new GameSession(),['e4','e5','Nf3']);g.first();const snapshot=g.getSnapshot();exportPgn(g);assert.equal(g.getSnapshot(),snapshot);
});
test('current-line export stops at undone endpoint; study export preserves the future',()=>{
 const g=sequence(new GameSession(),['e4','e5','Nf3']);g.undo();assert.equal(importPgn(exportPgn(g,'current')).path().length,2);assert.equal(importPgn(exportPgn(g,'study')).path().length,3);
});
test('custom starting FEN and unknown preceding history round-trip',()=>{
 const g=new GameSession('7k/8/8/8/8/8/R7/K7 b - - 17 35',false);g.play('Kg7');
 const b=importPgn(exportPgn(g));assert.equal(b.getSnapshot().rootFen,g.getSnapshot().rootFen);assert.equal(b.getSnapshot().historyComplete,false);assert.equal(b.node().fen,g.node().fen);assert.match(exportPgn(g),/35\.\.\./);
 const initialUnknown=importPgn(exportPgn(new GameSession(DEFAULT_POSITION,false)));assert.equal(initialUnknown.getSnapshot().historyComplete,false);
});
test('non-forced imported result is preserved as a declaration; continuation is a study',()=>{
 const g=importPgn('[Result "1-0"]\n1.e4 e5 1-0');assert.equal(g.status().result,'1-0');assert.equal(g.status().terminal,false);g.play('Nf3');assert.equal(g.status().result,'*');
});
test('PGN errors are explicit, bounded and never partially replace an existing session',()=>{
 for(const pgn of ['', '1.e5 *','1.e4 ( ) *','1.e4 (1.d4 *','[Result "1-0"]\n1.e4 0-1','1.e4 * 1...e5','1.e4 {unclosed','[Variant "Atomic"] *','[SetUp "1"] *','1.e4 $999 *','1.e4 [Event "second"] *','1.e4 (1.d4 1/2-1/2) *','x'.repeat(1_000_001)])assert.throws(()=>importPgn(pgn));
});
test('semicolon comments containing braces preserve their text',()=>{
 const a=importPgn('1.e4 ; note {braces}\ne5 *'),b=importPgn(exportPgn(a));assert.equal(b.path()[0].comment,a.path()[0].comment);
});
test('serialized worker result restores branches and full position context',()=>{
 const a=sequence(new GameSession(),['e4','e5']);a.first();a.play('d4');const b=GameSession.fromStudy(a.serialize());assert.equal(b.node().fen,a.node().fen);assert.deepEqual(b.context(),a.context());assert.equal(b.node('root').children.length,2);
});

test('prospective 50-move claim is made before the announced mating move',()=>{
 const g=new GameSession('7k/8/5KQ1/8/8/8/8/8 w - - 99 50',false);
 assert.ok(g.claimOptions().some(x=>x.reason==='fifty'&&x.intended==='g6g7'));
 g.claimDraw({reason:'fifty',intended:'g6g7'});assert.equal(g.status().result,'1/2-1/2');
});

test('manual arrows and circles on the initial position survive PGN round-trip',()=>{
 const g=new GameSession();g.annotate('root',{shapes:[{orig:'e2',dest:'e4',brush:'green'},{orig:'d4',brush:'red'}]});
 const text=exportPgn(g),b=importPgn(text);assert.match(text,/%cal Ge2e4/);assert.deepEqual(b.node('root').shapes,g.node('root').shapes);
});

test('public nodes, cached status and notation cannot mutate authoritative state',()=>{
 const g=new GameSession();g.play('e4');g.annotate(g.node().id,{shapes:[{orig:'e2',dest:'e4',brush:'green'}],nags:[1]});
 const before=g.serialize();
 assert.throws(()=>{(g.node().children as string[]).push('invalid');});
 assert.throws(()=>{(g.node().shapes[0] as {orig:string}).orig='a1';});
 assert.throws(()=>{(g.status() as {terminal:boolean}).terminal=true;});
 assert.throws(()=>{(g.line() as unknown[]).pop();});
 assert.deepEqual(g.serialize(),before);assert.equal(g.legalMoves().length,20);
 const dto=g.serialize();dto.nodes=[];assert.equal(g.size,2);
});
test('session identity separates identical games and captures revision before hashing',async()=>{
 const a=new GameSession(),b=new GameSession();const pending=a.identity();a.play('e4');
 const old=await pending,other=await b.identity(),current=await a.identity();
 assert.notEqual(old.session_id,other.session_id);assert.equal(old.position_key,other.position_key);
 assert.equal(old.revision,0);assert.equal(old.node_id,'root');assert.equal(current.revision,1);
 assert.equal(old.session_id,current.session_id);assert.notEqual(old.position_key,current.position_key);
});
test('subscription cleanup is idempotent and detached listeners receive no update',()=>{
 const game=new GameSession();let calls=0;const listener=()=>calls++;const off=game.subscribe(listener);
 game.play('e4');assert.equal(calls,1);off();off();game.play('e5');assert.equal(calls,1);
});
