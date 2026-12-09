# AI Chess Coach — Scacchi

Istruttore di scacchi gratuito e locale. Stack vincolante: React, TypeScript,
Chessground, Chess.js, Stockfish WebAssembly in Web Worker, Python, SQLite e
Ollama con il solo modello `gemma4:12b`.

## Stato: validazione tecnologica M0

Le fondamenta sono approvate. M0 aggiunge toolchain locale, laboratorio
diagnostico, test di compatibilità e script di benchmark reali. Lo stato delle
misurazioni è dichiarato nel report generato; un test non eseguito non è un PASS.
Il laboratorio non è ancora l'applicazione destinata al giocatore.

| Documento | Contenuto |
| --- | --- |
| [Ambiente](docs/00-environment.md) | Verifiche effettive e prerequisiti ancora da risolvere |
| [Architettura](docs/01-architecture.md) | Responsabilità, flussi, correttezza, risorse, UI e persistenza |
| [Contratti](docs/02-contracts.md) | Identità delle posizioni, protocollo Worker/API e modelli di dominio |
| [Roadmap](docs/03-roadmap.md) | Incrementi, rischi, benchmark e criteri di accettazione |
| [Fonti](docs/04-sources.md) | Documentazione primaria e vincoli delle dipendenze |
| [Guida M0](docs/05-m0-guide.md) | Setup, benchmark, riproducibilità e privacy |
| [Report M0](benchmarks/reports/latest/report.md) | Ultimo risultato effettivo, senza dati identificativi del dispositivo |

## Decisioni principali

- La mossa è validata da Chess.js prima di aggiornare la partita.
- Stockfish calcola nel Worker; l'interfaccia riceve risultati progressivi senza
  attendere Python o Gemma.
- Python verifica le linee e riconosce motivi tattici/strategici strutturati.
- Gemma sceglie e organizza spiegazioni fondate sulle evidenze; il testo concreto
  passa da una rappresentazione verificabile prima della pubblicazione.
- SQLite conserva partite, analisi, evidenze, errori ricorrenti ed esercizi.
- Ogni risultato è associato a posizione, storico, revisione e versione dei motori.

L'applicazione sarà destinata a gioco contro il computer, studio, esercizi e
revisione di partite concluse. Non sono previste integrazioni di assistenza a
partite competitive online.

Per preparare l'ambiente ed eseguire M0 dalla cartella del progetto:

```sh
python3 scripts/m0/bootstrap.py
python3 scripts/m0/run.py --full
```

Per verificare il contenuto pubblicabile e produrre uno snapshot senza Git o
metadati del dispositivo:

```sh
python3 scripts/m0/privacy.py --export
```

La documentazione pubblica esclude informazioni personali e del dispositivo.
La cronologia Git preesistente deve essere controllata separatamente prima di
pubblicarla. Nessuna funzione M1 viene implementata senza nuova approvazione.

Il codice del progetto è distribuito con licenza GPL-3.0-or-later; le dipendenze
conservano le rispettive licenze e attribuzioni.
