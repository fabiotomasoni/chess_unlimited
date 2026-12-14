# M5 — Istruttore didattico e allenamento adattivo

| Ambito | Esito |
| --- | --- |
| M5 complessiva | PARTIAL |
| Funzionale | PASS per il percorso didattico deterministico verificato in CLI e ASGI; copertura avanzata PARTIAL |
| E2E e verifica visiva | PARTIAL. Preflight Chromium bloccato dall'IPC e bind loopback negato |
| Gemma reale | Non verificata. Servizio locale irraggiungibile |
| Idoneità alla distribuzione | BLOCKED per Gemma, verifiche browser e storico originale |
| Privacy e copia sanitizzata | PASS per albero corrente, build, archivio e regressioni offline |

## Funzioni e file

- `curriculum/` contiene 30 concetti disponibili, 30 schede di lezione
  funzionanti nel percorso deterministico e 150 esercizi in 150 posizioni
  distinte. La selezione sintetica esclude diagrammi duplicati e i vecchi
  corpus. Le schede sono originali e coperte dalla licenza del repository.
- `apps/web/src/features/learning/` offre lezioni guidate, comparative e
  interattive, esercizi singoli, ripassi, piani, diagnosi facoltativa,
  progresso, tentativi da posizioni e dai risultati M4. La scacchiera M1
  è riusata in una sessione separata. In prova non si mostrano linee engine,
  frecce risolutive o commenti del modello.
- `apps/backend/src/chess_coach/learning.py` e `learning_proof.py` aggiungono
  controlli ASGI e tabelle SQLite al database privato. L'analisi M3/M4
  e il motore M2 rimangono compatibili. Nessuna dipendenza aggiunta.
- `tests/m5/` verifica curriculum, scenari, percorsi, stato, protezione dei
  tentativi, integrazione e riferimenti. `scripts/m5/` contiene audit del
  catalogo, regressioni, benchmark e prova browser predisposta.
  `docs/13-m5-learning.md` documenta architettura, algoritmi e limiti.

Le mosse sono validate da Chess.js nel client. Le prove vengono ricalcolate
in Python indipendente e includono tutte le soluzioni rispetto all'obiettivo.
Per il matto entro due si enumerano tutte le difese legali e si ammettono
tutti i matti dopo ciascuna difesa. Un test incrociato rigioca le linee in
Chess.js. Regole di apertura e strategia attestano una proprietà locale,
come sviluppare un minore con sostegno, non l'ottimalità globale.
Sono preservate le 281 posizioni M3.1/M4.

### Esempi e casi limite

- «Il salto del cavallo» permette una dimostrazione a passi e una prova sulla
  stessa geometria. Dopo aver visto la mossa, il tentativo è assistito.
- «Promuovere un pedone» ammette tutte le promozioni legali compatibili.
  «Matto in una mossa» accetta più matti. Nella prova a due mosse il
  giocatore deve continuare dopo la risposta legale mostrata.
- Il feedback distingue legalità ed esito. Una mossa può dare scacco ma
  risultare insufficiente per l'obiettivo matto. Il messaggio immediato
  riporta la mossa e la conseguenza osservabile.
- La revisione può riproporre il matto mancato o una difesa contro la cattura
  immediata di un pezzo. Richiede il colore da studiare. L'errore originale
  non viene attribuito al proprietario. Prove avversariali respingono
  terminali, lato non corrispondente, mossa originale illegale, mossa
  originale già risolutiva e posizione senza opportunità.
- Restano incompleti gli obiettivi di migliore mossa globale, opposizione,
  regola del quadrato, finali di torre e sacrifici con compensazione.
  Brillante rimane indisponibile. I 30 riferimenti Stockfish misurano
  ricerche reali su posizioni del catalogo. Non sostituiscono la prova
  deterministica di ogni obiettivo.

### Modello didattico e persistenza

