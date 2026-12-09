# Fonti primarie e dipendenze

Consultate il **9 dicembre 2026**. Le pagine upstream sono modificabili: per
l'implementazione si registreranno release/commit, termini e hash delle copie
effettivamente acquisite. Le fonti documentano capacità e vincoli dei componenti,
non prestazioni già misurate di questa applicazione.

| ID | Fonte | Uso nel progetto |
| --- | --- | --- |
| S1 | [Ollama — gemma4:12b](https://ollama.com/library/gemma4:12b) | Esistenza del tag esatto e metadati ufficiali; non prova dell'inferenza locale |
| S2 | [Ollama — Structured outputs](https://docs.ollama.com/capabilities/structured-outputs) | Schemi JSON nel campo `format`, validazione applicativa degli output |
| S3 | [Ollama — Streaming](https://docs.ollama.com/api/streaming) | Stream NDJSON; ricomposizione e verifica prima della pubblicazione |
| S4 | [Chessground — repository e README](https://github.com/lichess-org/chessground) | UI scacchiera, API e licenza GPL-3.0-or-later; non sostituisce le regole |
| S5 | [Stockfish.js — repository e README](https://github.com/nmrugg/stockfish.js) | Build WASM complete/leggere, single/multithread e requisiti COOP/COEP |
| S6 | [python-chess — documentazione](https://python-chess.readthedocs.io/en/latest/) e [licenza dichiarata](https://python-chess.readthedocs.io/en/stable/index.html) | Replay, mosse legali, attacchi, PGN, patte e GPL-3.0-or-later |
| S7 | [Chess.js — repository](https://github.com/jhlywa/chess.js) | Regole TypeScript, validazione e formati; BSD-2-Clause |
| S8 | [Stockfish — About / GPL](https://stockfishchess.org/about/) e [README upstream](https://github.com/official-stockfish/Stockfish/blob/master/README.md) | GPLv3 e disponibilità del sorgente corrispondente al binario distribuito |
| S9 | [Lichess — COPYING](https://github.com/lichess-org/lila/blob/master/COPYING.md) | Attribuzione Cburnett e licenza dichiarata per quella copia degli SVG; conservare versione precisa e condizioni prima del riuso |

Non sono stati copiati asset, sorgenti di dipendenze o pesi dal web. La proposta
di dipendenze di supporto comprende Vite, FastAPI, Pydantic, httpx, python-chess
e strumenti di test; la loro compatibilità/versione sarà provata in M0 e
registrata nell'inventario delle dipendenze. Non vengono aggiunte dipendenze
per le sole funzionalità future.
