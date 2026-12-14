# M6.1 — Final Release Gate

**M6.1 PARTIAL. M6 resta PARTIAL. Release Candidate NON APPROVABILE e distribuzione bloccata.** La build locale `0.1.0-rc.1` con aggiornamenti M6.1 resta preliminare. Nessuna pubblicazione.
Il [registro operativo](../../../docs/14-m6-release.md) e il
[debito tecnico](../../../docs/10-technical-debt.md) riportano le prove e i limiti.

## Gemma reale e colli di bottiglia

Corpus riproducibile `scripts/m6_1/gemma_compare.py`: 60 FEN distinte e
sintetiche, sei per ciascuna delle dieci intenzioni. Il benchmark usa inferenza
reale `gemma4:12b`, estrazione locale e validatore di produzione. Le intenzioni
«revisione», «lezione», «alternativa» sono domande su fixture; i pacchetti del
benchmark sono statici e non contengono una ricerca Stockfish o un confronto
replayato per ogni posizione. I flussi UI osservati sono indicati a parte.

M6 e primo compatto sono stati alternati sullo stesso corpus. Il primo
compatto ha ottenuto 36/60 piani, con 24 fallback. L'analisi del contratto
ha individuato alias diversi verso la stessa evidenza. Il renderer finale
scarta le ripetizioni della stessa evidenza dopo aver comunque verificato
tipo e appartenenza di ogni codice. Il compatto definitivo, misurato in un
secondo passaggio sulle stesse 60 posizioni, ha prodotto **60/60 piani
validati**, contro **56/60** del controllo M6 (4 fallback). Nessuna
rigenerazione nel percorso applicativo. Il confronto del formato definitivo
include due finestre di esecuzione e contesa occasionale con altre prove, e
le latenze sotto si riferiscono alle risposte riuscite.

| Metrica | M6 n=56 min/mediana/p95/max | M6.1 n=60 min/mediana/p95/max |
| --- | --- | --- |
| Preparazione evidenze e pacchetto (ms) | 0,56 / 2,12 / 4,16 / 8,34 | 0,46 / 1,44 / 4,13 / 4,57 |
| Prompt e schema (ms) | 0,39 / 1,47 / 3,00 / 4,18 | 0,23 / 0,76 / 1,89 / 3,03 |
| Prefill (ms) | 2169 / 2844 / 3420 / 3684 | 986 / 2325 / 2789 / 2854 |
| TTFT (ms) | 2373 / 3086 / 3946 / 5704 | 1241 / 2652 / 3361 / 6535 |
| Generazione (ms) | 2090 / 3460 / 14524 / 19948 | 732 / 1020 / 3916 / 4545 |
| Validazione (ms) | 0,04 / 0,09 / 0,24 / 0,38 | 0,03 / 0,05 / 0,14 / 0,16 |
| Primo blocco server (ms) | 4946 / 6275 / 18086 / 23102 | 1919 / 3534 / 6569 / 8534 |
| Risposta generatore (ms) | 4970 / 6294 / 18105 / 23123 | 1935 / 3555 / 6588 / 8554 |
| Token input | 1068 / 1494,5 / 1637 / 1659 | 826 / 1171,5 / 1294 / 1329 |
| Token output | 83 / 117 / 122 / 123 | 6 / 12,5 / 17 / 18 |
| Load Ollama (ms) | 0,23 / 0,29 / 51,47 / 909,66 | 0,24 / 51,32 / 51,52 / 51,75 |

