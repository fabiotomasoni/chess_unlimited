#!/usr/bin/env python3
"""Private synthetic transactions and profile reads through the repository."""
import json
from math import ceil
from pathlib import Path
from statistics import median
import sys
import tempfile
from time import perf_counter
from uuid import UUID

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'apps/backend/src'))
from chess_coach.learning import Learning, Preferences, Save, catalog
from chess_coach.storage import Storage


def dist(values):
    values=sorted(values)
    return dict(n=len(values),min=values[0],median=median(values),p95=values[ceil(.95*len(values))-1],max=values[-1])


def bench():
    with tempfile.TemporaryDirectory() as tmp:
        repo=Learning(Storage(Path(tmp)/'synthetic.sqlite3'),now=lambda:86_400_000)
        repo.initialize()
        repo.configure(Preferences(consent=True,level=2,minutes=15))
        writes=[]
        reads=[]
        exercises=catalog()['exercises']
        for i,item in enumerate(exercises):
            action=Save.model_validate(dict(version=1,exercise=item['id'],expected=0,action={'kind':'hint'}))
            start=perf_counter()
            repo.add(str(UUID(int=i)),action)
            writes.append((perf_counter()-start)*1000)
        for _ in range(30):
            start=perf_counter()
            profile=repo.view()
            reads.append((perf_counter()-start)*1000)
        assert len(profile['attempts'])==len(exercises)
        return dict(method='SQLite local, synthetic attempts',write_ms=dist(writes),read_ms=dist(reads))


if __name__=='__main__':
    print(json.dumps(bench(),indent=2))
