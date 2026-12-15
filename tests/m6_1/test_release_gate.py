import json
from pathlib import Path
import sys

import chess
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'apps/backend/src'))
from chess_coach.coach import CoachError, CoachRequest, compact_prompt, rank, validate_compact_plan
from chess_coach.learning_proof import best_move_references, prove
from chess_coach.understanding import understand
from tests.m3.test_coach import fixture


def test_short_wire_codes_are_local_deduplicated_and_strict():
    request = CoachRequest(packet=fixture())
    prompt, allowed, budget, _, schema, mapping = compact_prompt(request, rank(understand(request.packet), ''), [])
    first = next(iter(mapping))
    assert budget == 72
    assert len(prompt.encode()) + 2048 + budget <= 8192
    assert schema['properties']['p']['items']['enum'] == list(mapping)
    assert len(validate_compact_plan(json.dumps({'p': [first, first]}), allowed, 'beginner', mapping, 3)) == 1
    for raw in ('{"p":[true]}', '{"p":[0]}', '{"p":[]}', '{"p":[1],"text":"invented"}', '{"p":[1],"p":[1]}'):
        with pytest.raises(CoachError):
            validate_compact_plan(raw, allowed, 'beginner', mapping, 3)


def test_best_move_receipt_replays_all_roots_and_accepts_equivalents():
    references = best_move_references()
    assert len(references) == 3
    assert any(len(case['accepted']) == 2 for case in references.values())
    for root, case in references.items():
        board = chess.Board(root)
        assert set(prove(board, 'stockfish-best')) == set(case['accepted']) < {move.uci() for move in board.legal_moves}
    assert prove(chess.Board(), 'stockfish-best') == {}


def test_sacrifice_motif_does_not_imply_compensation():
    from chess_coach.learning_proof import mate_lines

    # Same queen offer and rook capture, with and without the escape square.
    forced_mate = chess.Board('5r1k/6pp/4Q2N/8/8/8/8/K7 w - - 0 1')
    escape_square = chess.Board('5r1k/6p1/4Q2N/8/8/8/8/K7 w - - 0 1')
    offer = chess.Move.from_uci('e6g8')
    assert forced_mate.is_valid() and escape_square.is_valid()
    assert mate_lines(forced_mate, offer) == {'f8g8': ['h6f7']}
    assert mate_lines(escape_square, offer) is None

    squandered_win = chess.Board('4k3/8/3Q4/8/8/8/8/4K3 w - - 0 1')
    assert squandered_win.is_valid()
    squandered_win.push_san('Qe7+')
    squandered_win.push_san('Kxe7')
    assert squandered_win.is_insufficient_material()
