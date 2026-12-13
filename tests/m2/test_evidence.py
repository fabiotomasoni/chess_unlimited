"""Synthetic engine evidence: contract tests, not engine accuracy measurements."""
from copy import deepcopy
import json
from pathlib import Path
import pytest
from pydantic import ValidationError
from chess_coach.evidence import EvidencePacket
ROOT=Path(__file__).resolve().parents[2]

def fixture():return json.loads((ROOT/'tests/m2/fixtures/evidence.json').read_text())

def test_typescript_packet_replayed_independently_in_python():
    packet=EvidencePacket.model_validate(fixture())
    assert packet.alternatives[0].san==['e4','e5']
    assert packet.language_model=='gemma4:12b'

def test_json_schema_current_and_valid():
    import jsonschema
    schema=json.loads((ROOT/'contracts/evidence-v1.schema.json').read_text())
    assert schema==EvidencePacket.model_json_schema()
    jsonschema.validate(fixture(),schema)

@pytest.mark.parametrize('mutation',[
    lambda p:p.update(language_model='unapproved-model'),
    lambda p:p['context'].update(position_key='0'*64),
    lambda p:p['engine']['source_context'].update(position_key='0'*64),
    lambda p:p['alternatives'][0].update(moves_uci=['e2e5','e7e5']),
    lambda p:p['alternatives'][0].update(san=['e5','e5']),
    lambda p:p['quality'].update(multipv_requested=3),
    lambda p:p.update(played_move_uci='a2a4'),
    lambda p:p['engine']['profile'].update(threads=99),
    lambda p:p.update(unapproved='extra'),
    lambda p:p['alternatives'][0].update(replay_validated=False),
])
def test_forged_evidence_rejected(mutation):
    value=deepcopy(fixture());mutation(value)
    with pytest.raises(ValidationError):EvidencePacket.model_validate(value)
