# M3.1 — Consolidamento del coach

| Ambito | Esito |
| --- | --- |
| M3.1 e M3 aggiornata | PARTIAL |
| Correttezza deterministica | PASS sui riferimenti e sulle regressioni eseguite |
| Qualità didattica | PASS per gli esempi deterministici verificati. PARTIAL complessiva |
| Memoria SQLite | PASS per le due categorie implementate, migrazione e cancellazione |
| Gemma reale | BLOCKED, servizio offline e bind negato |
| Validazione E2E | PARTIAL, Chromium bloccato dall'IPC e bind applicativo negato |
| Privacy dei file correnti e della build | PASS |
| Copia sanitizzata alle stesse revisioni dei file | PASS |
| Distribuzione | BLOCKED, debito E2E. storico originale identificativo |

## Funzioni preservate e correzioni

Restano operative nei percorsi verificati scacchiera, motore M2, scheduling
e cancellazione, analisi della mossa, feedback immediato, pannello locale,
preferenze e persistenza. Nessuna dipendenza aggiunta. Il profilo iniziale Web
resta a 2 thread, Hash 64 MiB, con fallback single-thread. La verifica di asset
e licenze conserva la palette e gli SVG approvati.

- Il coach distingue attacco geometrico, cattura legale, risultato di una
  singola PV e confronto con una risposta alternativa. Un saldo materiale
  viene calcolato su finestre di pari lunghezza. La classificazione in
  centipawn resta una stima attribuita a Stockfish.
- La geometria viene calcolata dopo la mossa legale. L'apertura di un raggio
  e un secondo attacco nuovo sono registrati separatamente. La forchetta
  neutralizzata da una risposta legale resta geometrica. Terminali e arrocco
  vengono verificati con stato e storia della posizione.
- Il feedback risponde con priorità alla domanda, mantiene il tema per una
  richiesta di semplificazione e dichiara quando manca un confronto concreto.
  L'annullamento di una domanda interrompe anche la sua ricerca Stockfish.
- Il renderer respinge proposizioni estranee all'evidenza, campi aggiunti,
  chiavi duplicate, tag inatteso e output troncato. Il feedback deterministico
  viene consegnato subito, mentre i blocchi AI vengono rilasciati dopo il piano
  validato. Il prompt conserva le categorie di evidenza essenziale prima della
  cronologia facoltativa e include le SAN nel budget.
- La memoria salva soltanto mosse immesse in allenamento. Schema SQLite v2:
  posizione, mossa, partita, categoria, evidenza con metodo e condizioni,
  versione del rilevatore. Tre osservazioni deduplicate attivano la priorità
  didattica della categoria. Le osservazioni v1 sono conservate ma non
  conteggiate senza riesame. Verificate disattivazione, cancellazione e assenza
  di journal/WAL residui nelle fixture sintetiche.

### File di riferimento

Backend in `apps/backend/src/chess_coach/` e interazione in
`apps/web/src/features/coach/CoachPanel.tsx`, `apps/web/src/app/main.tsx`
e `apps/web/src/engine/service.ts`. Corpus e test in `tests/m3/`.
Benchmark e replay Stockfish in `scripts/m3/bench.py` e
`scripts/m3/reference.py`. README, AGENTS, roadmap, contratti, privacy,
debito tecnico e guida del coach documentano il consolidamento.

### Categorie di memoria

1. `capture_after_error`: perdita comparabile di almeno 90 centipawn, cattura
   di pezzo nella prima risposta mostrata e saldo di catture peggiore rispetto
   alla finestra alternativa. L'evidenza riguarda le PV disponibili.
2. `missed_mate_in_one`: esisteva una mossa legale di matto immediato nella
   posizione precedente e la mossa effettivamente giocata non dava matto.

I dati non attribuiscono Elo. Minacce ignorate, forchette subite ed errori di
sicurezza del re restano fuori dai conteggi senza criteri sufficienti.

## Corpus, accuratezza e qualità

169 posizioni distinte: 70 aperture, 50 mediogiochi, 16 finali, 10 tattiche,
9 terminali, 8 ingannevoli, 4 strategiche e 2 equilibrate. Verificati 135
riferimenti di cattura, 19 di arrocco e 8 di matto in una mossa. Nei confronti
delle liste legali nessun falso positivo o falso negativo osservato. In due
fixture iniziali il cavallo non attaccava entrambi i bersagli dichiarati:
i riferimenti manuali sono stati corretti e rigiocati. Le prove di forchetta
risultanti includono la ricattura esatta in entrambi i colori. I risultati non
stimano la copertura generale di motivi geometrici o strategici: mancano
negativi esaustivi e un oracolo strategico universale.

Stockfish WASM CLI reale su 5 posizioni, a profondità 12, 1 thread e Hash
64 MiB. Due ricerche vincolate hanno confermato `Ne5+ fxe5` e
`Ne4+ fxe4`. Questo controllo è indipendente dall'inferenza linguistica
e non dimostra una combinazione vincente. PV e configurazione sono in
`stockfish.json`.

Esempi verificati:

- «O-O è legale per il Bianco» quando la mossa è generata legalmente.
- «Prima di Qf1, Qf8# dava matto in una mossa», con mossa SAN
  verificata nel test di replay e osservazione deduplicata.
- Dopo `Qa2`, `Rxa2` nella linea mostrata. Dopo `Qd4`, `Kg8` nella
  linea alternativa, con saldo delle catture esplicitamente circoscritto.
  È una fixture di confronto, non una valutazione misurata di quelle mosse.
- In assenza di un confronto concreto, «Le evidenze disponibili non mostrano
  una conseguenza concreta che spieghi la differenza tra le mosse.»

