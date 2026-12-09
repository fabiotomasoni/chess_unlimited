"""Real imports/ASGI/Pydantic/SQLite probes; no Ollama fixtures as benchmarks."""
import json
from pathlib import Path
import sqlite3
import sys

import chess
import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator, ValidationError as JsonSchemaError
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts/m0'))
from backend_probe import app, ProbeResult
from common import ROOT
from ollama_bench import request_payload, validated_evidence


def test_backend_same_origin_and_isolation_headers():
    with TestClient(app) as client:
        response = client.get('/health')
    assert response.status_code == 200
    assert response.json()['model'] == 'gemma4:12b'
    assert response.headers['cross-origin-opener-policy'] == 'same-origin'
    assert response.headers['cross-origin-embedder-policy'] == 'require-corp'
    assert 'access-control-allow-origin' not in response.headers


def test_untrusted_host_is_rejected():
    with TestClient(app) as client:
        assert client.get('/health', headers={'host': 'untrusted.example'}).status_code == 400


def test_probe_schema_rejects_alternate_model_and_extra_fields():
    with pytest.raises(ValidationError):
        ProbeResult(sqlite_version='test', model='gemma4:latest')
    with pytest.raises(ValidationError):
        ProbeResult(sqlite_version='test', arbitrary='value')


def test_sqlite_transaction_and_foreign_key():
    with sqlite3.connect(':memory:') as db:
        db.execute('pragma foreign_keys=on')
        db.execute('create table parent (id integer primary key)')
        db.execute('create table child (parent_id integer references parent(id))')
        with pytest.raises(sqlite3.IntegrityError):
            db.execute('insert into child values (999)')


def test_all_original_corpus_positions_are_legal_and_nonterminal():
    corpus = json.loads((ROOT / 'benchmarks/positions.json').read_text())
    assert len({p['category'] for p in corpus}) == 6
    for position in corpus:
        board = chess.Board(position['fen'])
        assert board.is_valid(), position['id']
        assert not board.is_game_over(), position['id']
        if position.get('expected_mate'):
            mate_moves = []
            for move in board.legal_moves:
                board.push(move)
                if board.is_checkmate():
                    mate_moves.append(move)
                board.pop()
            assert mate_moves


def test_input_evidence_uses_actual_rules_and_no_invented_cp():
    value = validated_evidence(None)
    assert value['source'] == 'verified_rule_fact_not_engine_score'
    assert value['evaluation']['checkmate'] is True
    assert 'cp' not in value['evaluation']


def test_benchmark_output_schema_constrains_refs_and_moves():
    evidence = validated_evidence(None)
    config = json.loads((ROOT / 'benchmarks/config.json').read_text())['gemma']
    payload, schema = request_payload(1, config, evidence)
    assert payload['model'] == 'gemma4:12b'
    assert payload['think'] is False
    valid = {'summary': 'Esempio esclusivamente di test dello schema.', 'evidence_ids': ['e0'],
             'move_uci': 'h5f7', 'scope': 'line_verified'}
    Draft202012Validator(schema).validate(valid)
    for changes in [{'evidence_ids': ['invented']}, {'move_uci': 'a1a8'}, {'extra': 123}]:
        with pytest.raises(JsonSchemaError):
            Draft202012Validator(schema).validate(valid | changes)
