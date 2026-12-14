# Fonti primarie e dipendenze

Le pagine upstream sono modificabili: l'implementazione registra release/commit,
termini e hash delle copie effettivamente acquisite. Le fonti documentano
capacità e vincoli dei componenti; le misure effettive sono nel report M0.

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

M0 acquisisce dipendenze e asset con versioni fissate e conserva attribuzioni,
hash e sorgenti upstream. I pesi Gemma esistenti non vengono scaricati di nuovo.
I pezzi Cburnett sono estratti dalla copia inclusa nella distribuzione fissata
di Chessground. Nessuna dipendenza viene aggiunta per le sole funzionalità future.

## Regole e asset M1

- [FIDE Laws of Chess, articoli 5 e 9](https://handbook.fide.com/chapter/E012023):
  patte reclamabili/automatiche e precedenza del matto. Non vengono riprodotti
  lunghi estratti del regolamento.
- React, React DOM, TypeScript, Chessground e Chess.js mantengono le versioni
  fissate in M0. M1 non aggiunge dipendenze npm o Python.
- SVG classici Cburnett: stessi 12 file validati in M0, copie locali e licenze
  in `third_party/pieces.json` e `third_party/licenses/pieces-LICENSE.txt`.
- Il codice è GPL-3.0-or-later; Chessground GPL-3.0-or-later è compatibile con
  questa scelta. React MIT e Chess.js BSD-2-Clause conservano i propri avvisi.
  I manifest completi delle copie effettive sono in `third_party`.

## Fonti M4

Nessuna nuova dipendenza o risorsa d'apertura. PGN, FEN e serie di mosse
delle prove M4 sono sintetici. Le variazioni UCI misurate usano gli stessi
binari Stockfish e le attribuzioni già inventariate in M0 e M2.

## Fonti M5

Il materiale didattico è originale, sintetico e sotto la licenza del
repository. Nessuna nuova dipendenza. I riferimenti Stockfish adottano
gli asset e le attribuzioni già inventariati.