## Test e prestazioni

**149 test Node, 250 test Python**, build, typecheck, asset, licenze e audit
privacy. I test Python comprendono il corpus, validazione ASGI, storage,
trasporto Ollama simulato e avversariali. Verificati nei casi automatici
tag errato o assente, JSON falso o incompleto, mosse non pertinenti,
categorie incompatibili, tentativi di aggiungere colori, case, pezzi, punteggi
o cause, difesa del budget, cancellazione, risposte obsolete e deduplicazione.
Nessuna regressione rilevata nelle suite precedenti.

Venti misure per ciascuna di quattro posizioni sintetiche. Mediana / p95 in ms.
Dati completi, minimi e massimi in `measurements.json`. La validazione usa il
renderer reale con una selezione JSON sintetica. SQLite usa righe locali
distinte. Le misure escludono rete e browser.

| Caso | Estrazione | Feedback | Validazione | Scrittura SQLite | Lettura SQLite |
| --- | ---: | ---: | ---: | ---: | ---: |
| Apertura | 0,4022 / 0,4465 | 0,0198 / 0,0268 | 0,0189 / 0,0275 | 0,5426 / 0,7912 | 0,1120 / 0,1633 |
| Mediogioco | 0,6400 / 0,7025 | 0,0203 / 0,0219 | 0,0175 / 0,0203 | 0,6064 / 0,6743 | 0,1118 / 0,1295 |
| Finale | 0,1810 / 0,2066 | 0,0175 / 0,0195 | 0,0154 / 0,0195 | 0,5254 / 0,6039 | 0,1029 / 0,1216 |
| Tattica | 0,4268 / 0,4615 | 0,0186 / 0,0212 | 0,0157 / 0,0183 | 0,5858 / 0,6636 | 0,1042 / 0,1173 |

Scheduler locale asyncio, 80 iterazioni: mediana / p95 0,0401 / 0,0471 ms
per il rifiuto di quattro contendenti, 0,0500 / 0,0572 ms per la precedenza
di una richiesta esplicita e il rilascio logico del lavoro. La misura non
include Ollama, stallo di rete, GPU o contesa Stockfish/Gemma.

Ollama non risultava raggiungibile. È negato il bind del loopback e Chromium
non ha superato il preflight IPC. Gemma reale, cold/warm, TTFT, token/s, tasso
di conformità reale, ritenzione, contesa, rilascio GPU e profili browser
restano non misurati. La verifica dello schema è distinta dalla qualità dei
contenuti.

## Trenta criteri di accettazione M3 aggiornati

| N. | Criterio | Esito M3.1 |
| ---: | --- | --- |
| 1 | Backend | PASS ASGI. bind live bloccato |
| 2 | Contratto | PASS richieste, NDJSON, replay e typecheck |
| 3 | Tattica | PASS per casi annotati. copertura generale limitata |
| 4 | Strategia | PASS fatti e valori verificati. importanza euristica |
| 5 | Evidenze | PASS schema, replay, legame e confronto |
| 6 | Feedback | PASS deterministico e benchmark |
| 7 | Gemma reale | BLOCKED |
| 8 | Output strutturato | PASS simulato. reale BLOCKED |
| 9 | Validazione semantica | PASS verificatori e casi avversariali |
| 10 | Streaming | PASS ASGI. pipeline completa con browser e Gemma BLOCKED |
| 11 | Contesto | PARTIAL budget e overflow testati, ritenzione reale aperta |
| 12 | Annullamento | PASS cancellazione logica e ricerca. rilascio GPU aperto |
| 13 | Isolamento | PASS revisione, uscita obsoleta e navigazione simulata |
| 14 | Pannello | PARTIAL compilato. browser bloccato |
| 15 | Conversazione | PARTIAL domande e follow-up verificati localmente, Gemma reale aperta |
| 16 | Personalizzazione | PASS livello, semplificazione e memoria verificati localmente |
| 17 | Fallback | PASS senza Ollama |
| 18 | SQLite | PASS migrazione, transazioni, deduplicazione e cancellazione |
| 19 | Memoria | PASS due categorie con criteri e limiti documentati |
| 20 | Benchmark | PARTIAL backend, SQLite e scheduler misurati. modello reale aperto |
| 21 | Correttezza | PASS 169 casi, più 5 riferimenti Stockfish CLI |
| 22 | Avversariali | PASS suite eseguita |
| 23 | Integrazione | PASS ASGI e trasporto simulato. live aperto |
| 24 | Regressioni | PASS suite M0–M3. E2E precedenti PARTIAL |
| 25 | Build e typecheck | PASS |
| 26 | Grafica | PASS asset e palette. viewport/touch reali aperti |
| 27 | Cloud | PASS, nessuna dipendenza remota obbligatoria |
| 28 | Privacy | PASS sui file correnti e artefatti. storico originale BLOCKED |
| 29 | Copia sanitizzata | PASS installazione offline, build, test e archivio |
| 30 | Documentazione e debito | PASS |

Privacy verificata su albero, stage, output di build, lockfile, metadati,
archivio e file esclusi dal rilascio. Lo storico originale rimane bloccato
dal gate strict. Nessun commit, push o modifica dei remoti.

**Raccomandazione su M4.** Attendere almeno una verifica applicativa reale di
Gemma e del coach nel browser prima di autorizzare M4. Questi percorsi
determinano se le spiegazioni e le risposte contestuali rimangono utilizzabili
nel flusso reale. M4 non è stata avviata.

Titolo proposto `fix: consolidate local chess coaching evidence and memory`.
