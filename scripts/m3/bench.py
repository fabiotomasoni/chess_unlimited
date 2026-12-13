#!/usr/bin/env python3
"""Anonymous benchmark of deterministic feedback, SQLite and optional real Gemma."""
import argparse
import asyncio
import json
import math
from pathlib import Path
from statistics import median
import sys
import tempfile
from time import perf_counter

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
sys.path.insert(0,str(ROOT/'apps/backend/src'))
from chess_coach.coach import CoachRequest, MODEL_ERRORS, Ollama, fallback, rank
from chess_coach.evidence import EvidencePacket
from chess_coach.storage import Storage
from chess_coach.understanding import understand
# Reuse canonical synthetic position and identifier construction.
from tests.m3.test_coach import fixture

CASES = [
    ('opening','rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1','Quale pezzo dovrei sviluppare?'),
    ('middle','r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 6','Cosa minaccia il Nero?'),
    ('ending','8/5pk1/6p1/3K4/8/5P2/6P1/8 w - - 0 40','Qual è il piano con i pedoni?'),
    ('tactics','7k/5Q2/6K1/8/8/8/8/8 w - - 0 1','C’è un matto immediato?'),
]


def dist(values):
    ordered=sorted(values)
    return {'n':len(ordered),'median':round(median(ordered),4),'p95':round(ordered[math.ceil(.95*len(ordered))-1],4),
            'min':round(ordered[0],4),'max':round(ordered[-1],4)}


async def benchmark(samples):
    model=Ollama()
    availability=await model.availability()
    results=[]
    with tempfile.TemporaryDirectory() as directory:
        storage=Storage(Path(directory)/'synthetic.sqlite3')
        storage.configure('intermediate',True)
        for index,(case,fen,question) in enumerate(CASES):
            phases={key:[] for key in ('extraction_ms','fallback_ms','sqlite_ms')}
            inference=[]
            for i in range(samples):
                data=fixture(fen,revision=i)
                data['context']['session_id']=f'bench-{index}-{i}'
                packet=EvidencePacket.model_validate(data)
                start=perf_counter()
                items=understand(packet)
                phases['extraction_ms'].append((perf_counter()-start)*1000)
                start=perf_counter()
                relevant=rank(items,question)
                comments=fallback(relevant,'intermediate')
                phases['fallback_ms'].append((perf_counter()-start)*1000)
                start=perf_counter()
                storage.record(packet,relevant[:40],comments,'intermediate',None)
                phases['sqlite_ms'].append((perf_counter()-start)*1000)
                if availability=='ready':
                    request=CoachRequest(packet=packet,level='intermediate',question=question if i%2 else '')
                    try:
                        outcome=None
                        async for event in model.generate(request,relevant,[]):
                            if event['kind']=='complete':
                                outcome={'status':'PASS',**event}
                        inference.append(outcome or {'status':'FAIL'})
                    except MODEL_ERRORS:
                        inference.append({'status':'FALLBACK'})
            results.append({'case':case,**{metric:dist(values) for metric,values in phases.items()},'gemma_runs':inference})
    return {'method':'Four synthetic legal positions, fresh SQLite rows; no browser or concurrent Stockfish',
            'gemma':availability,'first_call_cold_state':'unknown','groups':results}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--samples',type=int,default=10)
    options=parser.parse_args()
    if not 1<=options.samples<=100:
        parser.error('Use 1–100 samples')
    print(json.dumps(asyncio.run(benchmark(options.samples)),indent=2))
