# M2 — consolidamento motore locale

| Ambito | Esito |
| --- | --- |
| Implementazione funzionale M2 | PASS |
| Regressioni Node / Python, typecheck, build e licenze | PASS |
| Integrazione React con Stockfish reale, controlli DOM sintetici | PASS, 13 casi nella sessione precedente. Due scenari modificati attendono il browser |
| Benchmark motore reale | PASS, 180 ricerche browser pregresse e 30 ricerche CLI nella sessione di recupero |
| Verifica visiva desktop e viewport stretto | PASS, prova pregressa |
| Matrice E2E completa M1/M2 | PARTIAL |
| File pubblicabili correnti | PASS, audit separato in privacy.json |
| Storico originale | BLOCKED |
| Copia sanitizzata, test, archivio e corrispondenza build | PASS |
| Distribuzione definitiva | BLOCKED per debito E2E obbligatorio |

M2 era autorizzata esplicitamente. M3 non è avviata. Nessuna chiamata Ollama,
nessuna telemetria, servizio cloud o dipendenza aggiunta. Il solo modello
linguistico approvato rimane `gemma4:12b`. M1/M1.1 restano PARTIAL per la
validazione E2E, senza alterare retroattivamente i report precedenti.

## Funzioni e contratti

Stockfish 19.0.1 gira in un Worker dedicato, controllato da un coordinatore module
Worker: parser UCI, replay Chess.js delle PV, SAN, bestmove e ponder legali.
Due thread e Hash 64 MiB iniziali, fallback single-thread; profilo conservativo
esplicito a un thread e Hash 32 MiB. Reti NNUE incorporate e digest verificati;
asset e attribuzioni upstream sono locali. Nessuna modifica alle versioni fissate.

Sono operativi analisi progressiva A/B/C, MultiPV 1/3/5, barra dalla prospettiva
del Bianco anche a tavola ruotata, frecce automatiche distinte dalle annotazioni,
esplorazione PV su copia dello studio, allenamento e computer nei due colori
con tre livelli UCI reali. Lo storico mette in pausa il computer. I terminali
non provocano mosse; modalità, sessione, nodo e revisione invalidano i risultati.

Lo scheduler mantiene un solo job attivo, priorità computer, deduplica con
identità del consumatore, aging, coda limitata e preemption limitata. Lo stop
drena `bestmove` e la barriera `readyok` prima della ricerca successiva; i timeout
terminano il Worker e richiedono riavvio esplicito. Cache LRU di 128 risultati /
16 MiB stimati, chiavi con intero storico e profilo, riuso con budget compatibile.
Prediction limitata alle due candidate e un ply, senza probabilità umane.

Il confronto migliore/giocata usa ricerche dalla stessa radice, profondità
completate comuni, budget e profilo coerenti. Bound e ricerche incompatibili
restano provvisori; matto e centipawn sono separati. Le soglie sono convenzioni
M2 e la stabilità del bestmove non è una confidenza statistica. Python verifica
indipendentemente il contratto delle evidenze; fixture e schema non costituiscono
una nuova funzione coach M3 o una prova matematica della valutazione del motore.

Dettagli operativi e livelli: `docs/09-m2-engine.md`. Architettura e contratti:
`docs/01-architecture.md`, `docs/02-contracts.md`. Inventario: `files.json`.

## Verifiche realmente eseguite

`python3 scripts/m2/run.py`: asset PASS, licenze PASS, **44 test Python PASS**,
**146 test Node PASS**, typecheck/build PASS, audit file PASS. I test includono
M0/M1/M2, privacy, parser, score/bound, trasporto UCI ostile, cancellazione,
preemption, deduplica, cache, provenienza e replay incrociato TypeScript/Python.
Un avviso di deprecazione upstream Python resta presente; nessun errore di suite.

La prima regressione di questa ripresa ha trovato una race nel test di stop:
un timer a zero non garantiva che l'hash asincrono fosse terminato e che il
trasporto avesse inviato `go`. Ora i test stop/concorrenza attendono l'ingresso
esplicito nel job simulato. Il protocollo di produzione resta invariato; la
regressione completa successiva è PASS. La prima verifica della copia ha poi
rilevato un ordine errato nel runner M2: i test server precedevano la build in
un checkout nuovo. Corretto a asset/licenze → build → test. La prova computer
ora richiede anche una mossa effettiva del livello intermedio, oltre a selezionarlo. I trasporti simulati sono controlli
avversariali e non benchmark Stockfish.

