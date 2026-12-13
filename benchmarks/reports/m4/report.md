# M4 — Game Review

| Ambito | Esito |
| --- | --- |
| M4 complessiva | PARTIAL |
| Esito funzionale | PASS per revisione, ripresa e persistenza nei percorsi CLI e ASGI. Copertura tattica avanzata PARTIAL |
| E2E e verifica visiva | PARTIAL. Chromium bloccato all'avvio e bind locale negato |
| Inferenza applicativa Gemma | Non verificata. Servizio locale irraggiungibile |
| Idoneità alla distribuzione | BLOCKED per verifica Gemma, debito E2E e storico originale |
| Privacy dei file e copia sanitizzata | PASS per file correnti, build, archivio neutro e regressioni offline |

## Funzioni, file e limiti

- `apps/web/src/features/review/` contiene cattura immutabile della partita,
  motore a due passaggi, classificazione, timeline, grafico, statistiche e
  pannello delle spiegazioni. `apps/web/src/app/main.tsx` apre e chiude la
  revisione rispetto allo studio. `apps/web/src/engine/` integra le code
  review e la precedenza dei lavori interattivi.
- `apps/backend/src/chess_coach/review.py` aggiunge archivio SQLite opt-in,
  checkpoint contigui, ripresa, confronto della revisione attesa, verifica
  dei pacchetti e cancellazione. `app.py`, `api.py`, `coach.py` e `storage.py`
  riusano accesso locale, coach e consenso. Sintesi e statistiche sono
  ricostruite dai checkpoint. I commenti AI non vengono persistiti.
- `tests/m4/` contiene casi, partite, PGN neutro, regressioni Node e test
  ASGI. `scripts/m4/` contiene runner, benchmark e prova browser. Il
  verificatore della copia sanitizzata supporta M4. Il gate privacy estende
  la verifica ai metadati identificativi delle intestazioni PGN.
- Aggiornati README, AGENTS, architettura, contratti, roadmap, fonti,
  privacy, validazione, debito e guida `docs/12-m4-review.md`. Nessuna
  dipendenza aggiunta. Il profilo Web parte da due thread e Hash 64 MiB
  con fallback single-thread.

La scansione mostra le righe disponibili prima dell'approfondimento.
La profondità, il budget, il grado e la stabilità restano visibili come
metadati. La prova di non mutazione copre la cattura della linea viva
mentre lo studio mostra una posizione precedente. Matto, patta e risultato
dichiarato sono distinti. Le ricerche locali richiedono una sola istanza
Stockfish già condivisa con l'app. Il profilo Rapido esplora a d6/d9,
Standard a d8/d12 e Approfondito a d10/d15.

### Classificazione e accuratezza

Disponibili Migliore, Ottima, Buona, Imprecisione, Errore, Grave errore,
Forzata e Indeterminata. Le classi possono essere provvisorie. Il confronto
richiede radice, budget, profondità, profilo e bound compatibili.
L'impatto è il calo positivo di `100 × tanh(cp / 400)` dal punto di vista
di chi muove. Il punteggio finale è la media arrotondata di `100 − impatto`.
La copertura è visibile per colore e fase. Mosse forzate, matto, terminali
e confronti incerti non entrano nell'indice. Una posizione già ampiamente
vinta o persa attenua l'impatto marginale. Le soglie, la fase materiale
e i limiti sono descritti nella guida M4.

La classe Brillante resta indisponibile. Il segnale sperimentale di
sacrificio candidato richiede concessione effettiva nella linea, mancato
recupero entro la variante, stabilità, impatto piccolo, compensazione
favorevole e almeno un'altra candidata MultiPV. È distinto dal recupero
materiale e dal semplice cedimento. Manca una prova sufficiente della
compensazione contro tutte le risposte plausibili.

### Evidenze, memoria ed esempi

Le PV riproducono promozioni, matto, scacco scoperto, doppio scacco, matto
sulla traversa di fondo, ricatture, scacco intermedio e sgombero osservato.
La cattura di un difensore con bersaglio senza difesa geometrica resta un
pattern, non un guadagno dimostrato. Il coach riusa le evidenze M3 per
forchette, inchiodature, infilate e attacchi scoperti. Il catalogo di
deviazioni, adescamenti, sovraccarichi, interferenze, raggi X e intrappolamenti
resta incompleto.

- Dopo `f3 e5 g4 Qh4#`, il grafico riceve una posizione terminale di vittoria
  del Nero, senza conversione in centipawn. La prova CLI termina con tutte
  e quattro le righe. Il risultato dichiarato dopo `e4 e5` è un caso separato.
- La promozione `a7a8q` ripete la mossa legale su una FEN personalizzata.
  Arrocco, en passant e stallo sono stati verificati nelle prove CLI brevi.
