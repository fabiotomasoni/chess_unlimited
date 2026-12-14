"""Local static server integration; no external service or inference."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'apps/backend/src'))
from fastapi.testclient import TestClient
from chess_coach.app import app


def test_local_server_health_and_isolation():
    with TestClient(app, base_url='http://localhost') as client:
        response=client.get('/health')
        assert response.json()=={'milestone':'M1','status':'ready'}
        assert response.headers['cross-origin-opener-policy']=='same-origin'
        assert response.headers['cross-origin-embedder-policy']=='require-corp'
        assert response.headers['referrer-policy']=='no-referrer'
        assert client.get('/health',headers={'host':'untrusted.invalid'}).status_code==400


def test_build_and_local_assets_are_served():
    with TestClient(app, base_url='http://localhost') as client:
        assert client.get('/').status_code==200
        assert '<title>Scacchi' in client.get('/').text
        assert client.get('/pieces/classic/wK.svg').headers['content-type'].startswith('image/svg+xml')
        assert client.get('/../AGENTS.md').status_code==404
