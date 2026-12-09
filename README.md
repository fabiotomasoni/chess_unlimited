# AI Chess Coach

Studio scacchistico locale e gratuito. M1 introduce una scacchiera interattiva
con regole Chess.js, navigazione con varianti, annotazioni e PGN/FEN. L'analisi
Stockfish e l'istruttore Gemma non sono ancora attivi nell'interfaccia.

React, TypeScript, Chessground e gli SVG classici funzionano con risorse locali.
Il backend Python serve la build; nessun servizio cloud è richiesto. SQLite,
Stockfish WASM in Worker e Ollama `gemma4:12b` restano i componenti approvati per
le integrazioni successive.

Dalla radice del progetto, con toolchain e ambiente virtuale attivi:

```sh
python3 scripts/m0/bootstrap.py
npm run build
python3 -m uvicorn chess_coach.app:app --app-dir apps/backend/src --host 127.0.0.1 --port 8767 --no-access-log
```

Aprire `http://127.0.0.1:8767`. Lo studio resta in memoria: esportare il PGN per
conservarlo. Non è prevista assistenza durante partite competitive online.

| Documento | Contenuto |
| --- | --- |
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
python3 scripts/m1/run.py
python3 scripts/m1/run.py --browser
python3 scripts/privacy/audit.py --strict
python3 scripts/privacy/sanitize.py
```

Lo storico originale resta bloccato per la pubblicazione. Una copia sanitizzata
è distinta dal repository originale e deve superare il gate strict. Nessuna
pubblicazione o riscrittura distruttiva viene eseguita automaticamente.
Il codice è GPL-3.0-or-later; le licenze e attribuzioni upstream sono conservate
in `third_party`. Nessuna dipendenza aggiunta in M1.

Il consolidamento M1.1 e i fallback consentiti sono descritti in
[Verifiche autonome](docs/08-validation.md). Gli esiti aggiornati sono nel
[report M1.1](benchmarks/reports/m1-1/report.md). Le prove DOM non sostituiscono
la matrice E2E; il suo blocco mantiene M1 PARTIAL.