- Un matto in una disponibile prima della mossa è verificabile senza
  inferenza. Il materiale nella variante alternativa e una risorsa verso
  l'equilibrio sono descritti entro la finestra di ricerca.
- La memoria conserva `capture_after_error` e `missed_mate_in_one`. Dal
  pannello si può collegare un'evidenza a una mossa effettivamente inserita
  in allenamento nella sessione viva, con consenso M3. L'ASGI conferma la
  deduplicazione rispetto all'identità originaria e il rispetto dell'opt-out.
  Partite importate, computer e rami ipotetici non vengono assegnati al giocatore.

## Corpus e verifiche

Conservate le 169 posizioni M3.1. Sono state aggiunte 112 posizioni distinte
con riferimenti indipendenti python-chess per legalità, FEN, SAN e risultato,
distribuite su dieci partite sintetiche. Il runner comprende partite
brevi, 40, 80, 120 e 192 semimosse, matto, stallo, promozione, arrocco,
en passant e risultato dichiarato. I test comparativi separati coprono
posizioni già vinte o perse, profondità discordanti, bound, mossa forzata
e cancellazione durante un job.

40 riferimenti Stockfish WASM reali a radici successive con profilo Standard
e Hash 64 MiB in CLI a un thread. Le PV migliori e vincolate pubblicate
in `references.json` sono state rigiocate indipendentemente con python-chess.
Nessun falso positivo o negativo rilevato per FEN, SAN o risultato negli
oracoli della fixture. Non esiste una misura esaustiva di precisione e
richiamo dei motivi avanzati. Le classificazioni provvisorie del campione
Stockfish restano esplicite nella tabella e nel JSON.

**155 test Node, 257 test Python**, build, typecheck, asset, licenze e audit.
I test Node con trasporti iniettati coprono regressione di stato, ripresa,
cancellazione, PV, scala dello score, sincronizzazione con il dominio e
cache. I test ASGI verificano checkpoint, deduplica, profilo, rimozione,
integrità SQLite, tentativo di punteggio privo di prova e origine
inattendibile. L'integrazione browser reale è non eseguita. Il preflight
ha riprodotto il diniego IPC e il bind loopback negato. Qualità di
`gemma4:12b`, streaming applicativo reale, contesa e rilascio GPU sono
non verificati. Nessun risultato M1–M3 è stato promosso retroattivamente.

## Benchmark

Stockfish WASM 19 CLI, un thread, Hash 64 MiB, scheduler e ReviewEngine di
produzione. Una sessione per combinazione fredda e calda. «Calda» indica
il secondo passaggio con la cache residua. La durata include ricerca
finale, quando necessaria, e approfondimento, senza rete, rendering browser
o scritture SQLite nel percorso cronometrato. Tempi in ms. Le distribuzioni
per semimossa, con mediana, p95, min e max, sono in `measurements.json`.
`smoke.json` conserva lo smoke reale CLI delle partite brevi.

| Ply | Profilo | Cache | Prima riga | Scansione | Completa | Ply/s | Mediana profondità | Hit / richieste |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 40 | Rapido | fredda | 17,0 | 414,1 | 753,2 | 53,1 | 9 | 0/127 |
| 40 | Rapido | calda | 0,9 | 39,8 | 74,1 | 539,9 | 9 | 127/127 |
| 40 | Standard | fredda | 29,4 | 638,9 | 2417,9 | 16,5 | 12 | 0/125 |
| 40 | Standard | calda | 1,0 | 49,3 | 104,3 | 383,4 | 12 | 125/125 |
| 40 | Approfondito | fredda | 46,8 | 1043,6 | 24678,8 | 1,6 | 15 | 0/147 |
| 40 | Approfondito | calda | 61,8 | 1135,5 | 27404,0 | 1,5 | 15 | 0/147 |
| 80 | Rapido | fredda | 8,2 | 916,3 | 1799,5 | 44,5 | 9 | 0/265 |
| 80 | Rapido | calda | 4,7 | 871,3 | 1672,0 | 47,8 | 9 | 0/242 |
| 120 | Rapido | fredda | 7,4 | 1484,4 | 3080,5 | 39,0 | 9 | 0/349 |
| 120 | Rapido | calda | 6,7 | 2465,5 | 4179,1 | 28,7 | 9 | 0/352 |
| 192 | Rapido | fredda | 8,7 | 5007,8 | 7227,3 | 26,6 | 6 | 0/526 |
| 192 | Rapido | calda | 6,5 | 4631,3 | 7031,5 | 27,3 | 6 | 0/520 |

