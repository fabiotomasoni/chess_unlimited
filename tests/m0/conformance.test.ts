import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Chess } from 'chess.js';
import { canonicalFen } from '../../apps/web/src/m0/fen.ts';

type Fixture = { id: string; root_fen: string; moves_uci: string[]; fen: string; legal_uci: string[]; check: boolean; checkmate: boolean; stalemate: boolean };
const fixtures: Fixture[] = JSON.parse(fs.readFileSync(new URL('../../benchmarks/conformance.json', import.meta.url), 'utf8'));
assert.equal(fixtures.length, 60);
for (const fixture of fixtures) test('Chess.js/python-chess conformity: ' + fixture.id, () => {
  const board = new Chess(fixture.root_fen);
  for (const move of fixture.moves_uci) board.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
  assert.equal(canonicalFen(board), fixture.fen);
  assert.deepEqual(board.moves({ verbose: true }).map(move => move.from + move.to + (move.promotion ?? '')).sort(), fixture.legal_uci);
  assert.equal(board.isCheck(), fixture.check);
  assert.equal(board.isCheckmate(), fixture.checkmate);
  assert.equal(board.isStalemate(), fixture.stalemate);
});