Il primo blocco server è sceso del **44% in mediana** e del **64% a p95**
nel confronto. Il costo principale rimane il prefill, seguito dalla
generazione. La preparazione e la sicurezza semantica restano sotto il
millisecondo per la validazione e nell'ordine dei millisecondi per il
prompt. Lo schema usa codici temporanei, mappati a proposizioni del
backend con controllo di tipo, dominio e relazione concetto/evidenza.
Il piano intero è ancora validato prima della pubblicazione. I budget sono
72/120 token di output rispetto a 192/384, con contesto 8192 e la stessa
selezione di evidenze essenziali. Resta il fallback deterministico immediato.
I tempi sono campioni con Ollama disponibile e carico variabile. La riga
Load è il contatore Ollama, non un test a freddo controllato. Il traguardo
del primo contenuto entro 1 s resta aperto; la mediana della risposta
completa è sotto 5 s, il p95 oltre. Coda e ricezione HTTP non sono isolate
nel benchmark diretto.

Browser: **3,789 s** dalla richiesta nel coach al primo frame con un blocco
validato dopo `e4` (n=1, rete browser confinata). Il benchmark M6 di 12
richieste aveva mediana server 5,27 s e p95 15,08 s, su un corpus diverso.

## Rubrica didattica ed evidenze

Scala 0 = assente o errato, 1 = parziale, 2 = aderente all'obiettivo.
L'ispezione umana confronta mosse, varianti, categorie e condizioni con il
pacchetto fornito al validatore. La correttezza scacchistica è distinta da
pertinenza, chiarezza, specificità, completezza, utilità didattica, naturalezza
e assenza di ripetizioni. Esempi di valutazione qualitativa del campione:

| Caso reale | Correttezza / pertinenza / chiarezza / specificità | Completezza / utilità / naturalezza / non ripetitività |
| --- | --- | --- |
| Studio dopo e4, domanda sulle alternative | 2 / 2 / 2 / 2 | 1 / 1 / 1 / 2 |
| Studio dopo a6, domanda sulla minaccia | 2 / 1 / 2 / 2 | 0 / 1 / 1 / 2 |
| Caso sintetico 26, principio di sviluppo | 2 / 1 / 2 / 1 | 0 / 1 / 1 / 0 |
| Caso sintetico 35, confronto alternativa | 2 / 1 / 2 / 1 | 0 / 1 / 1 / 2 |

Dopo e4, il browser ha pubblicato e5 Nf3 Nc6 Bb5, e6 d4 d5 Nc3 e
c5 Nf3 d6 d4 a profondità 16. Le linee rispondono al confronto ma la
spiegazione dei piani resta limitata. Dopo a6, «Bxa6 è una cattura legale»
e «Nxe5 è una cattura legale» sono affermazioni circoscritte; da sole non
stabiliscono se una cattura vinca materiale o quale minaccia affrontare.
Il caso 26 elenca il numero di pezzi leggeri non sviluppati per i due
colori ma non insegna una scelta concreta. Nel 35 segnala lo scacco e
l'attacco geometrico senza trovare un confronto verificabile.
Un approfondimento dall'esercizio UI ha restituito fallback durante la
prova del primo formato compatto. La qualità del coach e la copertura
applicativa in tutte le modalità restano PARTIAL. Nessuna affermazione
priva di supporto è stata pubblicata nelle prove osservate.

Contesto reale, tre richieste lunghe con due turni sintetici di cronologia.
Il prompt aveva 4537–4945 byte, 1293–1348 token misurati, 15–16 evidenze
selezionate e 0–3 omesse. Tre piani validi, con matto e arrocco pertinenti in
due casi. La domanda sulle catture ha ottenuto due mosse legali, senza prova
del piano. Il campione non esercita il limite effettivo di 8192 token.
I controlli applicativi respingono un'evidenza fondamentale fuori budget.

Cancellazione HTTP reale su stessa sessione e revisione successiva: il primo
stream resta al feedback deterministico e si chiude **8,51 ms** dopo la
sostituzione. La nuova richiesta ha pubblicato in **3972 ms**. Il modello
era ancora residente secondo Ollama. Misurati chiusura dello stream e capacità
applicativa di continuare; interruzione fisica di tutti i kernel e liberazione
GPU non verificate.

## Browser, offline e profiling

