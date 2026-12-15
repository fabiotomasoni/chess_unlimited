"""Local-only coach API and validated NDJSON stream."""
import asyncio
from collections import OrderedDict
import json
from hashlib import sha256
from pathlib import Path
import sqlite3
from time import perf_counter
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import ValidationError

from .coach import CoachRequest, GenerationSlot, Level, Ollama, fallback, feedback_limit, rank
from .evidence import Strict
from .storage import Storage
from .understanding import understand

MAX_BODY = 300_000
MAX_IN_FLIGHT = 4


class Preferences(Strict):
    level: Level
    remember: bool


async def body(request: Request, model):
    if request.headers.get('content-type', '').split(';', 1)[0] != 'application/json':
        raise HTTPException(415, 'JSON_REQUIRED')
    data = bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk) > MAX_BODY:
            raise HTTPException(413, 'INPUT_LIMIT')
        data.extend(chunk)
    try:
        return await asyncio.to_thread(model.model_validate_json, data)
    except ValidationError:
        raise HTTPException(422, 'INVALID_COACH_INPUT') from None


def require_local(request):
    origin = request.headers.get('origin')
    if ((origin and origin != str(request.base_url).rstrip('/')) or
        request.headers.get('sec-fetch-site') in ('cross-site', 'same-site')):
        raise HTTPException(403, 'SAME_ORIGIN_REQUIRED')


def configure_api(path: Path | Storage, ollama=None):
    router = APIRouter(prefix='/api/v1/coach')
    storage = path if isinstance(path, Storage) else Storage(path)
    model = ollama or Ollama()
    slot = GenerationSlot()
    current = OrderedDict()
    active = set()
    cache = OrderedDict()
    cache_pending = set()

    async def database(operation, *args):
        try:
            return await asyncio.to_thread(operation, *args)
        except (OSError, sqlite3.Error):
            raise HTTPException(503, 'LOCAL_DATABASE_UNAVAILABLE') from None

    @router.get('/health')
    async def health(request: Request):
        require_local(request)
        return {'gemma': await model.availability()}

    @router.get('/preferences')
    async def preferences(request: Request):
        require_local(request)
        return await database(storage.preferences)

    @router.put('/preferences')
    async def configure(request: Request):
        require_local(request)
        prefs = await body(request, Preferences)
        return await database(storage.configure, prefs.level, prefs.remember)

    @router.delete('/memory')
    async def erase(request: Request):
        require_local(request)
        if request.headers.get('content-type') != 'application/json':
            raise HTTPException(415, 'JSON_REQUIRED')
        for _, obsolete in current.values():
            obsolete.set()
        current.clear()
        cache.clear()
        await database(storage.erase)
        return {'erased': True}

    @router.post('/jobs')
    async def job(request: Request):
        require_local(request)
        if len(active) >= MAX_IN_FLIGHT:
            raise HTTPException(429, 'BACKPRESSURE')
        job_id = uuid4().hex
        active.add(job_id)
        try:
            payload = await body(request, CoachRequest)
            context = payload.packet.context
            key = context.session_id
            identity = (context.revision, context.position_key)
            previous = current.get(key)
            if previous and (identity[0] < previous[0][0] or identity[0] == previous[0][0] and identity[1] != previous[0][1]):
                raise HTTPException(409, 'STALE_POSITION')
            if previous and previous[0] == identity:
                obsolete = previous[1]
            else:
                if previous:
                    previous[1].set()
                obsolete = asyncio.Event()
                current[key] = (identity, obsolete)
            current.move_to_end(key)
            if len(current) > 128:
                current.popitem(last=False)[1][1].set()
        except BaseException:
            active.discard(job_id)
            raise

        async def stream():
            def event(value):
                return json.dumps({'context': context.model_dump(), **value}, ensure_ascii=False)+'\n'
            def stale():
                return obsolete.is_set()
            try:
                start = perf_counter()
                items = await asyncio.to_thread(understand, payload.packet, payload.parent, payload.alternate, payload.compared)
                extraction_ms = (perf_counter()-start)*1000
                recurring = []
                if payload.remember:
                    try:
                        prefs = await database(storage.preferences)
                        recurring = [row['category'] for row in prefs['observations'] if row['recurring'] and prefs['remember']]
                    except HTTPException:
                        pass
                render_start = perf_counter()
                relevant = rank(items, payload.focused_question, recurring)
                comments = fallback(relevant, payload.teaching_level)
                if stale():
                    return
                yield event({'kind':'deterministic','blocks':comments,'extraction_ms':extraction_ms,
                             'feedback_ms':(perf_counter()-render_start)*1000, 'limit':feedback_limit(items, payload.focused_question)})
                completed_evidence = (payload.packet.quality.stop_reason == 'budget' or
                                      payload.observation_game is not None and payload.parent is not None and
                                      payload.packet.quality.multipv_complete)
                if payload.remember and not payload.question and completed_evidence:
                    try:
                        await database(storage.record, payload.packet, relevant[:40], comments, payload.level, payload.parent, payload.observation_game)
                    except HTTPException:
                        yield event({'kind':'storage_unavailable'})
                if payload.infer and not stale():
                    fingerprint = sha256(json.dumps([key, identity, payload.level, payload.question,
                        payload.history, recurring, payload.packet.engine.profile.model_dump(),
                        [item.id for item in relevant]], ensure_ascii=False).encode()).digest()
                    if fingerprint in cache:
                        cache.move_to_end(fingerprint)
                        for block in cache[fingerprint]:
                            yield event(block)
                        return
                    if fingerprint in cache_pending:
                        yield event({'kind':'fallback','reason':'DUPLICATE'})
                        return
                    cache_pending.add(fingerprint)
                    events = slot.stream(model, payload, relevant, recurring, obsolete)
                    validated = []
                    try:
                        async with asyncio.timeout(48):
                            async for block in events:
                                if stale():
                                    break
                                if block['kind'] == 'block':
                                    validated.append(block)
                                elif block['kind'] == 'complete':
                                    cache[fingerprint] = (*validated, {'kind':'complete','source':'cache'})
                                    if len(cache) > 32:
                                        cache.popitem(last=False)
                                yield event(block)
                    finally:
                        cache_pending.discard(fingerprint)
                        await events.aclose()
            except TimeoutError:
                if not stale():
                    yield event({'kind':'fallback','reason':'TIMEOUT'})
            finally:
                active.discard(job_id)

        return StreamingResponse(stream(), media_type='application/x-ndjson', headers={'Cache-Control':'no-store'})

    return router
