"""Versioned synthetic positions with reference results independent of the coach."""
import json
from collections import Counter
from pathlib import Path

import chess
import pytest

from tests.m3.test_coach import fixture
from chess_coach.evidence import EvidencePacket
from chess_coach.understanding import understand

CORPUS = json.loads((Path(__file__).parent/'fixtures/corpus-v1.json').read_text())
CASES = CORPUS['cases']


def packet(case):
    return EvidencePacket.model_validate(fixture(case['root_fen'], case['history']))


@pytest.mark.parametrize('case', CASES, ids=[case['id'] for case in CASES])
def test_reference_position(case):
    evidence = understand(packet(case))
    expected = case['expected']
    categories = Counter(item.category for item in evidence)
    actual = {kind: sorted(item.moves[0] for item in evidence if item.category == kind and item.moves)
              for kind in ('capture', 'castling', 'mate_in_one')}
    assert actual == dict(zip(actual, (expected['captures'], expected['castles'], expected['mates'])))
    assert bool(categories['terminal']) == bool(expected['terminal'])
    assert categories['check'] == int(expected['check'] and not expected['terminal'])
    for kind in expected['required']:
        assert categories[kind], kind
    for kind in expected['forbidden']:
        assert not categories[kind], kind
    if expected['mobility'] is not None:
        mobility = next(item for item in evidence if item.category == 'mobility')
        assert f"{expected['mobility']} mosse legali" in mobility.text
        material = next(item for item in evidence if item.category == 'material')
        assert f"{expected['material_white']:+d} punti" in material.text
    board = chess.Board(packet(case).position.fen)
    for item in evidence:
        variation = board.copy(stack=False)
        for san, uci in zip(item.san, item.moves, strict=bool(item.moves)):
            move = chess.Move.from_uci(uci)
            assert move in variation.legal_moves
            assert san == variation.san(move)
            variation.push(move)


def test_corpus_has_distinct_positions_and_all_groups():
    positions = [packet(case).position.fen for case in CASES]
    assert len(set(positions)) == len(positions) >= 120
    assert {case['category'] for case in CASES} == {
        'apertura','mediogioco','finale','tattica','strategia','equilibrio','terminali','ingannevole',
    }


def test_geometric_fork_can_be_neutralized_by_capture():
    case = next(case for case in CASES if case['id'] == 'tattica-133')
    evidence = understand(packet(case))
    first, response = case['reference_variations'][0]
    fork = next(item for item in evidence if item.category == 'fork' and item.moves == (first,))
    assert fork.certainty == 'geometry'
    board = chess.Board(case['root_fen'])
    board.push_uci(first)
    assert board.is_capture(chess.Move.from_uci(response))
    board.push_uci(response)
    assert board.piece_at(chess.E5) == chess.Piece(chess.PAWN, chess.BLACK)


def test_stockfish_reference_variations_are_legal_on_the_same_position():
    path=Path(__file__).resolve().parents[2]/'benchmarks/reports/m3-1/stockfish.json'
    reference=json.loads(path.read_text())
    index={case['id']:case for case in CASES}
    for result in reference['results']:
        case=index[result['case']]
        board=chess.Board(case['root_fen'])
        for move in case['history']:
            board.push_uci(move)
        for key in ('best','constrained'):
            if key not in result:
                continue
            replay=board.copy()
            line=result[key]
            for uci,san in zip(line['uci'],line['san'],strict=True):
                move=chess.Move.from_uci(uci)
                assert move in replay.legal_moves
                assert replay.san(move)==san
                replay.push(move)
