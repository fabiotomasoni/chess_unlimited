from dataclasses import replace
import json
import sys
from pathlib import Path

import chess
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "apps/backend/src"))

from chess_coach.app import app
from chess_coach.coach import CoachRequest, prompt_for, rank
from chess_coach.evidence import EvidencePacket
from chess_coach.learning_proof import load_board, prove
from chess_coach.understanding import understand
from tests.m3.test_coach import fixture


def test_opposition_catalogued_legal_geometry_and_rook_countercapture():
    catalog = json.loads(Path('curriculum/catalog.json').read_text())
    cases = [ex for ex in catalog['exercises'] if ex['goal'] in {'opposition', 'rook-seventh'}]
    expected = [{'d3e4'}, {'d6e5'}, {'c3d4'}, {'a1a7'}, {'a8a2'}, {'h4h7'}]
    assert len(cases) == len(expected)
    for exercise, solutions in zip(cases, expected):
        assert set(prove(load_board(exercise['root']), exercise['goal'])) == solutions
    # On a7 the rook could be captured by the black king at b8.
    assert not prove(chess.Board('1k6/8/8/8/8/8/8/R5K1 w - - 0 1'), 'rook-seventh')


def test_square_question_promotes_the_matching_evidence():
    packet = EvidencePacket.model_validate(fixture())
    items = understand(packet)
    # Select two ordinary observations with different squares and the same category.
    a = next(item for item in items if item.category == 'activity' and item.squares)
    b = replace(a, id='a'*24, squares=('a8',))
    assert rank([a, b], 'Che cosa c’è in a8?')[0] == b
    assert rank([a, b], 'Che cosa c’è in a80?')[0] == a


def test_gemma_prompt_has_compatible_concepts_and_bounded_automatic_budget():
    request = CoachRequest(packet=fixture())
    prompt, allowed, budget, _ = prompt_for(request, rank(understand(request.packet), ''), [])
    data = json.loads(prompt.split('Dati: ', 1)[1])
    assert budget == 192
    for item in data['evidence']:
        assert item['id'] in allowed and 'observe' in item['concepts']
        if item['category'] == 'played':
            assert item['concepts'] == ['observe']


def test_local_asgi_hides_openapi_and_rejects_cross_origin_mutation():
    with TestClient(app, base_url='http://localhost') as client:
        assert client.get('/openapi.json').status_code == 404
        response = client.put('/api/v1/coach/preferences', json={'level': 'beginner', 'remember': True},
                              headers={'origin': 'https://untrusted.invalid'})
        assert response.status_code == 403