Preflight Chromium Playwright **BLOCKED — IPC**. Firefox, WebKit indipendente,
touch attendibile e matrice completa non verificati. Nel browser gestito:
sei semimosse SAN, domanda valida, analisi e revisione della partita, lezione
e risoluzione autonoma `Rxg3`, variante visibile solo dopo la risposta. A
390 px non si è osservato overflow nella vista esercizio. Il viewport non
equivale a emulazione touch.

La build servita col gate CSP di M6.1 limita le richieste della pagina e dei
Worker al proprio origin. Il browser ha eseguito partita contro Stockfish
`d4 d5`, passaggio ad Allenamento assistito, revisione, lettura Progressi e
Gemma reale. In una prova sono state osservate 26 risorse, zero off-origin
e zero errori console; SQLite ha servito le viste locali. Questa prova non
disconnette fisicamente Internet né valida ogni percorso offline e browser.

Profiling browser sul campione di sei mosse: move→frame mediana 6,16 ms,
p95/max 10,47 ms; input→frame mediana 4,95 ms, p95/max 10,36 ms su 7 input.
Zero long task rilevati nella finestra osservata e una lettura JS heap di
circa 13,8 MB. Nella prova CSP separata una lettura JS heap di circa 11,1 MB.
Le due istantanee non attestano stabilità della memoria, copertura della
memoria WASM/GPU, conteggio dei Worker o assenza di leak in sessioni lunghe.

## Prediction, cache, didattica e Brillante

Quattro politiche sullo stesso corpus sintetico preesistente da 40 semimosse.
Worker CLI reali, processi parallelizzati e finestre di inattività complete.
La variante adattiva di prova usa stabilità, pressione, inerzia e distanza
tra PV; non simula tempi umani né contesa reale dell'interfaccia.

| Politica | Hit su 39 | Costo dei precalcoli inutilizzati | Prima PV p95 |
| --- | ---: | ---: | ---: |
| Spenta | 0 | 0 s | 8,53 ms |
| Una candidata | 2 | 9,81 s | 5,84 ms |
| Due candidate | 4 | 19,35 s | 4,76 ms |
| Adattiva | 1 | 7,51 s | 6,92 ms |

La configurazione di produzione resta a una candidata: la prova simultanea
non giustifica cambiare il compromesso già adottato. L'adattiva resta un
esperimento. La cache ripete **147/147 hit** Approfondito (203 ms) e
**526/526 hit** con 192 semimosse (437 ms), nello stesso budget serializzato
di 16 MiB. Le latenze includono contesa da altre prove.

Catalogo **33 lezioni, 159 esercizi**. I tre nuovi esercizi usano Stockfish WASM
1 thread, Hash 64 MiB, MultiPV su tutte le mosse a profondità 10/14,
verifica legale delle linee, risultati stabili con margine massimo di 25 cp
tra soluzioni. Rifiuto di posizioni con scarti intermedi 26–64 cp, punteggi
estremi o risultati instabili. Sono confronti a orizzonte finito. Il caso
`Kd4` accetta `Kc3` e `Ke5`. Tre esercizi verificati con una seconda ricerca
reale. Il browser ha verificato l'esercizio `Rxg3`.

**Brillante indisponibile.** Tre casi sintetici distinguono un'offerta di
donna con matto forzato, la stessa idea con casa di fuga e una donna ceduta
che trasforma il finale in materiale insufficiente. La linea verificata
e la correttezza del sacrificio non provano da sole che la mossa debba
ricevere una categoria globale. Non è stato aggiunto un classificatore.

## Licenze, sicurezza, regressioni e artefatto

