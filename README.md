# AI Chess Coach

Studio scacchistico locale e gratuito. M2 integra Stockfish WASM in Web Worker:
analisi progressiva, MultiPV, prediction limitata, cache, barra e gioco contro
il computer. La scacchiera M1 conserva regole Chess.js, navigazione con varianti,
annotazioni e PGN/FEN. M3 aggiunge un coach locale con evidenze verificate,
feedback deterministico, adattamento didattico e memoria SQLite opzionale.

React, TypeScript, Chessground e gli SVG classici usano risorse locali. Python
serve la build; nessun servizio cloud è richiesto. L’adattamento facoltativo usa Ollama con il solo modello `gemma4:12b`.
La validazione M3 con modello reale e browser resta PARTIAL.

M2 ha implementazione funzionale PASS e validazione E2E PARTIAL; vedere il report.
M1/M1.1 restano PARTIAL per touch, emulazione mobile e runner E2E CLI mancanti.
La distribuzione definitiva è bloccata fino alla chiusura del debito tecnico;
lo stato privacy del repository originale è valutato separatamente dalla copia
sanitizzata.

Dalla radice del progetto, con toolchain e ambiente virtuale attivi:

```sh
python3 scripts/m0/bootstrap.py
npm run build
python3 -m uvicorn chess_coach.app:app --app-dir apps/backend/src --host 127.0.0.1 --port 8767 --no-access-log
```

Aprire `http://127.0.0.1:8767`. Lo studio interattivo resta in memoria: esportare il PGN per
conservarlo. La memoria opzionale del coach conserva osservazioni di allenamento. Non è prevista assistenza durante partite competitive online.

| Documento | Contenuto |
| --- | --- |
| [Istruttore M3](docs/11-m3-coach.md) | API, rilevatori, modello, fallback e memoria |
| [Report M3](benchmarks/reports/m3/report.md) | Esiti e misure separate per ambiente |
| [Motore M2](docs/09-m2-engine.md) | Architettura effettiva, configurazione, priorità, cache e classificazione |
| [Report M2](benchmarks/reports/m2/report.md) | Esiti, benchmark reali e criteri separati |
| [Debito tecnico](docs/10-technical-debt.md) | Verifiche ancora bloccate e criteri di chiusura |
| [Guida M1](docs/06-m1-guide.md) | Avvio, interazioni, PGN/FEN, limiti e test |
| [Report M1](benchmarks/reports/m1/report.md) | Risultati realmente verificati e criteri di accettazione |
| [Privacy](docs/07-privacy.md) | Gate, hook, copia sanitizzata e blocco della pubblicazione originale |
| [Architettura](docs/01-architecture.md) | Responsabilità e flussi approvati |
| [Contratti](docs/02-contracts.md) | Identità di posizione e revisione |
| [Roadmap](docs/03-roadmap.md) | Milestone e criteri |
| [Guida M0](docs/05-m0-guide.md) | Toolchain e benchmark motori |
| [Report M0](benchmarks/reports/latest/report.md) | Baseline motori anonimizzata |
| [Fonti](docs/04-sources.md) | Documentazione e licenze |

```sh
python3 scripts/m3/run.py
python3 scripts/m2/run.py
python3 scripts/m1/run.py
python3 scripts/m1/run.py --browser
python3 scripts/privacy/audit.py --strict
python3 scripts/privacy/sanitize.py
```

Lo storico originale resta bloccato per la pubblicazione. Una copia sanitizzata
è distinta dal repository originale e deve superare il gate strict. Nessuna
pubblicazione o riscrittura distruttiva viene eseguita automaticamente.
Il codice è GPL-3.0-or-later; le licenze e attribuzioni upstream sono conservate
in `third_party`. Nessuna dipendenza aggiunta in M1, M2 o M3.

Il consolidamento M1.1 e i fallback consentiti sono descritti in
[Verifiche autonome](docs/08-validation.md). Gli esiti aggiornati sono nel
[report M1.1](benchmarks/reports/m1-1/report.md). Le prove DOM non sostituiscono
la matrice E2E; il suo blocco mantiene M1 PARTIAL.

Per i test browser M2 usare `python3 scripts/m2/run.py --browser`: il runner
avvia il proprio server e distingue BLOCKED da FAIL. Se il lancio CLI è negato,
sono disponibili le pagine locali `/m2-validation.html` (motore e benchmark) e
`/m2-app-validation.html` (React reale, controlli DOM sintetici). La matrice M1
resta attiva; i test DOM non equivalgono a E2E con touch attendibile.

M3.1 consolida il coach con 169 posizioni di riferimento, confronti concreti
fra le risposte, verifica semantica prima della pubblicazione e memoria
facoltativa con due categorie. Le prove con Gemma reale e nel browser restano
aperte. Esiti e misure nel [report M3.1](benchmarks/reports/m3-1/report.md).

## Game Review M4

La revisione inizia dalla linea viva, conserva la partita originale e mostra
la scansione prima degli approfondimenti. Sono disponibili tre profili,
ripresa da checkpoint locale e riepilogo deterministico.
[Guida M4](docs/12-m4-review.md) e [report M4](benchmarks/reports/m4/report.md).

## Lezioni M5

Il curriculum locale offre 30 schede, 150 posizioni, diagnosi facoltativa,
ripassi e piano di allenamento. Apri **Lezioni** o genera un esercizio
verificabile da Game Review. [Guida M5](docs/13-m5-learning.md) e
[report M5](benchmarks/reports/m5/report.md).