La sessione precedente ha registrato il benchmark del motore nel browser
gestito e i risultati della fixture React: **13 casi PASS**, 20 campioni di mossa,
60 cambi di storico, computer nei due colori e nei tre livelli, pausa storica,
terminali, MultiPV, preview, orientamento, riavvio conservativo e cinque cicli
montaggio/distruzione. Zero errori JavaScript e richieste fuori origine rilevati
dalla fixture. Controlli DOM sintetici, distinti dall'input browser attendibile.

Verifica aggiuntiva con tastiera del browser: `e4` applicata, SAN/stato aggiornati,
PV e score reali osservati. Screenshot di contenuto osservati a 1280 px e a
360×800: tavola e pannelli leggibili, pezzi SVG classici pieni, palette approvata,
nessun overflow orizzontale a 360 px (client e scroll entrambi 360). Il viewport
stretto non dimostra touch o emulazione mobile. Screenshot non distribuiti.

Il preflight Chromium della sessione di recupero ha confermato il blocco IPC.
Anche il bind del server locale è stato negato. I runner completi M1/M2, la
nuova prova touch M2 e le due prove React modificate restano da eseguire.
Risultati pregressi separati in `engine.json`, `app.json` e `visual.json`.
I controlli eseguiti nella sessione di recupero sono in `checks.json`.

### Correzioni della sessione di recupero

- La ricerca approfondita e la mossa del computer ricontrollano l'identità
  dopo la generazione asincrona della richiesta e prima dell'inserimento in coda.
- Il computer completa il turno anche con l'analisi automatica disattivata.
  Una regressione Node verifica esattamente una richiesta di gioco. Lo stato
  «sta calcolando» viene azzerato in caso di errore.
- Le esplorazioni PV successive conservano lo studio originale come punto di
  ritorno. La fixture React copre il ritorno dopo due esplorazioni.
- Il runner M2 verifica touch attendibile, assenza di overflow e corrispondenza
  tra la FEN giocata in emulazione mobile e la PV.

## Misure reali

Tempi in ms; mediana e p95 nearest rank. Ogni gruppo motore ha cinque campioni:
thread 1/2, MultiPV 1/3/5, budget 200/700 e tre posizioni. Prima di ogni ricerca:
nuova sessione UCI e Hash azzerata; cache HTTP/compilazione WASM non svuotate.
I budget non sono garanzie di latenza. Nessun dato del dispositivo è pubblicato.

Nella tabella, ogni cella temporale riporta mediana / p95; l'intervallo riguarda
il completamento. Tutti gli estremi, nodi, nodi/s e profondità per gruppo sono
conservati in `engine.json`. Non viene calcolato un p95 globale dai p95 dei gruppi.