La cache entra o esce dal proprio limite di 128 elementi a seconda del
numero di ricerche distinte. Sul campione da 40, Rapido e Standard hanno
beneficiato del secondo passaggio. Approfondito e le partite più lunghe
non hanno conservato i risultati in ordine utile al secondo passaggio.
La cache non è una garanzia di accelerazione.

Classificazione ed estrazione motivi su PV reali con metadati ricostruiti: 800 campioni, mediana / p95 1,747 / 2,931 ms.
Annullamento in volo con drain: 3,112 / 3,862 ms. Ripresa e prima riga: 7,405 / 10,448 ms. Tre campioni per ciascuna prova.

| Ply | SQLite scrittura mediana / p95 ms | Lettura checkpoint mediana / p95 ms |
| ---: | ---: | ---: |
| 40 | 0,791 / 0,958 | 0,343 / 0,357 |
| 80 | 1,190 / 1,283 | 0,623 / 0,669 |
| 120 | 1,671 / 1,770 | 0,938 / 1,002 |
| 192 | 2,479 / 2,657 | 1,682 / 1,895 |

## Accettazione M4

| N. | Criterio | Esito e prova |
| ---: | --- | --- |
| 1 | Game Review Engine | PASS, percorso CLI con scheduler reale |
| 2 | Revisione integrale | PASS, 10 partite di riferimento incluse 192 semimosse |
| 3 | Pipeline progressiva | PASS, prime righe, scansione e approfondimenti misurati |
| 4 | Profili | PASS, confronto dei tre profili a 40 semimosse |
| 5 | Pausa, cancellazione e ripresa | PASS nei test con trasporto iniettato, ripresa SQLite e latenza CLI |
| 6 | Cache | PASS, hit misurati su Rapido e Standard. Beneficio dipendente dalla capienza |
| 7 | Valutazioni comparabili | PASS per radice, bound e profondità verificati. Esiti incerti separati |
| 8 | Classificazione avanzata | PASS per le classi documentate e le guardie posizionali |
| 9 | Mosse forzate | PASS, una sola risposta legale |
| 10 | Brillanti | PARTIAL, segnale sperimentale dei sacrifici. Categoria brillante non disponibile |
| 11 | Tattica avanzata | PARTIAL, motivi elencati e PV verificabili. Catalogo incompleto |
| 12 | Opportunità mancate | PARTIAL, matto in uno verificato e linee comparabili. Pattabilità profonda non provata |
| 13 | Momenti critici | PASS con criteri di valutazione e opportunità espliciti |
| 14 | Accuratezza | PASS, formula originale, copertura ed esclusioni |
| 15 | Statistiche | PASS, distribuzioni per lato e fase, copertura e andamento |
| 16 | Fasi | PASS per l'euristica documentata |
| 17 | Grafico | PARTIAL, implementato e controllato nel dominio. Prova browser bloccata |
| 18 | Sincronizzazione | PARTIAL, posizione verificata nel dominio. Prova grafico-scacchiera non eseguita |
| 19 | Navigazione errori | PARTIAL, comandi compilati. Prova browser non eseguita |
| 20 | Coach | PARTIAL, replay e integrazione API M3. Browser non verificato |
| 21 | Feedback deterministico | PASS, dati immediati e sintesi senza Ollama |
| 22 | Spiegazioni AI | Non verificato con modello reale |
| 23 | Riepilogo | PASS, momenti, fasi, classificazioni e sintesi ricostruibili |
| 24 | SQLite | PASS, schema, checkpoint, concorrenza e cancellazione. Commenti AI transitori |
| 25 | Memoria | PASS per le due categorie preesistenti e il collegamento opt-in |
| 26 | Corpus | PASS, 169 conservate e 112 aggiunte |
| 27 | Riferimenti reali | PASS, 40 posizioni Stockfish WASM CLI |
| 28 | Revisione integrale, test | PASS CLI e dominio. Browser separato |
| 29 | Benchmark | PASS locale per profili, cache e SQLite. Contesa e browser non misurati |
| 30 | Regressioni | PASS test Node e Python |
| 31 | Build | PASS e typecheck |
| 32 | Grafica | PARTIAL, asset e palette verificati. Nuova UI reale e touch non eseguiti |
| 33 | Stack | PASS, nessuna dipendenza nuova e nessun servizio remoto obbligatorio |
| 34 | Privacy | PASS albero e build. Pubblicazione dello storico originale bloccata |
| 35 | Copia sanitizzata | PASS offline, con parità di sorgenti e build e archivio neutro |
| 36 | Documentazione | PASS, guida, contratti e debito aggiornati |

M5 e M6 non avviate. Nessun commit, push o modifica dei remoti.
Titolo proposto `feat: add progressive local game review`.
