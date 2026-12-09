# M0 — Preparazione e validazione tecnologica

## Ambito

M0 contiene toolchain riproducibile, laboratorio delle dipendenze, verifica UCI
in Web Worker, prove reali Ollama, misure isolate e concorrenti. Non implementa
gioco interattivo, coach definitivo, lezioni o altre funzionalità M1–M6.

## Setup locale

Eseguire dalla cartella del progetto:

```sh
python3 scripts/m0/bootstrap.py
```

Il bootstrap cerca prima installazioni compatibili nei percorsi standard e nei
principali version manager. Se necessario acquisisce Node dal distributore
ufficiale e verifica SHA-256, senza installazioni globali o modifiche al profilo
shell. La firma della lista checksum non viene verificata indipendentemente.
Le dipendenze restano confinate al progetto; Chromium è il runtime di prova.
Non viene scaricato o sostituito alcun modello Ollama.

Le esecuzioni successive consumano il lock npm e il lock Python con hash. Il
lock Python contiene tutti gli artefatti pubblicati per ogni versione fissata,
così non rivela la piattaforma tramite la selezione di una singola wheel.
La riproducibilità dei pacchetti non dimostra l'identità delle prestazioni fra
dispositivi differenti. Il setup offline richiede runtime e dipendenze già presenti.

| Dipendenza diretta | Versione | Licenza dichiarata |
| --- | --- | --- |
| React / React DOM | 19.2.3 | MIT |
| TypeScript | 5.9.3 | Apache-2.0 |
| Vite | 7.3.1 | MIT |
| Chessground | 10.1.1 | GPL-3.0-or-later |
| Chess.js | 1.4.0 | BSD-2-Clause |
| Stockfish npm / motore | 19.0.1 / Stockfish 19 | GPL-3.0 |
| Playwright Test | 1.58.2 | Apache-2.0 |
| FastAPI | 0.128.0 | MIT |
| Pydantic | 2.12.5 | MIT |
| httpx | 0.28.1 | BSD-3-Clause |
| python-chess, pacchetto chess | 1.11.2 | GPL-3.0-or-later |
| jsonschema | 4.26.0 | MIT |
| pytest | 9.0.2 | MIT |
| Uvicorn | 0.40.0 | BSD-3-Clause |

L'inventario generato conserva licenze e riferimenti delle copie esatte. I testi
delle licenze restano integri: i nomi degli autori upstream sono attribuzioni
obbligatorie, non dati del proprietario del progetto. Il codice del progetto adotta GPL-3.0-or-later, coerentemente con le
fondamenta approvate. Le dipendenze conservano le proprie licenze.

## Esecuzione completa

```sh
python3 scripts/m0/run.py --full
```

Il comando verifica il modello esistente, normalizza il lock se necessario,
esegue test e build, prepara asset locali, avvia un server diagnostico su
loopback e controlla Chromium tramite Playwright. Non richiede CDN durante le
prove del browser. Un servizio Ollama già attivo viene riutilizzato; solo in
caso di connessione rifiutata il runner tenta di avviarne uno locale e lo
arresta al termine se ne è proprietario. Non modifica servizi persistenti.

Il runner non eleva permessi e non aggira la sandbox. Quando l'ambiente agente
nega rete o loopback, eseguire il comando da un terminale con i permessi
necessari. Un errore produce esito incompleto e diagnostica locale; non produce
misurazioni sostitutive.

Prima della matrice temporizzata viene eseguita una prova breve reale di Gemma
e di entrambe le build Stockfish. Il Terminale mostra avanzamenti periodici
durante la matrice e l'esito di ogni richiesta Gemma. Ctrl+C arresta i processi
di prova gestiti dal runner e conserva un report esplicitamente parziale.

I report pubblici hanno nomi stabili e contengono esclusivamente versioni
software, configurazioni del benchmark e aggregati numerici. I dataset grezzi, log, screenshot e inventario tecnico completo restano esclusi da Git.

## Disegno delle prove

- Stockfish: sei posizioni originali, MultiPV 1/3/5, budget 150/500/1500 ms,
  due build complete con uno/due thread e cinque ripetizioni: **540 ricerche**.
  Aggiunte inizializzazioni, stop durante ricerca e ricerca successiva allo stop.