Le competenze usano esiti osservabili, errori, aiuti, autonomia, ultima
prova, difficoltà e osservazioni M3 quando consentite. Il livello dichiarato
rimane distinto dalla diagnosi e dalle competenze. Le sette simulazioni
sintetiche coprono principianti, intermedi, difficoltà tattiche e nei
finali, poche osservazioni, progresso graduale e aiuti frequenti. I test
controllano prerequisiti, scelta libera, variazione della difficoltà
consigliata, diversità del piano e scadenze. Non misurano apprendimento umano.

I consigli prioritizzano ripassi scaduti e difficoltà documentate. Due
soluzioni autonome in posizioni distinte sbloccano un prerequisito.
Il piano variabile assegna 2–4 minuti stimati per blocco e riserva un minuto
al riepilogo. Il ripasso usa gli intervalli 1, 3, 7, 14, 30 e 60 giorni
per autonomie in giornate UTC diverse. Gli esiti assistiti azzerano
la serie, la difficoltà 3 restringe gli intervalli e il consolidamento
richiede tre successi distribuiti e almeno due posizioni autonome.

SQLite conserva sessioni ed eventi versionati solo dopo opt-in. Ripresa
tramite replay, retry idempotenti, controllo del numero di eventi e limite
di crescita. La revoca interrompe le registrazioni e la cancellazione
esplicita elimina i dati didattici e compatta il database. M3 e M4
rimangono intatti. I piani e le competenze sono derivati, non copie
ridondanti. Il catalogo statico resta fuori dalle tabelle private.

Il problema M4 Approfondito rimane documentato. Il campione richiedeva
147 ricerche per passaggio contro 128 posti in cache, con espulsione
sequenziale e zero hit al secondo passaggio. In M5 la generazione non
richiede ricerche e l'approfondimento di un esercizio da revisione riusa
il pacchetto M4 compatibile. Il catalogo ricorre allo scheduler condiviso
solo per approfondimento esplicito. Nessuna espansione della cache M4.

## Prove, misure e difetti

**160 test Node e 414 test Python**, catalogo rigenerato e confrontato,
build, typecheck, asset, licenze e privacy. I test includono ripresa,
consenso, concorrenza, replay, soluzioni multiple, prerequisiti, sette
percorsi sintetici e fedeltà delle varianti Stockfish. Corretti la
distinzione tra SAN e UCI, l'idempotenza del primo evento generato e il
credito autonomo dopo esposizione. La ricostruzione del profilo proietta
le azioni già validate. Il replay della scacchiera a ogni aggiornamento
aveva prodotto un p95 locale di circa 270 ms su 300 tentativi.

| Operazione | N | Mediana ms | p95 ms |
| --- | ---: | ---: | ---: |
| Apertura posizione | 300 | 1,0155 | 1,8656 |
| Verifica e feedback | 300 | 0,9192 | 1,7076 |
| Generazione deterministica | 300 | 1,1040 | 1,2830 |
| Aggiornamento competenze | 300 | 0,0975 | 0,1714 |
| Selezione esercizio | 300 | 0,0064 | 0,0116 |
| Piano | 300 | 0,0220 | 0,0396 |
| Stockfish cache fredda | 30 | 12,3898 | 30,9597 |
| Stockfish cache calda | 30 | 0,0016 | 0,0062 |
| Cancellazione logica | 10 | 0,0029 | 0,0560 |
| SQLite scrittura | 150 | 0,3711 | 0,4375 |
| SQLite lettura | 30 | 0,2520 | 0,2914 |

Le misure Node usano una sessione artificiale prolungata, non il rendering.
Il benchmark Stockfish usa UCI WASM reale a un thread, Hash 64 MiB,
profondità limite 8 e MultiPV 3. Il warm pass è sullo stesso campione da
30 posizioni. La cancellazione misurata è quella logica dei ticket in
coda, senza attestare rilascio GPU. I test SQLite usano un database
temporaneo e 150 tentativi sintetici. Minimi e massimi sono nei JSON.