| Thread | Posizione | PV | Budget | Prima eval med/p95 | Fine med/p95 | Fine min–max | Profondità min–max | MultiPV complete |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | opening | 1 | 200 | 5.325 / 6.910 | 207.875 / 258.625 | 205.775–258.625 | 13–17 | 5/5 |
| 1 | opening | 1 | 700 | 4.190 / 7.775 | 807.425 / 844.560 | 714.700–844.560 | 16–18 | 5/5 |
| 1 | opening | 3 | 200 | 6.535 / 9.295 | 213.170 / 224.485 | 211.835–224.485 | 10–12 | 5/5 |
| 1 | opening | 3 | 700 | 4.260 / 10.025 | 724.730 / 839.135 | 704.945–839.135 | 12–16 | 5/5 |
| 1 | opening | 5 | 200 | 1.800 / 3.675 | 204.260 / 207.040 | 203.710–207.040 | 13–14 | 5/5 |
| 1 | opening | 5 | 700 | 1.810 / 1.855 | 705.185 / 706.360 | 704.920–706.360 | 16–16 | 5/5 |
| 1 | middlegame | 1 | 200 | 1.760 / 2.565 | 203.100 / 203.955 | 202.625–203.955 | 19–19 | 5/5 |
| 1 | middlegame | 1 | 700 | 1.840 / 1.915 | 703.215 / 703.345 | 702.530–703.345 | 22–22 | 5/5 |
| 1 | middlegame | 3 | 200 | 1.845 / 1.875 | 204.580 / 204.765 | 204.005–204.765 | 13–14 | 5/5 |
| 1 | middlegame | 3 | 700 | 1.910 / 2.290 | 705.700 / 705.840 | 705.045–705.840 | 17–18 | 5/5 |
| 1 | middlegame | 5 | 200 | 1.770 / 2.115 | 205.720 / 206.425 | 205.100–206.425 | 11–13 | 5/5 |
| 1 | middlegame | 5 | 700 | 2.225 / 2.340 | 706.700 / 707.385 | 705.895–707.385 | 16–16 | 5/5 |
| 1 | endgame | 1 | 200 | 1.630 / 2.370 | 202.585 / 202.815 | 201.445–202.815 | 27–28 | 5/5 |
| 1 | endgame | 1 | 700 | 1.795 / 2.440 | 702.785 / 703.135 | 702.645–703.135 | 49–49 | 5/5 |
| 1 | endgame | 3 | 200 | 1.580 / 2.570 | 203.675 / 204.180 | 203.285–204.180 | 18–19 | 5/5 |
| 1 | endgame | 3 | 700 | 1.905 / 2.720 | 705.010 / 705.930 | 704.545–705.930 | 37–38 | 5/5 |
| 1 | endgame | 5 | 200 | 1.625 / 2.865 | 204.255 / 204.905 | 202.875–204.905 | 18–19 | 5/5 |
| 1 | endgame | 5 | 700 | 1.750 / 2.840 | 704.075 / 704.835 | 703.515–704.835 | 33–34 | 5/5 |
| 2 | opening | 1 | 200 | 6.925 / 11.890 | 208.065 / 209.290 | 207.045–209.290 | 17–19 | 5/5 |
| 2 | opening | 1 | 700 | 6.925 / 6.955 | 707.840 / 708.805 | 706.805–708.805 | 20–23 | 5/5 |
| 2 | opening | 3 | 200 | 6.845 / 7.060 | 209.080 / 209.860 | 208.510–209.860 | 14–17 | 5/5 |
| 2 | opening | 3 | 700 | 6.860 / 7.060 | 710.275 / 717.665 | 709.005–717.665 | 17–19 | 5/5 |
| 2 | opening | 5 | 200 | 6.980 / 12.885 | 210.260 / 215.955 | 209.475–215.955 | 12–14 | 5/5 |
| 2 | opening | 5 | 700 | 6.995 / 7.250 | 711.125 / 711.400 | 709.875–711.400 | 17–17 | 5/5 |
| 2 | middlegame | 1 | 200 | 7.010 / 7.350 | 208.400 / 209.560 | 207.945–209.560 | 18–19 | 5/5 |
| 2 | middlegame | 1 | 700 | 7.045 / 7.140 | 708.540 / 709.095 | 707.910–709.095 | 22–23 | 5/5 |
| 2 | middlegame | 3 | 200 | 6.910 / 7.160 | 209.855 / 210.610 | 209.005–210.610 | 14–15 | 5/5 |
| 2 | middlegame | 3 | 700 | 7.230 / 7.565 | 710.905 / 712.065 | 710.100–712.065 | 16–20 | 5/5 |
| 2 | middlegame | 5 | 200 | 6.905 / 7.225 | 210.685 / 211.350 | 210.575–211.350 | 12–15 | 5/5 |
| 2 | middlegame | 5 | 700 | 6.990 / 7.385 | 711.885 / 712.640 | 710.435–712.640 | 16–18 | 4/5 |
| 2 | endgame | 1 | 200 | 6.800 / 7.080 | 207.300 / 207.905 | 206.975–207.905 | 35–39 | 5/5 |
| 2 | endgame | 1 | 700 | 6.995 / 9.000 | 707.355 / 708.765 | 706.940–708.765 | 56–58 | 5/5 |
| 2 | endgame | 3 | 200 | 7.220 / 7.585 | 210.130 / 210.610 | 208.275–210.610 | 20–29 | 5/5 |
| 2 | endgame | 3 | 700 | 7.060 / 7.880 | 709.425 / 711.885 | 708.415–711.885 | 42–47 | 5/5 |
| 2 | endgame | 5 | 200 | 6.840 / 7.740 | 210.320 / 210.760 | 209.115–210.760 | 20–26 | 5/5 |
| 2 | endgame | 5 | 700 | 6.715 / 6.865 | 710.190 / 713.240 | 708.885–713.240 | 40–44 | 5/5 |

