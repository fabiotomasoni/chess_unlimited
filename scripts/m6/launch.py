#!/usr/bin/env python3
"""Start the built application on a loopback-only HTTP listener."""
import argparse
import asyncio
import errno
from pathlib import Path
import sqlite3
import socket
import sys
from threading import Thread

ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8767)
    parser.add_argument('--open', action='store_true', help='Open the application in the default browser')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('Specificare una porta da 1 a 65535.')
    if not (ROOT / 'dist/index.html').is_file():
        parser.exit(2, 'Build frontend mancante. Consultare Installazione nel README.\n')
    sys.path.insert(0, str(ROOT / 'apps/backend/src'))
    try:
        import uvicorn
        from chess_coach.app import app, storage
        from chess_coach.coach import Ollama
    except ImportError:
        parser.exit(2, 'Dipendenze Python mancanti. Consultare Installazione nel README.\n')
    with socket.socket() as listener:
        try:
            listener.bind(('127.0.0.1', args.port))
        except OSError as error:
            message = 'Porta locale occupata.' if error.errno == errno.EADDRINUSE else 'Bind locale non disponibile.'
            parser.exit(2, message + '\n')
        try:
            storage.preferences()
        except (OSError, sqlite3.Error):
            print('SQLite non disponibile. La scacchiera resta disponibile.', file=sys.stderr, flush=True)
        availability = asyncio.run(Ollama().availability())
        print({'ready': 'Gemma disponibile.', 'model_missing': 'Modello gemma4:12b mancante.',
               'offline': 'Ollama non raggiungibile. Coach deterministico disponibile.'}[availability], flush=True)
        url = f'http://127.0.0.1:{args.port}'
        print(url, flush=True)
        if args.open:
            @app.on_event('startup')
            def open_browser():
                import webbrowser
                Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        server = uvicorn.Server(uvicorn.Config(app, host='127.0.0.1', port=args.port, proxy_headers=False,
                                               access_log=False, log_level='warning', timeout_graceful_shutdown=5))
        server.run(sockets=[listener])
    return 0 if server.started else 1


if __name__ == '__main__':
    raise SystemExit(main())
