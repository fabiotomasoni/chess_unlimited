#!/usr/bin/env python3
"""Local SQLite measurements with synthetic, legal checkpoint inputs."""
import json
import math
from pathlib import Path
from statistics import median
import sys
import tempfile
from time import perf_counter

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT/'apps/backend/src')]
from tests.m4.test_review import header, row
from chess_coach.review import Checkpoint, Header, ReviewRepository
from chess_coach.storage import Storage


def dist(values):
    values = sorted(values)
    return {'n':len(values),'median':median(values),'p95':values[math.ceil(len(values)*.95)-1],
            'min':values[0],'max':values[-1]}


def main():
    cases=json.loads((ROOT/'tests/m4/fixtures/games.json').read_text())['games']
    metrics=[]
    with tempfile.TemporaryDirectory() as temp:
        repo=ReviewRepository(Storage(Path(temp)/'synthetic.sqlite3'))
        repo.initialize()
        for case in cases[:4]:
            game={key:value for key,value in case.items() if key!='id'}
            spec=Header.model_validate({**header(),'game':game})
            entry=repo.create(spec)
            key=entry['id']
            writes=[]
            reads=[]
            validation=[]
            for i in range(len(game['moves'])):
                raw=row(game,key,i)
                start=perf_counter()
                parsed=Checkpoint.model_validate({'revision':i,'row':raw,'deepDone':False,'finished':False,'final':None})
                validation.append((perf_counter()-start)*1000)
                start=perf_counter()
                repo.write(key,parsed)
                writes.append((perf_counter()-start)*1000)
            for _ in range(20):
                start=perf_counter()
                repo.get(key)
                reads.append((perf_counter()-start)*1000)
            metrics.append({'id':case['id'],'validation_ms':dist(validation),'write_ms':dist(writes),'read_checkpoint_ms':dist(reads)})
    print(json.dumps({'method':'Real local SQLite and Pydantic validation with synthetic packets','groups':metrics},indent=2))


if __name__=='__main__':
    main()
