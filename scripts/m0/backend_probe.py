"""M0-only same-origin lab server. No product API or data persistence."""
from __future__ import annotations

from pathlib import Path
import sqlite3
from typing import Literal

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parents[2]
app = FastAPI(title='AI Chess Coach — M0 lab', docs_url=None, redoc_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=['127.0.0.1', 'localhost', 'testserver'])


class ProbeResult(BaseModel):
    model_config = ConfigDict(extra='forbid')
    milestone: Literal['M0'] = 'M0'
    model: Literal['gemma4:12b'] = 'gemma4:12b'
    sqlite_version: str


@app.middleware('http')
async def local_headers(request, call_next):
    response = await call_next(request)
    response.headers.update({'Cross-Origin-Opener-Policy': 'same-origin',
                             'Cross-Origin-Embedder-Policy': 'require-corp',
                             'Cross-Origin-Resource-Policy': 'same-origin',
                             'X-Content-Type-Options': 'nosniff'})
    return response


@app.get('/health', response_model=ProbeResult)
def health():
    return ProbeResult(sqlite_version=sqlite3.sqlite_version)


if (ROOT / 'dist').is_dir():
    app.mount('/', StaticFiles(directory=ROOT / 'dist', html=True), name='m0-lab')