179/180 risultati hanno MultiPV completa. Un'iterazione interrotta più recente
rimane esplicitamente parziale, con PV legale; non è stata convertita in cache
completa o classificazione certa. PASS della matrice indica ricerche terminate
e linee valide, non completezza di ogni iterazione.

Le latenze della prima PV e della prima candidata sono conservate separatamente
nel JSON; possono coincidere con la prima valutazione perché derivano dallo
stesso messaggio UCI valido. L'inizializzazione osservata nel run esportato ha
un solo campione a due thread / Hash 64 MiB: 280.885 ms; non è una stima del
cold start senza cache né una distribuzione rappresentativa.

| Metrica | n | Mediana | p95 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| Motore senza cache | 5 | 207.815 | 209.240 | 207.165 | 209.240 |
| Hit cache | 5 | 0.020 | 0.030 | 0.015 | 0.030 |
| Hit prediction | 5 | 0.015 | 0.025 | 0.010 | 0.025 |
| Miss prediction | 5 | 207.625 | 208.835 | 206.465 | 208.835 |
| Cancellazione con drenaggio | 5 | 0.395 | 1.185 | 0.360 | 1.185 |
| Preemption → risultato computer | 5 | 208.615 | 209.080 | 206.945 | 209.080 |
| UI: eval_ms | 20 | 3.620 | 4.310 | 3.205 | 4.335 |
| UI: pv_ms | 20 | 3.620 | 4.310 | 3.205 | 4.335 |
| UI: best_ms | 20 | 3.620 | 4.310 | 3.205 | 4.335 |
| UI: input_ms | 20 | 8.300 | 9.230 | 7.320 | 9.375 |
| UI: load_ms | 7 | 8.320 | 8.770 | 5.850 | 8.770 |
| UI: navigation_ms | 60 | 8.405 | 9.405 | 7.410 | 9.425 |

Cinque preemption reali e cinque cancellazioni consecutive PASS. Il test di
prediction costruisce cinque hit e cinque miss: riuso 5/10, **non** probabilità
di gioco umano. Le misure cache riguardano il completamento dello scheduler in
memoria; non includono il rendering della UI.

Le misure UI usano controlli DOM sintetici mentre gira il motore reale. `load_ms`
è mount React → frame, senza navigazione e inizializzazione isolata; `input_ms`
è pointerup sintetico → rAF. Eval/PV/candidata sono tempi del servizio fino al
primo risultato valido dopo la mossa; non equivalgono al primo pixel mostrato.
Il ritardo fisico di touch/display non è misurato. La navigazione ha 60 campioni.
Non confrontare questi campioni sintetici con latenze native M1 come prova
controllata di miglioramento o regressione.

### Benchmark di recupero in CLI

WASM Stockfish reale in un processo locale, attraverso il trasporto UCI e lo
scheduler di produzione. Hash 64 MiB, profili a uno e due thread, tre posizioni
e cinque ripetizioni per profilo e posizione con MultiPV 3 e budget 200 ms.
Sono terminate tutte le 30 ricerche, 28 con iterazioni MultiPV complete. Sono
state giocate 12 semimosse legali sui due profili e sui tre livelli. Cinque
cancellazioni sono state drenate. Le latenze partono dopo l'avvio del motore.
La prima candidata indica l'arrivo della rank 1.

