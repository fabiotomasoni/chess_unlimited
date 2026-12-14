from pathlib import Path
import sqlite3
import uuid
import sys
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'apps/backend/src'))

import chess
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'apps/backend/src'))
from chess_coach.learning import Generate, Learning, catalog, generate, learning_api, replay
from chess_coach.learning_proof import load_board, prove
from chess_coach.storage import Storage
from chess_coach.review import ReviewRepository

MATE='7k/5Q2/6K1/8/8/8/8/8 w - - 0 1'


@pytest.mark.parametrize('exercise',catalog()['exercises'],ids=lambda item:item['id'])
def test_every_public_exercise_proof_is_recomputed(exercise):
    board=load_board(exercise['root'],exercise['history'])
    independent=prove(board,exercise['goal'],exercise['target'])
    assert independent==exercise['proof']
    assert independent
    for move in independent:
        assert chess.Move.from_uci(move) in board.legal_moves


def test_curriculum_distinct_positions_and_acyclic_requirements():
    specs=catalog()
    assert len(specs['concepts'])==33 and len(specs['exercises'])==159
    assert len({load_board(ex['root'],ex['history']).board_fen() for ex in specs['exercises']})==159
    seen=set()
    for lesson in specs['concepts']:
        assert set(lesson['requires'])<=seen
        assert len(lesson['exercises']) == (3 if lesson['id'] in {'opposition', 'rook-seventh', 'stockfish-best'} else 5)
        seen.add(lesson['id'])


def test_backend_rejects_terminal_ambiguous_illegal_and_original_correct():
    valid=Generate(root=MATE,history=[],color='w',played='f7f1',kind='review')
    exercise=generate(valid)
    assert len(exercise['proof'])>1 and 'f7f1' not in exercise['proof']
    from fastapi import HTTPException
    for change in ({'color':'b'},{'root':chess.STARTING_FEN,'played':None},
        {'played':'f7a8'}, {'history':['f7f8']},
        {'played':next(iter(exercise['proof']))}):
        with pytest.raises(HTTPException) as exc:
            generate(valid.model_copy(update=change))
        assert exc.value.status_code==422


def test_consent_revision_idempotency_resume_isolation_and_delete(tmp_path):
    path=tmp_path/'memory.sqlite3'
    storage=Storage(path)
    storage.configure('advanced',True)
    ReviewRepository(storage).initialize()
    schema=sqlite3.connect(path)
    schema.execute("INSERT INTO game_review(id,header) VALUES ('fixture','{}')")
    schema.commit()
    schema.close()
    app=FastAPI()
    app.include_router(learning_api(storage))
    ex=catalog()['exercises'][0]
    key=str(uuid.uuid4())
    action={'version':1,'exercise':ex['id'],'expected':0,'action':{'kind':'hint'}}
    route='/api/v1/learning'
    prefs={'consent':True,'level':2,'minutes':15}
    with TestClient(app) as client:
        assert client.put(f'{route}/attempts/{key}',json=action).status_code==403
        assert client.put(route+'/preferences',json=prefs).status_code==200
        first=client.put(f'{route}/attempts/{key}',json=action).json()
        assert len(first['actions'])==1
        assert client.put(f'{route}/attempts/{key}',json=action).json()==first
        assert client.get(route).json()['attempts']==[first]
        wrong={**action,'expected':1,'action':{'kind':'move','uci':'a1h8'}}
        assert client.put(f'{route}/attempts/{key}',json=wrong).status_code==422
        finish={**action,'expected':1,'action':{'kind':'move','uci':next(iter(ex['proof']))}}
        assert client.put(f'{route}/attempts/{key}',json=finish).status_code==200
        assert client.put(f'{route}/attempts/{key}',json={**action,'expected':2}).status_code==422
        assert client.put(route+'/preferences',json={**prefs,'consent':False}).json()['attempts']==[]
        assert client.put(f'{route}/attempts/{key}',json=finish).status_code==403
        assert client.put(route+'/preferences',json=prefs).json()['attempts']
        assert client.delete(route).json()['attempts']==[]
        assert client.put(route+'/preferences',json=prefs).json()['attempts']==[]
    with sqlite3.connect(path) as db:
        assert db.execute('SELECT count(*) FROM game_review').fetchone()==(1,)
    assert storage.preferences()['remember']
    assert not any(path.parent.glob('memory.sqlite3-*'))


