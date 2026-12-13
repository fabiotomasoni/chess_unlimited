import json
from pathlib import Path
import sqlite3

import chess
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.m3.test_coach import fixture
from chess_coach.review import Header, ReviewRepository, review_api
from chess_coach.storage import Storage


def header(moves=None):
    raw=fixture()
    return {'game':{'root':chess.STARTING_FEN,'history':True,'moves':moves or ['e2e4','e7e5'],
                    'result':'*','claimed':False},
            'preset':'quick','engine':raw['engine']['profile'],'version':1}


def packet(game,key,index):
    raw=fixture(game['root'],game['moves'][:index],revision=index)
    pos=raw['position']
    pos['history_complete']=game['history']
    import hashlib
    digest=hashlib.sha256(json.dumps([pos['variant'],pos['root_fen'],pos['moves_uci'],pos['history_complete'],
                                     pos['fen']],separators=(',',':')).encode()).hexdigest()
    raw['context'].update(position_key=digest,session_id=key,game_id=key)
    raw['engine']['source_context'].update(raw['context'])
    return raw


def row(game,key,index):
    before=packet(game,key,index)
    forced=chess.Board(before['position']['fen']).legal_moves.count()==1
    return {'index':index,'stage':'scan','best':before,'played':None,'depth':0,
            'grade':'Mossa forzata' if forced else 'Indeterminata','confirmed':forced,'loss':None,'impact':None,'critical':None,
            'opportunity':None,'sacrifice':None,'motifs':[]}


def test_sqlite_review_checkpoints_are_deduplicated_completed_and_erased(tmp_path):
    path=tmp_path/'memory.sqlite3'
    store=Storage(path)
    store.configure('advanced',True)
    app=FastAPI()
    app.include_router(review_api(store))
    payload=header()
    prefix='/api/v1/reviews'
    with TestClient(app) as client:
        first=client.post(prefix,json=payload)
        assert first.status_code==200
        key=first.json()['id']
        assert key==Header.model_validate(payload).identity()
        url=prefix+'/'+key
        assert client.post(prefix,json=payload).json()['id']==key
        assert client.get(prefix).json()[0]['plies']==2
        for i in range(2):
            written=client.put(url,json={'revision':i,'row':row(payload['game'],key,i),'deepDone':False,'finished':False,'final':None})
            assert written.json()=={'revision':i+1}
            assert len(client.get(url).json()['rows'])==i+1
        assert client.get(prefix).json()[0]['reviewed']==2
        assert client.put(url,json={'revision':0,'row':row(payload['game'],key,0),'deepDone':True,'finished':False,'final':None}).status_code==409
        assert client.put(url,json={'revision':2,'row':None,'deepDone':False,'finished':True,'final':None}).status_code==422
        final=packet(payload['game'],key,2)
        assert client.put(url,json={'revision':2,'row':None,'deepDone':False,'finished':True,'final':final}).json()=={'revision':3}
        assert client.get(url).json()['finished']
        assert client.delete(url).json()=={'deleted':True}
        assert client.get(url).status_code==404
        assert store.preferences()['remember']
        assert store.preferences()['level']=='advanced'
    assert [file.name for file in tmp_path.iterdir()]==['memory.sqlite3']
    with sqlite3.connect(path) as db:
        assert db.execute('PRAGMA foreign_key_check').fetchall()==[]
        assert db.execute('SELECT count(*) FROM game_review_ply').fetchone()[0]==0


def test_review_routes_reject_gaps_illegal_moves_cross_position_and_cross_origin(tmp_path):
    app=FastAPI()
    app.include_router(review_api(Storage(tmp_path/'local.sqlite3')))
    payload=header()
    prefix='/api/v1/reviews'
    with TestClient(app) as client:
        assert client.post(prefix,json=header(['e2e5'])).status_code==422
        assert client.post(prefix,json=payload,headers={'origin':'https://external.invalid'}).status_code==403
        key=client.post(prefix,json=payload).json()['id']
        incorrect=row(payload['game'],key,0)
        incorrect['best']=packet(payload['game'],key,1)
        for candidate in [incorrect,row(payload['game'],key,1)]:
            assert client.put(prefix+'/'+key,json={'revision':0,'row':candidate,'deepDone':False,'finished':False,'final':None}).status_code==422