Stockfish.js 19.0.1, sorgenti del commit
`0d5dd7944f88c817c07a26bc4fb1905d5f9c46d6`, Emscripten 6.0.9.
La [distinta](../../../third_party/stockfish-source.json) registra hash
del sorgente, hash upstream/distribuiti e reti NNUE. Nelle due build
single-thread sono state ricostruite le sezioni dati e le zone zero.
Nelle due build multi-thread è stata istanziata la memoria condivisa e
verificato il payload esatto. Default coincide con il payload upstream
indipendente; la Lite è stata recuperata dal binario e verifica il prefisso
SHA-256 dichiarato dal sorgente. Rimangono aperte ricompilazione indipendente
dell'intero pacchetto, corrispondenza ASM.JS e conferma finale della
ridistribuzione di tutti i materiali sorgente richiesti. Licenze e
attribuzioni esistenti sono preservate.

Gli audit npm e PyPI riportano zero segnalazioni sul grafo e sui 27 pacchetti
Python esaminati. Il perimetro è limitato alle fonti consultate.
Suite indipendenti: **161 Node + 430 Python = 591 test**, build, typecheck,
catalogo, asset, licenze e controlli privacy. La copia sanitizzata verifica
installazione offline, sorgenti, build e metadati neutrali. Lo storico
originale resta bloccato per la distribuzione. Il pacchetto M6.1 è locale e
preliminare. Esclude metadati Git, modelli, cache, database e file laterali,
screenshot e log privati.

## Esito aggiornato dei 55 criteri