def test_server_reconstructs_generated_proof_and_has_no_autonomy_after_reveal(tmp_path):
    storage=Storage(tmp_path/'learning.sqlite3')
    app=FastAPI()
    app.include_router(learning_api(storage))
    route='/api/v1/learning'
    proposal={'root':MATE,'history':[],'color':'w','played':'f7f1','kind':'review'}
    with TestClient(app) as client:
        assert client.post(route+'/generate',headers={'origin':'https://untrusted.invalid'},json=proposal).status_code==403
        exercise=client.post(route+'/generate',json=proposal).json()
        assert exercise['origin']['color']=='w'
        client.put(route+'/preferences',json={'consent':True,'level':1,'minutes':10})
        key=str(uuid.uuid4())
        for i in range(4):
            response=client.put(f'{route}/attempts/{key}',json=dict(version=1,exercise=exercise['id'],
                expected=i,action={'kind':'hint'},**({'custom':proposal} if i==0 else {})))
            assert response.status_code==200
        assert replay(exercise,response.json()['actions'])=='revealed'
        assert client.put(f'{route}/attempts/{key}',json=dict(version=1,exercise=exercise['id'],expected=4,
            action={'kind':'move','uci':next(iter(exercise['proof']))})).status_code==422


def test_learning_age_uses_injectable_clock_and_old_versions_are_not_returned(tmp_path):
    storage=Storage(tmp_path/'learning.sqlite3')
    learning=Learning(storage,now=lambda:100_000)
    learning.initialize()
    with storage.connect() as db:
        db.execute('UPDATE learning_meta SET consent=1')
        db.execute("INSERT INTO learning_attempt VALUES ('old',0,'retired',NULL,0,0,'[]')")
    assert learning.view()['attempts']==[] and learning.now()==100_000


def test_new_attempt_cannot_skip_same_day_exposure(tmp_path):
    storage=Storage(tmp_path/'profile.sqlite3')
    app=FastAPI()
    app.include_router(learning_api(storage))
    route='/api/v1/learning'
    ex=catalog()['exercises'][0]
    first=str(uuid.uuid4())
    second=str(uuid.uuid4())
    with TestClient(app) as client:
        client.put(route+'/preferences',json={'consent':True,'level':1,'minutes':10})
        for i in range(4):
            assert client.put(f'{route}/attempts/{first}',json={
                'version':1,'exercise':ex['id'],'expected':i,'action':{'kind':'hint'}}).status_code==200
        act={'kind':'move','uci':next(iter(ex['proof']))}
        path=f'{route}/attempts/{second}'
        assert client.put(path,json={'version':1,'exercise':ex['id'],'expected':0,'action':act}).status_code==409
        assert client.put(path,json={'version':1,'exercise':ex['id'],'expected':0,'action':{'kind':'preview'}}).status_code==200
        saved=client.put(path,json={'version':1,'exercise':ex['id'],'expected':1,'action':act})
        assert saved.status_code==200 and replay(ex,saved.json()['actions'])=='assisted'


def test_optional_real_stockfish_reference_artefact_replays_legal_lines():
    import json
    path=Path(__file__).resolve().parents[2]/'benchmarks/reports/m5/stockfish.json'
    references=json.loads(path.read_text())['rows']
    assert len({row['exercise'] for row in references})==30
    for row in references:
        board=chess.Board(row['fen'])
        assert row['lines'] and row['depth']>=1
        for line in row['lines']:
            replayed=board.copy(stack=False)
            for uci,san in zip(line['uci'],line['san'],strict=True):
                move=chess.Move.from_uci(uci)
                assert move in replayed.legal_moves and replayed.san(move)==san
                replayed.push(move)
