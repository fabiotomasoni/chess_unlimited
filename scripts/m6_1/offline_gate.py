"""Serve the production app with browser subresources confined to same origin."""
import argparse
from pathlib import Path
import sys

import uvicorn

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'apps/backend/src'))
from chess_coach.app import app

CSP = ("default-src 'self'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
       "worker-src 'self' blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
       "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'")


@app.middleware('http')
async def confine_browser_network(request, call_next):
    response = await call_next(request)
    response.headers['Content-Security-Policy'] = CSP
    return response


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=18770)
    args = parser.parse_args()
    uvicorn.run(app, host='127.0.0.1', port=args.port, proxy_headers=False, access_log=False, log_level='warning')