| # | Criterio | Esito | Prova o limite |
| ---: | --- | --- | --- |
| 1 | Architettura integrata | PASS | Browser gestito, ASGI, HTTP |
| 2 | Avvio unificato | PASS | Smoke HTTP, porta occupata, chiusura |
| 3 | Scacchiera | PASS | Smoke browser e suite M1 |
| 4 | Regole | PASS | Suite e corpus M1–M5 |
| 5 | Stockfish WASM | PASS | Browser 2 thread e CLI single |
| 6 | Analisi progressiva | PASS | Suite M2 e output browser |
| 7 | Prediction | PASS | Quattro politiche CLI 40 semimosse; una candidata mantenuta |
| 8 | Cache | PASS | 147/147 e 526/526 hit; quota serializzata invariata |
| 9 | Scheduler | PASS | Preemption, deduplicazione e race tests |
| 10 | Contro il computer | PARTIAL | Partita d4 d5 nel browser; matrice completa aperta |
| 11 | Valutazione mosse | PASS | Suite M2/M4, Game Review |
| 12 | Varianti corrette | PASS | Verifica di legalità e corpus |
| 13 | Evidenze | PASS | Test M3 e feedback osservato |
| 14 | Feedback deterministico | PASS | ASGI, HTTP, browser |
| 15 | Gemma nel flusso applicativo | PARTIAL | 60/60 definitivi, browser e HTTP; non tutte le modalità con Gemma |
| 16 | Qualità didattica | PARTIAL | Rubrica e casi osservati; utilità e completezza limitate |
| 17 | Validazione semantica | PASS | Test avversariali e piano reale validato |
| 18 | Contesto | PARTIAL | Tre richieste reali lunghe; soglia 8192 non raggiunta |
| 19 | Streaming verificato | PASS | Streaming HTTP di blocchi validati e primo frame UI misurato in una prova |
| 20 | Cancellazione | PARTIAL | Sostituzione HTTP 8,51 ms; rilascio GPU non verificato |
| 21 | Conversazione | PARTIAL | Domande reali ripetute; più turni e modalità non completi |
| 22 | Game Review | PASS | 192 semimosse CLI e smoke browser |
| 23 | Accuratezza | PASS | Test M4 e valore browser |
| 24 | Classificazioni | PARTIAL | Classificazioni esistenti; casi di sacrificio verificati senza nuova etichetta |
| 25 | Brillante | FAIL | Indisponibile, tre casi di delimitazione del segnale analizzati |
| 26 | Tattica | PARTIAL | Rilevatori disponibili, motivi avanzati incompleti |
| 27 | Lezioni | PASS | 33 lezioni; apertura e tentativo reale |
| 28 | Esercizi | PASS | 159 esercizi, inclusi tre di migliore mossa; browser e regressioni |
| 29 | Soluzioni multiple | PASS | Due mosse equivalenti verificate a due profondità |
| 30 | Curriculum | PASS | 33 concetti e prerequisiti verificati |
| 31 | Adattamento | PASS | Suite M5 con dati sintetici |
| 32 | Ripetizione | PASS | Suite M5 con orologio controllato |
| 33 | Diagnosi | PASS | Suite M5 |
| 34 | Memoria | PASS | Consenso, deduplicazione, cancellazione nelle suite |
| 35 | SQLite | PASS | Migrazioni, benchmark e avvio HTTP |
| 36 | Lacune didattiche | PARTIAL | Migliore mossa ora disponibile, lacune pregresse oltre questo perimetro |
| 37 | Interfaccia | PARTIAL | Studio, computer, Review e Lezioni osservati; matrice e visiva integrale aperte |
| 38 | Accessibilità | PARTIAL | Focus e layout a 390 px; audit WCAG incompleto |
| 39 | Browser | PARTIAL | Browser gestito; Chromium CLI IPC e Firefox/WebKit non verificati |
| 40 | Touch e mobile | PARTIAL | 390 px senza overflow; touch attendibile non verificato |
| 41 | Matrice E2E | PARTIAL | Smoke reale e CSP locale; matrice Playwright bloccata |
| 42 | Benchmark applicativi | PARTIAL | 60 casi, streaming HTTP, primo frame AI n=1, CLI cache/prediction |
| 43 | Profiling memoria e long task | PARTIAL | Browser 6 mosse, long task e heap a campione; profilazione lunga mancante |
| 44 | Stabilità prolungata | PARTIAL | Stress CLI 192 semimosse e race tests; esposizione lunga browser aperta |
| 45 | Offline | PARTIAL | Browser con CSP same-origin, SQLite, Stockfish e Gemma; disconnessione integrale aperta |
| 46 | Sicurezza | PARTIAL | Audit npm/PyPI senza segnalazioni; matrice completa e rilascio aperti |
| 47 | Licenze | PARTIAL | Reti delle quattro build WASM confrontate; rebuild, ASM e disponibilità del sorgente aperti |
| 48 | Privacy | PASS | Gate albero, indice, asset, build e archivio |
| 49 | Storico da pubblicare | PARTIAL | Copia neutra senza commit; storico finale da pubblicare assente |
| 50 | Riproducibilità build | PASS | Parità byte a byte della copia |
| 51 | Installazione pulita | PASS | npm ci offline e Python con hash nella copia |
| 52 | Packaging | PASS | Archivio preliminare M6.1 con manifest |
| 53 | Documentazione | PASS | README, AGENTS, registro M6 e report |
| 54 | Regressioni M0–M5 | PASS | Suite indipendenti; le lacune browser precedenti restano aperte |
| 55 | Debito tecnico | PASS | Registro P0–P3 con condizioni di chiusura |

## Gate e raccomandazione

| Gate | Esito |
| --- | --- |
| Regressioni indipendenti, catalogo e cache | PASS |
| Inferenza Gemma | PARTIAL. Valida sul campione; qualità, contesto massimo, risorse e tutte le modalità aperti |
| Matrice E2E, touch, memoria e browser | PARTIAL. Il runner Chromium resta bloccato dall'IPC |
| Runtime offline completo | PARTIAL. Rete same-origin verificata; isolamento browser integrale aperto |
| Sorgente corrispondente e licenze di distribuzione | PARTIAL |
| Privacy copia e pacchetto preliminare | PASS |
| Storico finale pubblicabile | PARTIAL. Copia neutra senza commit; originale bloccato |

Titolo per un futuro commit: `feat(release): validate compact coaching and engine-backed exercises`.
Nessun commit, push, tag, modifica ai remoti o pubblicazione. Raccomandazione:
**NON APPROVABILE**.