def test_reference_games_validate_against_independent_python_replay():
    corpus=json.loads((Path(__file__).parent/'fixtures/games.json').read_text())
    assert len(corpus['cases'])>=80
    for game in corpus['games']:
        data={key:value for key,value in game.items() if key!='id'}
        Header.model_validate({**header(),'game':data})
        board=chess.Board(game['root'])
        for i,uci in enumerate(game['moves']):
            move=chess.Move.from_uci(uci)
            assert move in board.legal_moves
            cases=[case for case in corpus['cases'] if case['game']==game['id'] and case['index']==i]
            for case in cases:
                assert case['san']==board.san(move)
                assert case['legal_count']==board.legal_moves.count()
            board.push(move)
            for case in cases:
                outcome=board.outcome()
                assert case['terminal']==(outcome.termination.name if outcome else None)


def test_saved_grade_cannot_claim_unproved_advantage(tmp_path):
    app=FastAPI()
    app.include_router(review_api(Storage(tmp_path/'local.sqlite3')))
    descriptor=header()
    with TestClient(app) as client:
        key=client.post('/api/v1/reviews',json=descriptor).json()['id']
        marked=row(descriptor['game'],key,0)
        marked.update(confirmed=True,grade='Grave errore',loss=400,impact=100)
        assert client.put('/api/v1/reviews/'+key,json={'revision':0,'row':marked,'deepDone':False,
            'finished':False,'final':None}).status_code==422


def test_review_memory_uses_original_training_identity_and_respects_consent(tmp_path):
    from tests.m3.test_coach import absent, make_client
    origin='00000000-0000-4000-8000-000000000100'
    raw=fixture('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',('f7f1',),revision=3)
    raw['context']['session_id']=origin
    prefix='/api/v1/coach'
    with make_client(tmp_path,absent) as client:
        assert client.put(prefix+'/preferences',json={'level':'beginner','remember':True}).status_code==200
        assert client.post(prefix+'/jobs',json={'packet':raw,'infer':False,'remember':True}).status_code==200
        raw['context']['session_id']='review-session'
        replay={'packet':raw,'infer':False,'remember':True,'observation_game':origin}
        assert client.post(prefix+'/jobs',json=replay).status_code==200
        assert client.get(prefix+'/preferences').json()['observations']==[
            {'category':'missed_mate_in_one','count':1,'recurring':False}]
        assert client.put(prefix+'/preferences',json={'level':'beginner','remember':False}).status_code==200
        replay['observation_game']='00000000-0000-4000-8000-000000000101'
        assert client.post(prefix+'/jobs',json=replay).status_code==200
        assert client.get(prefix+'/preferences').json()['observations'][0]['count']==1


def test_real_stockfish_reference_artifact_replays_all_lines():
    reports=Path(__file__).resolve().parents[2]/'benchmarks/reports/m4'
    reference=json.loads((reports/'references.json').read_text())['rows']
    corpus=json.loads((Path(__file__).parent/'fixtures/games.json').read_text())
    game=next(game for game in corpus['games'] if game['id']=='synthetic-40')
    assert len({record['fen'] for record in reference})>=30
    board=chess.Board(game['root'])
    for index,record in enumerate(reference):
        assert record['fen']==board.fen(en_passant='fen')
        assert record['played']==game['moves'][index]
        for key in ('best','constrained'):
            if line:=record[key]:
                replay=board.copy(stack=False)
                if key=='constrained':
                    assert line['moves_uci'][0]==record['played']
                for uci,san in zip(line['moves_uci'],line['san'],strict=True):
                    move=chess.Move.from_uci(uci)
                    assert move in replay.legal_moves
                    assert replay.san(move)==san
                    replay.push(move)
        board.push_uci(record['played'])
