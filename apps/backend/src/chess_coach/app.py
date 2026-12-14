import os
from pathlib import Path
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .api import configure_api
from .storage import Storage
from .review import review_api
from .learning import learning_api

ROOT = Path(__file__).resolve().parents[4]
app = FastAPI(title='Scacchi', docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=['127.0.0.1', 'localhost'])


@app.middleware('http')
async def headers(request, call_next):
    if not request.scope['path'].startswith('/'):
        return JSONResponse({'detail': 'INVALID_REQUEST_TARGET'}, status_code=400)
    response = await call_next(request)
    response.headers.update({'Cross-Origin-Opener-Policy': 'same-origin',
                             'Cross-Origin-Embedder-Policy': 'require-corp',
                             'Cross-Origin-Resource-Policy': 'same-origin',
                             'X-Content-Type-Options': 'nosniff',
                             'Referrer-Policy': 'no-referrer'})
    return response


@app.get('/health')
def health():
    return {'milestone': 'M1', 'status': 'ready'}


data_dir = Path(os.environ.get('SCACCHI_DATA_DIR', ROOT / '.cache' / 'coach')).expanduser()
storage = Storage(data_dir / 'memory.sqlite3')
app.include_router(configure_api(storage))
app.include_router(review_api(storage))
app.include_router(learning_api(storage))


if (ROOT / 'dist').is_dir():
    app.mount('/', StaticFiles(directory=ROOT / 'dist', html=True), name='study')
