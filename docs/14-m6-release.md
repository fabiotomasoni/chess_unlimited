# M6 — Registro di rilascio

## Funzioni disponibili e prove

| Area | Disponibilità | Verifica |
| --- | --- | --- |
| Studio | Scacchiera, mosse SAN e speciali, PGN/FEN, rami, annotazioni | Test M1, smoke con input SAN nel browser |
| Stockfish | Analisi progressiva, MultiPV, partite contro il computer, fallback single-thread, cache e prediction | Test M2, WASM/UCI CLI, 2 thread osservati nel browser gestito |
| Coach | Evidenze, confronto, feedback deterministico, memoria facoltativa, domanda contestuale | Test M3/M3.1, chiamate reali via ASGI e flusso browser con Gemma |
| Game Review | Tre profili, analisi approfondita selettiva, checkpoint, filtri, accuratezza e riepilogo | Test M4, CLI fino a 192 semimosse, revisione breve nel browser |
| Lezioni | 32 lezioni e 156 posizioni, diagnosi, consigli, ripasso e progressi | Test M5/M6, apertura lezione e suggerimento nel browser |
| Finali | Opposizione diretta e ingresso sicuro della torre in settima | 6 posizioni curate e test indipendenti delle mosse attese |
| Avvio e packaging | Server locale unificato, build, pacchetto preliminare e manifest | Suite HTTP, riproducibilità offline e verifica archivio nel report |

Il frontend React usa Chessground per la presentazione e Chess.js per
la legalità. Stockfish emette risultati attraverso lo scheduler condiviso.
Python verifica evidenze e rende le proposizioni composte da Gemma.
SQLite conserva separatamente revisioni, osservazioni e allenamento.

## Aspetti operativi

- Il launcher richiede una build esistente, apre un singolo listener su loopback
  e verifica SQLite e l'istanza Ollama già in funzione. La directory predefinita
  è `.cache/coach`. Il browser è facoltativo. Il launcher chiude il proprio server
  senza intervenire su processi Ollama esterni.
- Gli slot cache interattivi e Game Review condividono il tetto di 16 MiB
  in payload serializzato, con 8 MiB per ciascun insieme e limiti di 128 e
  640 snapshot. La compatibilità delle ricerche resta trasversale. LRU e
  invalidazione mantengono i consueti vincoli su posizione, profilo e qualità.
  Per riprese persistenti si usa il checkpoint di Game Review.
- La prediction segue la prima continuazione Stockfish solo sulla linea viva.
  Il budget è 250 ms per candidato. Il benchmark riporta separatamente costo
  inutilizzato e accessi hit/miss. Il risultato indica una continuazione teorica.
- Gemma riceve le relazioni didattiche ammesse per ogni evidenza. Il prompt chiede
  fino a 3 blocchi automatici o 4 espliciti. Restano 8192 token di contesto
  richiesto e budget 192/384. Il backend valida l'intero piano prima dello
  streaming NDJSON dei blocchi. Il feedback deterministico viene emesso prima
  dell'inferenza.
- L'opposizione verifica la geometria dei due re e il tratto successivo.
  Posizioni con mosse di riserva richiedono una valutazione separata.
  L'attività della torre verifica l'ingresso sulla penultima traversa senza
  cattura legale immediata. Il criterio non assegna un risultato teorico al
  finale. Gli esercizi di migliore mossa globale restano incompleti.
- Il launcher non abilita CORS o proxy forwarding. I gestori locali verificano
  origine e limiti. Un target HTTP privo di slash iniziale è rifiutato.
  Il server di sviluppo Vite resta confinato al loopback, con WebSocket disabilitato.
- La cancellazione applicativa opera sulle tabelle pertinenti. SQLite usa
  journal DELETE e secure_delete nella connessione. La copia e il pacchetto
  escludono anche i file laterali. Recuperabilità su supporti, snapshot o
  backup resta fuori dalle prove.

## Riproduzione e pacchetto

```sh
python scripts/m6/run.py --independent
python scripts/m1/verify-sanitized.py --milestone m6
python scripts/m6/package.py
```

Il verificatore usa il lock npm offline e ricostituisce la wheelhouse locale
prima dell'installazione Python con hash. La copia con indice neutro e storico
vuoto permette il confronto byte a byte senza commit. Il packaging genera un
archivio locale preliminare con USTAR, gzip senza nome o timestamp e un manifest
SHA-256 per sorgenti e dist. Il pacchetto lascia fuori Git, modelli, cache, dati,
ambienti virtuali e dipendenze installate.

Per un futuro rilascio autorizzato servono tutti i gate M6, una revisione
indipendente del contenuto e delle attribuzioni, verifica delle condizioni di
ridistribuzione di Stockfish/NNUE e del corrispondente sorgente, ripetizione del
gate strict sullo storico e sul pacchetto effettivamente destinati al pubblico.
La copia originaria resta esclusa dalla pubblicazione.

## Fonti e licenze

