import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInfo, validatePv } from '../../apps/web/src/m0/uci.ts';

test('parses CP zero, MultiPV and lowerbound without treating zero as absent', () => {
  const info = parseInfo('info depth 15 seldepth 20 multipv 3 score cp 0 lowerbound nodes 1234 nps 4000 time 300 pv e2e4 e7e5');
  assert.equal(info?.depth, 15); assert.equal(info?.multipv, 3);
  assert.deepEqual(info?.score, { kind: 'cp', value: 0, pov: 'root_side_to_move', bound: 'lower' });
  assert.equal(info?.nodes, 1234); assert.deepEqual(info?.pv, ['e2e4', 'e7e5']);
});

test('mate is kept separate with its root-side sign and UCI unit', () => {
  const info = parseInfo('info depth 9 score mate -2 upperbound nodes 200 pv e2e4');
  assert.equal(info?.score?.kind, 'mate'); assert.equal(info?.score?.value, -2);
  assert.equal(info?.score?.bound, 'upper');
});

test('does not parse arbitrary NNUE info text as an evaluation', () => {
  assert.equal(parseInfo('info string NNUE evaluation using nn-example.nnue'), null);
  assert.equal(parseInfo('bestmove e2e4'), null);
});

test('rejects PV with illegal move, including a move after checkmate', () => {
  const initial = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  assert.throws(() => validatePv(initial, ['e2e5']));
  const mate = '7k/8/5KQ1/8/8/8/8/8 w - - 0 1';
  assert.equal(validatePv(mate, ['g6g7']).checkmate, true);
  assert.throws(() => validatePv(mate, ['g6g7', 'h8h7']));
});

test('validates underpromotion explicitly', () => {
  const fen = '7k/P7/8/8/8/8/8/7K w - - 0 1';
  assert.match(validatePv(fen, ['a7a8n']).final_fen, /^N6k/);
});
