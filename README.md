# AI Chess Coach — Scacchi

Istruttore di scacchi gratuito e locale. Stack vincolante: React, TypeScript,
Chessground, Chess.js, Stockfish WebAssembly in Web Worker, Python, SQLite e
Ollama con il solo modello `gemma4:12b`.

## Stato: progettazione delle fondamenta

Questa consegna contiene documentazione, non un'applicazione funzionante.
Non sono stati installati pacchetti, scaricati pesi, avviati servizi o eseguiti
benchmark del prodotto. Le directory applicative descritte sono pianificate.

| Documento | Contenuto |
| --- | --- |
| [Ambiente](docs/00-environment.md) | Verifiche effettive e prerequisiti ancora da risolvere |
| [Architettura](docs/01-architecture.md) | Responsabilità, flussi, correttezza, risorse, UI e persistenza |
| [Contratti](docs/02-contracts.md) | Identità delle posizioni, protocollo Worker/API e modelli di dominio |
| [Roadmap](docs/03-roadmap.md) | Incrementi, rischi, benchmark e criteri di accettazione |
| [Fonti](docs/04-sources.md) | Documentazione primaria e vincoli delle dipendenze |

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

Il prossimo incremento è **M0**, descritto nella roadmap: completare il preflight,
provare l'inferenza locale ed eseguire un piccolo confronto delle build Stockfish.
La realizzazione delle funzionalità seguirà gli incrementi successivi.