I lock e le distinte in `third_party` coprono React, strumenti TypeScript,
Chessground, Chess.js, Stockfish, pacchetti Python, SVG e relative attribuzioni.
Chessground e Stockfish hanno obblighi GPL. Gli SVG locali provengono dal set
registrato nella distinta. Fixture e lezioni sono sintetiche. Nessun font
remoto è richiesto. Gli URL immutabili e gli hash di Stockfish WASM sono
registrati in `third_party/stockfish.json`. Gemma 4 ha una licenza distinta
pubblicata da [Gemma Docs](https://gemma.ai/resources/apache-2/); i pesi
Ollama restano separati dal pacchetto.

## Copertura dei benchmark

- `scripts/m4/bench.ts --deep-40` e `--stress` per review e cache. Aggiungere
  `--legacy-cache` per la cache originaria.
- `scripts/m6/prediction.ts` su 40 semimosse preesistenti, con finestre di
  inattività artificialmente complete. `--two` misura due candidati.
- `scripts/m6/gemma.py` per ASGI e Ollama reali, con posizioni sintetiche.
- `scripts/m6/gemma_http.py` per streaming HTTP e chiusura lato client.
- `scripts/m5/sqlite_bench.py` per salvataggio e lettura dei progressi.
- `scripts/m6/http_smoke.py` per avvio, porta occupata, SQLite e arresto.

I risultati CLI e ASGI non sostituiscono input→frame e latenza visibile in
browser. Le prove browser gestite non completano la matrice Chromium
Playwright, Firefox, WebKit e touch attendibile.

[Report di accettazione M6](../benchmarks/reports/m6/report.md) ·
[Debito tecnico](10-technical-debt.md)

## Aggiornamento M6.1

Il [report M6.1](../benchmarks/reports/m6-1/report.md) aggiorna i 55 criteri
e i gate. La build resta preliminare. Il coach produce un piano con codici
numerici locali alla richiesta. Il backend decodifica e verifica ogni
proposizione prima della pubblicazione. Il feedback deterministico precede
l'inferenza. Contesto richiesto 8192, output massimo 72 token automatici e
120 espliciti per il piano compatto.

Il catalogo comprende 33 lezioni e 159 esercizi. La lezione di migliore
mossa usa Stockfish WASM single-thread, Hash 64 MiB, MultiPV su tutte le mosse
legali a profondità 10 e 14. Accetta tutte le mosse entro 25 cp a entrambe le
profondità. Scarta posizioni con risultati instabili, con score mate, con
valutazioni estreme o con alternative nella fascia ambigua 26–64 cp.
Il [record dei risultati](../curriculum/best-moves.json) include score e PV.
Le varianti si vedono dopo la risposta o la dimostrazione esplicita.

`scripts/m6_1/stockfish_source.py` verifica sorgenti fissati, hash dei file
distribuiti e reti inizializzate nelle quattro build WASM. I riferimenti sono
in [stockfish-source.json](../third_party/stockfish-source.json). Per la
futura disponibilità del sorgente, conservare l'archivio del porting
individuato dalla ricevuta, le due reti e le istruzioni di build upstream
con Emscripten 6.0.9. La ricompilazione indipendente byte-identica, la verifica
del sorgente per ASM.JS e la conferma delle condizioni complete di
ridistribuzione delle reti restano gate aperti.

Per il pacchetto preliminare successivo usare
`python scripts/m1/verify-sanitized.py --milestone m6 --candidate m6-1` e
`python scripts/m6/package.py --candidate m6-1`. Le prove reali riproducibili
sono in `scripts/m6_1`. Il lancio `offline_gate.py` applica una CSP locale
anche alle risposte del Worker. Il controllo è distinto dalla disconnessione
di rete a livello browser o sistema.

## Aggiornamento M6.2

[Report e criteri M6.2](../benchmarks/reports/m6-2/report.md).
Il coach propone un confronto a radice comune verificato: alternativa
Stockfish, mossa effettiva, due risposte, finestra di lunghezza uguale e
valutazioni dello stesso profilo. Materiale e matto sono osservazioni
limitate alla finestra. Un confronto privo di differenze dimostrabili
esplicita l'incertezza. In analisi libera la domanda comparativa può
attivare le due ricerche mirate con cancellazione della richiesta obsoleta.

Gemma riceve una selezione ridotta di evidenze con conservazione delle
categorie essenziali. Il percorso M6.1 si riproduce con
`scripts/m6_1/gemma_compare.py --variant compact`; per M6.2 aggiungere
`--focused`. Il corpus indipendente con motore reale è
`scripts/m6_2/holdout.py`. Il contesto nominale rimane 8192 e il validatore
respinge piani privi di evidenze supportate o con budget incompatibile.

`scripts/m6_2/source_delivery.py` verifica il rilascio fissato, la rete
Lite ASM.JS nella memoria d'esecuzione e produce un archivio locale con
sorgenti, istruzioni upstream, reti NNUE, licenze e manifest. La
[prova di ricompilazione](../third_party/stockfish-rebuild.json) attesta tutti
i nove binari JS/WASM byte per byte con Emscripten 6.0.9 e Terser 5.51.2.
Per riprodurla usare un albero pulito per variante e `build.js
--strict-em-check` con i flag della ricevuta e un wrapper `make
TARGET_KERNEL=wasm`. In un
eventuale rilascio, associare esplicitamente gli artefatti oggetto
all'archivio del sorgente corrispondente con accesso equivalente e gratuito,
verificando il perimetro definitivo prima della pubblicazione.

Per la build preliminare locale, usare la verifica sanitizzata e poi
il packaging con `--candidate m6-2`. Il gate pubblico resta chiuso.