- Gemma: cinque avvii non residenti, tre volumi di evidenza con cinque richieste
  a caldo ciascuno, output strutturato, streaming, errore atteso e chiusura del
  client seguita da una nuova richiesta. Il server restituisce conteggi token
  effettivi; il volume in copie non viene chiamato arbitrariamente token.
- Concorrenza: cinque coppie per build, con esecuzioni isolate e sovrapposte.
  L'ordine delle ricerche è alternato; la sovrapposizione delle richieste deve
  coprire almeno l'80% della finestra Stockfish per il confronto automatico.
- Reattività: input Playwright durante la ricerca, intervalli dei frame e long
  task nel main thread. Nessuna interfaccia definitiva viene sviluppata.
- Conformità: 60 posizioni derivate con replay legale, FEN, insieme delle mosse
  legali e stato del re confrontati fra Python e JavaScript. Questo insieme è
  distinto dalle sei posizioni temporizzate.

La mediana e il p95 usano solo campioni riusciti, con errori e numero di tentativi
riportati separatamente. Il p95 interpola linearmente all'indice `(n−1)×0,95`.
Cinque osservazioni hanno incertezza elevata: gli estremi sono sempre riportati.
Le metriche mancanti restano assenti, non diventano zero.

Il cold start prova la non residenza prima della richiesta, senza pretendere
che la cache del sistema sia vuota. La chiusura HTTP è un evento del client:
non dimostra da sola il rilascio del calcolo GPU. RSS non è una misura esclusiva
della memoria unificata. Il report pubblico non espone specifiche del dispositivo.

## Decisioni tecniche verificate

Chess.js 1.4.0 conserva internamente il bersaglio en passant dopo una doppia
spinta solo in determinate circostanze. La sola opzione `forceEnpassantSquare`
non basta per il contratto FEN approvato. Il laboratorio ricostruisce quel campo
dall'ultima mossa già validata; i 60 confronti incrociati verificano la policy.

Il pacchetto Stockfish non fornisce sempre `gitHead`. Il setup risolve il tag
della stessa release in un commit immutabile, confronta la versione sorgente
e controlla dimensioni e SHA-256 dei binari quando pubblicati nella release.
Nessun fallback a una versione diversa viene eseguito.

I dodici SVG Cburnett vengono estratti dalla distribuzione Chessground fissata,
senza modificare i byte SVG. Un controllo XML considera l'ereditarietà dei
riempimenti e il nero predefinito previsto da SVG. La verifica grafica finale
rimane distinta dal controllo strutturale. Palette invariata: `#EBECD0` e
`#779556`. I pezzi non usano caratteri Unicode.

Un warning di deprecazione della dipendenza ASGI è registrato nei log di test;
non è un fallimento delle prove né viene nascosto disabilitando i warning.

## Privacy della pubblicazione

```sh
python3 scripts/m0/privacy.py
python3 scripts/m0/privacy.py --export
```

L'audit distingue contenuto corrente e cronologia. Lo snapshot esportato
esclude Git, runtime, dati grezzi, cache, file di sistema e collegamenti simbolici.
UID, GID, nomi proprietario/gruppo e date degli elementi dell'archivio sono
neutralizzati; non vengono copiate extended attributes. La compressione non
inserisce nome del file sorgente o timestamp nell'header.

Uno snapshot senza Git non rende anonimo lo storico del repository originario.
Prima di pubblicare quello storico occorre sostituirlo o ripulirlo anche da
autori, email, remoti, tag e riferimenti precedenti. Il runner non riscrive né
pubblica automaticamente la cronologia.

## Stato e comandi di approfondimento

Il report M0 è generato dai risultati reali. Lo stato PASS richiede tutte le
verifiche del runner; una raccolta soltanto parziale resta PARTIAL. M1 richiede
una nuova approvazione esplicita.

Per rigenerare il corpus deterministico:

```sh
.venv/bin/python scripts/m0/corpus.py
```

Per effettuare soltanto l'inventario privato, senza benchmark:

```sh
.venv/bin/python scripts/m0/run.py
```

Le prove separate di Gemma richiedono un argomento `--output-dir`; il runner
completo gestisce automaticamente destinazioni private e report pubblici.