| Metrica | n | Mediana | p95 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| Prima eval / prima PV (ms) | 30 | 6.095 | 7.054 | 1.419 | 11.529 |
| Prima candidata (ms) | 30 | 6.098 | 7.054 | 1.42 | 11.53 |
| Completamento (ms) | 30 | 206.523 | 214.008 | 202.868 | 214.293 |
| Profondità | 30 | 14 | 27 | 13 | 30 |
| Nodi/s | 30 | 1829162 | 7537843 | 846293 | 7774080 |
| Cancellazione e drenaggio (ms) | 5 | 0.221 | 0.596 | 0.201 | 0.596 |
| Hit cache (ms) | 5 | 0.014 | 0.02 | 0.011 | 0.02 |
| Hit prediction (ms) | 5 | 0.012 | 0.067 | 0.011 | 0.067 |
| Miss prediction (ms) | 5 | 208.248 | 210.11 | 207.532 | 210.11 |

Il campione controllato ha prodotto 5 hit prediction su 10 richieste. Nel
campione, la mediana del riuso è stata 0,012 ms contro 208,248 ms per i miss.
Le soglie di 50 ms per la cache, 300 ms per la prima valutazione e 500 ms per la
prima PV sono state rispettate nel campione CLI. Per input→frame, il p95
pregresso di 9,230 ms riguarda eventi sintetici nel browser. Il target di 16,7 ms
resta da misurare sul percorso attendibile della matrice E2E.

## Privacy e copia indipendente

L'audit controlla albero, staged, non tracciati pubblicabili, oggetti Git anche
irraggiungibili, riferimenti/reflog, metadati, lockfile, bundle e source map.
I valori sensibili non sono riprodotti. Lo storico originale mantiene sei commit
con rilievi identificativi e contenuti ambientali storici: pubblicazione BLOCKED.
Nessun commit, riscrittura o push effettuato nell'originale; remoti e identità
Git globale restano invariati. Sono preservate tutte le attribuzioni upstream.

La verifica indipendente usa `python3 scripts/m1/verify-sanitized.py --milestone m2`.
La copia ha un indice neutro e zero commit. Venv e node_modules sono separati,
con installazioni offline verificate dai lockfile. Sono stati verificati
parità dei sorgenti, build byte per byte, regressioni e archivio sorgente dal
checkout sanitizzato. Le source map risultano disabilitate nella build.

## Criteri e limiti residui

| Criterio M2 | Esito e prova |
| --- | --- |
| Motore WASM locale e profilo 2 thread/64 MiB | PASS, run reale e manifest |
| PV/SAN/bestmove/ponder legali | PASS sul corpus reale; casi ostili unitari |
| POV, bound, matto, orientamento | PASS unità e fixture UI |
| Assenza contaminazione e drenaggio | PASS unità, Worker reale e 60 cambi UI; matrice CLI residua |
| Computer nei due colori e livelli reali | PASS fixture UI con Stockfish |
| Analisi progressiva, MultiPV, preview, frecce | PASS fixture UI e osservazione reale |
| Scheduler, cache, deduplica, prediction | PASS controlli sintetici e benchmark reale separati |
| Contratto evidenze e replay incrociato | PASS TypeScript/Python e schema |
| Reattività UI | PASS nel campione sintetico; touch fisico e trace completi non misurati |
| Lifecycle | PASS cinque cicli attivi; heap/RSS/GPU non profilati |
| Tastiera e layout stretto | PASS verifica reale; non equivale a emulazione mobile |
| Touch attendibile, emulazione mobile, E2E CLI | BLOCKED, debito obbligatorio. Provato l’avvio CLI, con esito IPC negato |
| Browser diversi da quello gestito | NOT_RUN |
| Test, build, privacy e archivio della copia sanitizzata | PASS |

Rimangono aperti memoria effettiva Worker/WASM, profiling long task completo,
matrice browser, campione prediction ristretto e debito E2E obbligatorio. Nessuna
prova di rilascio GPU o soluzione al troncamento Gemma viene dichiarata: M2 non
chiama il modello. In M3 servirà un budget di contesto senza troncamento silenzioso.
Registro e criteri di chiusura: `docs/10-technical-debt.md`.

**M2: implementazione funzionale PASS, validazione E2E PARTIAL; distribuzione
definitiva BLOCKED.** Proseguire soltanto con verifiche/consolidamento M2;
M3 richiede approvazione separata.

Titolo Conventional Commits proposto:
`feat: integrate local Stockfish analysis and computer play`
