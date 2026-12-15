# AI Chess Coach

Scacchi, analisi e allenamento su un unico computer. Gioca contro Stockfish,
studia una variante, rivedi una partita o esercitati con lezioni interattive.
Il coach deterministico usa evidenze riproducibili. Gemma è un aiuto facoltativo
per selezionare e ordinare quelle evidenze.

**Stato del rilascio** · M6, M6.1 e M6.2 PARTIAL. La build `0.1.0-rc.1` è preliminare.
I risultati e i gate aperti sono nel [report M6.2](benchmarks/reports/m6-2/report.md).

## Installazione e avvio

Servono Python 3.11 o successivo, Node 24 con npm e un browser con WebAssembly,
Web Worker e moduli ES. Segui la versione Node in `.node-version` per riprodurre
la build. L’installazione iniziale può richiedere la rete. Dalla radice:

```sh
python3 scripts/m0/bootstrap.py
```

Usa l’interprete di `.venv` e Node 24 attivi per compilare e aprire lo studio:

```sh
npm run build
python scripts/m6/launch.py --open
```

Il launcher serve frontend e API dallo stesso indirizzo locale. La porta
predefinita è 8767 e si può scegliere con `--port`. Senza `--open` indica
l’indirizzo da aprire. Interrompi con Ctrl+C. Una porta occupata richiede una
porta diversa. Per errori SQLite controlla i permessi sulla directory dati.

Per le spiegazioni AI lancia Ollama con il modello `gemma4:12b` già disponibile
e abilita **Usa Gemma**. Il launcher verifica la disponibilità sulla porta
standard locale e mantiene operativo il coach deterministico quando Ollama è
spento. Il modello è installato separatamente e segue i termini del distributore.

## Utilizzo e dati

- **Studio** offre PGN/FEN, varianti, annotazioni, tastiera e partite contro il computer.
  La partita in studio è in memoria. Per conservarla esporta il PGN.
- **Game Review** analizza la linea principale con tre profili, confronto delle
  alternative, momenti critici, accuratezza e ripresa da checkpoint locale.
- **Lezioni** offre 33 concetti, 33 lezioni e 159 posizioni verificate, oltre a
  diagnosi facoltativa, ripasso, piano di allenamento ed esercizi ricavati dalla revisione.
- La memoria del coach è facoltativa. Revisioni e progressi salvati usano SQLite
  nella directory `.cache/coach` o in quella impostata da `SCACCHI_DATA_DIR`.
  Le operazioni di cancellazione applicative rimuovono le righe pertinenti.
- Asset, motore, lezioni e feedback deterministico sono locali. Per usare Gemma
  offline devono essere già installati Ollama e il modello.
- Il progetto esclude l’assistenza durante partite competitive online.

## Test e contributi

```sh
python scripts/m6/run.py
python scripts/m6/run.py --independent
```

La modalità indipendente copre build, controlli privacy, dipendenze locali,
catalogo e suite senza browser. Il comando completo segnala i gate da verificare
prima del rilascio. Il [registro tecnico](docs/14-m6-release.md) descrive
architettura effettiva, benchmark, riproducibilità e procedura di packaging.

Il codice è GPL-3.0-or-later. Le attribuzioni sono in `third_party`.
Lo storico originale è bloccato per la pubblicazione. Usa una copia neutra e
applica [AGENTS.md](AGENTS.md) e il [gate privacy](docs/07-privacy.md) prima di
proporre contributi pubblicabili.

| Documento | Contenuto |
| --- | --- |
| [Guida M6](docs/14-m6-release.md) | Avvio, prove, funzionalità e gate di rilascio |
| [Game Review](docs/12-m4-review.md) | Profili, accuratezza e checkpoint |
| [Apprendimento](docs/13-m5-learning.md) | Curriculum, ripassi e persistenza |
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
