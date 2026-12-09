import test from 'node:test';
import assert from 'node:assert/strict';
import { longStudy } from './long-study.ts';
import { importPgn,exportPgn } from '../../apps/web/src/domain/pgn.ts';
import { GameSession } from '../../apps/web/src/domain/game.ts';
test('600-ply legal game: checkpoint jumps preserve complete FEN/context and round-trip',()=>{
 const g=longStudy(),path=g.path(),tip=g.node().id,restored=GameSession.fromStudy(g.serialize());
 for(const index of [0,598,31,499,100,599,33,250]){g.navigate(path[index].id);restored.navigate(path[index].id);assert.equal(g.node().fen,path[index].fen);assert.deepEqual(restored.context(),g.context());}
 g.last();assert.equal(g.node().id,tip);assert.equal(g.status().terminal,false);
 const pgn=exportPgn(g),again=importPgn(pgn);assert.equal(again.path().length,600);assert.equal(again.node().fen,g.node().fen);
});