Il preflight conferma Ollama irraggiungibile, bind loopback negato e IPC
Chromium bloccato. Restano non eseguite inferenza applicativa, qualità
didascalica del modello, ritenzione, streaming reale, contesa e rilascio
risorse. La prova Playwright M5 è predisposta ma la UI, il touch, il
mobile, la compatibilità browser e la profilazione restano non verificati.

## Accettazione M5

| N. | Criterio | Esito e prova |
| ---: | --- | --- |
| 1 | Curriculum | PASS, 30 concetti con prerequisiti aciclici |
| 2 | Modello competenze | PASS, replay, date e autonomia con test |
| 3 | Diagnosi | PARTIAL, percorso e regola deterministica verificati, interfaccia reale aperta |
| 4 | Lesson Engine | PASS nei test di stato e replay |
| 5 | Guidate | PASS dimostrazioni legalmente riproducibili in CLI |
| 6 | Interattive | PASS tentativi ed esiti nei test |
| 7 | Comparative | PASS proprietà e confronto di mosse legali nel percorso deterministico |
| 8 | Exercise Engine | PASS per gli obiettivi implementati |
| 9 | Soluzioni | PASS 150 prove Python e replay TypeScript |
| 10 | Soluzioni multiple | PASS promozioni, matti e difese esaustive nel matto in due |
| 11 | Generazione | PARTIAL, prove concrete di matto e difesa, gamma non esaustiva |
| 12 | Esercizi da partite | PASS radice, colore e rifiuto delle opportunità non provate |
| 13 | Suggerimenti | PASS quattro livelli e chiusura dopo rivelazione |
| 14 | Feedback | PASS immediato di dominio e misurato in CLI |
| 15 | Gemma | PARTIAL percorso integrato, reale non verificato |
| 16 | Validazione AI | PARTIAL riuso dei test M3, modello reale non verificato |
| 17 | Adattamento | PASS nei sette scenari sintetici |
| 18 | Ripetizione | PASS con orologio controllabile |
| 19 | Piano | PASS budget, diversità e prerogative |
| 20 | Catalogo lezioni | PASS, 30 schede utilizzabili |
| 21 | Catalogo esercizi | PASS, 150 prove e 150 diagrammi distinti |
| 22 | Correttezza contenuti | PASS per gli obiettivi circoscritti, copertura avanzata parziale |
| 23 | Dashboard | PARTIAL dati e progressi verificati, verifica visiva aperta |
| 24 | SQLite | PASS ASGI, ripresa e transazioni |
| 25 | Migrazioni | PASS tabelle aggiunte, separazione da M3/M4 e filtraggio versioni |
| 26 | Consenso e cancellazione | PASS con revoca, cancellazione e isolamento |
| 27 | Game Review | PARTIAL adattatore verificato, flusso browser aperto |
| 28 | Scheduler e cache | PASS richieste riusate in CLI e nessuna ricerca obbligatoria |
| 29 | Senza Ollama | PASS core deterministico e persistente senza inferenza |
| 30 | Simulazioni | PASS, sette traiettorie sintetiche |
| 31 | Test | PASS Node, Python, corpus e avversariali |
| 32 | Benchmark | PARTIAL misure locali eseguite, browser e Gemma assenti |
| 33 | Regressioni M0-M4 | PASS suite eseguite, E2E precedente invariato |
| 34 | Build e typecheck | PASS |
| 35 | Grafica | PARTIAL asset e componenti preservati, UI nuova nel browser non verificata |
| 36 | Stack | PASS, nessuna dipendenza aggiunta |
| 37 | Privacy | PASS per file e build; storico originale bloccato |
| 38 | Copia sanitizzata | PASS offline con parità, archivio e regressioni |
| 39 | Documentazione | PASS |
| 40 | Debito tecnico | PASS, vincoli e verifiche aperte documentati |

**Raccomandazione M6.** Attendere almeno la prova applicativa di Gemma e gli
E2E di lezioni, revisione e coach su browser reale, compresi touch e mobile,
prima di considerare la distribuzione. Nessun commit, push o modifica dei
remoti. M6 non avviata.

Titolo proposto `feat: add adaptive chess lessons and local practice`.
