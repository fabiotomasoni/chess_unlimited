# M6 — Report di consolidamento

**Esito PARTIAL. Raccomandazione NON APPROVABILE.** La build locale
`0.1.0-rc.1` è preliminare. Il flusso di studio ha pubblicato una spiegazione
Gemma validata nel browser. Restano aperti la matrice E2E, la qualità didattica
su più modalità e i gate di sicurezza e distribuzione.

| Milestone | Stato documentato |
| --- | --- |
| M0 | PASS |
| M1 e M1.1 | PASS funzionale, E2E PARTIAL |
| M2 | PASS funzionale, E2E PARTIAL |
| M3 e M3.1 | PARTIAL. M6 aggiunge prove reali, con copertura incompleta |
| M4 e M5 | PARTIAL. Regressioni CLI e ASGI superate; nuove prove browser mirate |
| M6 | PARTIAL nell'insieme; suite indipendenti PASS, rilascio bloccato |

Il [registro delle funzionalità](../../../docs/14-m6-release.md) e il
[debito tecnico](../../../docs/10-technical-debt.md) riportano disponibilità,
gravità e condizioni di chiusura. I sorgenti mantengono i corpus e i riferimenti
Stockfish precedenti. Le modifiche M6 interessano launcher, runner, packaging,
guardie HTTP, coach, motore, interfaccia e due unità didattiche.

## Difetti riprodotti e corretti

- Cache Approfondito in thrashing dopo 128 entry. Review e interazione hanno ora
  pool separati, con tetto serializzato complessivo di 16 MiB e compatibilità
  tra pool. Il cap Review è 640 entry, scelto sulla scansione reale di 526 chiavi.
- Prompt Gemma con output troppo lungo e relazione concetto/evidenza poco
  esplicita. Il prompt ora fornisce le relazioni ammesse e limita i blocchi.
  Il validatore sul backend rimane autorevole. L'uscita per budget di generazione
  è distinta da quella per budget di contesto.
- La ricerca delle case nelle domande conteneva delimitatori errati.
  Il pannello azzera i blocchi AI del turno precedente prima di aggiungere quelli nuovi.
- A 390 px la navigazione nascondeva Lezioni. Verificata la correzione nel browser,
  con scacchiera senza overflow e focus sul titolo. Rimossi messaggi obsoleti che
  indicavano il coach come indisponibile anche mentre funzionava.
- Due lezioni in più e sei esercizi curati. L'opposizione diretta verifica
  re allineati, una casa intermedia e tratto all'avversario. L'ingresso di torre
  sulla settima verifica legalità e assenza di cattura immediata.
- Il launcher diagnostica porta occupata e disponibilità di SQLite e Ollama.
  Le API restano sul loopback con origini verificate. Vite è aggiornato a 7.3.8
  e il server di sviluppo rifiuta il bind fuori loopback e disattiva il WebSocket.

## Gemma reale e qualità

Metodo ASGI: quattro posizioni sintetiche (apertura, mediogioco, finale, matto),
tre passaggi, commenti automatici e domande. Il modello verificato a ogni evento
è `gemma4:12b`. Prima delle modifiche 2/12 richieste hanno prodotto blocchi
validati e 10/12 sono finite in fallback. Dopo, 12/12 hanno prodotto blocchi
validati e 0/12 sono finite in fallback. Il traffico e l'inferenza sono reali.
ASGI in-process bufferizza il trasporto, che è stato provato anche su HTTP.

| Metrica dopo la correzione | N | Min | Mediana | p95 | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| TTFT (ms) | 12 | 1912 | 2530 | 3648 | 3648 |
| Primo blocco validato, server (ms) | 12 | 4105 | 5267 | 15081 | 15081 |
| Risposta ASGI (ms) | 12 | 4123 | 5284 | 15103 | 15103 |
| Validazione (ms) | 12 | 0,05 | 0,05 | 0,48 | 0,48 |
| Generazione (token/s) | 12 | 10,35 | 33,70 | 37,43 | 37,43 |
| Estrazione evidenze (ms) | 12 | 0,35 | 0,64 | 2,49 | 2,49 |
| Feedback deterministico (ms) | 12 | 0,03 | 0,03 | 0,07 | 0,07 |
| Token di prompt riportati | 12 | 1016 | 1186 | 1536 | 1536 |

Gli obiettivi AI di 1 s e 5 s restano fuori dalla copertura favorevole del
campione. L'istanza Ollama esisteva già, quindi un avvio realmente a freddo
e il rilascio delle risorse del modello rimangono da misurare. L'outlier del
campione non è attribuibile a una causa isolata. Nessuna conclusione sulla
ritenzione prossima agli 8192 token. L'intero piano resta la barriera semantica
del renderer. Su HTTP, due richieste complete hanno emesso il feedback dopo
4,3 e 4,5 ms e il primo blocco dopo 5,94 e 4,58 s. Una terza ha chiuso la
connessione dopo il feedback in 0,19 ms, misura della chiusura lato client.

Rubrica sintetica: legalità e correttezza si verificano contro posizione e
variante; pertinenza e confronto richiedono una conseguenza concreta coerente
con la domanda. Chiarezza, completezza e personalizzazione richiedono un
giudizio separato di utilità. Esempi pubblicati dal renderer:

- Tattica: «Qf8# è matto in una mossa.» Il campione ha mostrato anche Qe8# e Qh7#,
  tutte legalmente verificabili.
- Browser, dopo e4, domanda sulle alternative di sviluppo: «Migliore candidata
  di Stockfish: e5 Nf3 Nc6 Bb5. Valutazione +0.21 (Bianco), profondità 22.»
  Il coach ha pubblicato anche c6 e c5 con varianti dello stesso profilo.
- Limite didattico emerso: alla domanda sul piano del finale, il coach ha
  selezionato controllo centrale, attacchi intorno al re e saldo materiale.
  Sono osservazioni verificabili ma insufficienti per formulare un piano.
  L'ultima risposta browser elenca alternative plausibili, con spiegazione
  comparativa della loro funzione ancora superficiale.

La valutazione didattica è PARTIAL. Il corpus non rappresenta tutti i flussi
e manca una valutazione indipendente su chiarezza, ripetitività e adattamento
nel tempo. I test avversariali sintetici restano separati dalle prove reali.

## Browser, stabilità e accessibilità

Il launcher ha servito la build su loopback. Nel browser gestito sono stati
osservati e4 e Nf3 da input SAN, Stockfish WASM a 2 thread e Hash 64 MiB,
varianti, feedback deterministico, domanda con Gemma validata, Game Review di
una semimossa e suggerimento di livello 1. Nella prova Gemma riuscita il
browser ha rilevato zero errori console. Due richieste browser precedenti
sono rimaste sul feedback deterministico, anche durante le misure concorrenti.
A 390 px è stato confermato l'accesso alle lezioni senza scorrimento
orizzontale e il focus sul titolo. Il viewport non riproduce touch reale.

Il preflight Chromium CLI resta **BLOCKED (IPC)**. Restano da eseguire la
matrice Playwright, Firefox, WebKit, touch attendibile, orientamenti e densità,
screen reader, benchmark input→frame, long task e memoria. Non è disponibile
una certificazione WCAG. Nessuna misura comparativa con Chess.com.

## Motore, cache, prediction e SQLite

Cache, Stockfish WASM CLI, un thread, Hash 64 MiB, stessi profili e
carichi sintetici. Una coppia fredda/calda per configurazione; i tempi wall
clock sono sensibili anche alla contesa. Hit e miss sono conteggi dello scheduler.

| Carico | Cache | Fredda | Calda | Hit su richieste calde |
| --- | --- | ---: | ---: | ---: |
| 40 semimosse, Approfondito | LRU 128 | 25,87 s | 24,74 s | 0/148 |
| 40 semimosse, Approfondito | pool Review | 29,70 s | 0,185 s | 147/147 |
| 192 semimosse, Rapido | pool Review con 256 slot | 7,26 s | 7,73 s | 0/520 |
| 192 semimosse, Rapido | pool Review con 640 slot | 7,41 s | 0,388 s | 526/526 |

Il carico Approfondito ha usato 293689 byte serializzati e quello da 192
semimosse 1054113 byte. La memoria heap effettiva non è stata profilata.
Profondità mediana 15 nell'Approfondito. Drain di cancellazione sul carico
CLI dopo la correzione, 3 prove, min 0,65 ms, mediana 2,49 ms, p95/max 3,94 ms.

Per prediction, 40 semimosse già presenti nel corpus e fissate prima del
benchmark. Sono state concesse finestre di inattività complete.
Con due candidate, 4/39 hit e 74 precalcoli inutilizzati per 18,89 s.
Con una candidata, 2/39 hit e 38 precalcoli inutilizzati per 9,75 s.
Prima variante su hit p95 0,10 ms (n=2), su miss p95 3,69 ms (n=37).
La configurazione a una candidata riduce il costo misurato di circa il 48%
rinunciando a metà degli hit del campione. Le prove non misurano la
distribuzione del comportamento umano né la latenza di rendering.
Il benchmark a due candidate ha misurato 256 ms di avvio WASM,
1,72 ms di prima PV mediana (p95 3,56 ms), profondità mediana 18 e
722216 nodi/s mediani (40 ricerche approfondite, p95 848866 nodi/s).

SQLite sintetico con migrate e persistenza dei tentativi. Scritture n=156,
mediana 0,397 ms e p95 0,491 ms. Letture n=30, mediana 0,275 ms e p95 0,322 ms.
Avvio HTTP, 209–277 ms nelle prove mirate, porta occupata e arresto superati. Le prove
non attestano la stabilità grafica durante ore di uso o l'assenza di leak.

## Sicurezza, licenze e privacy

Il codice conserva i controlli su legalità, dimensione delle richieste,
origini e query parametrizzate. Il launcher disabilita proxy forwarding.
L'audit ha rilevato versioni vulnerabili di Vite, esbuild, Starlette e pytest.
Sono stati aggiornati Vite (7.3.8), FastAPI (0.136.3), Starlette (1.6.0) e
pytest (9.0.3); esbuild è stato fissato a 0.27.2 nel ramo compatibile.
Fonti: [Vite](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7),
[esbuild](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr),
[Starlette](https://github.com/Kludex/starlette/security/advisories) e
[pytest](https://github.com/advisories/GHSA-6w46-j5rx-g56g).
Dopo gli aggiornamenti npm audit ha restituito zero segnalazioni e la
verifica PyPI zero segnalazioni sui 27 pacchetti del lock. Questi riscontri
sono limitati al contenuto dei registri e alle versioni esaminate.
Le distinte npm e Python conservano licenze e attribuzioni. La documentazione
Google pubblica la licenza Apache-2.0 per Gemma 4; il pacchetto non include il
modello. Per Stockfish/NNUE sono registrati sorgente upstream e hash; il gate
sulla disponibilità del sorgente corrispondente per la pubblicazione resta aperto.

Le prove automatiche comprendono 161 test Node e 424 test Python, 585 in
totale rispetto ai 574 di M5. Gli 11 casi in più coprono cache, prove ed
esercizi aggiunti. Build, typecheck, catalogo, asset, distinte e pip check
sono inclusi nel runner. I run con dipendenze aggiornate e dalla copia
sanitizzata sono i riferimenti per il pacchetto.

Il gate dell'albero di lavoro include indice, file non tracciati pubblicabili,
dist e asset. Lo storico originale resta bloccato. La verifica usa un nuovo
indice neutro, senza commit, e confronta byte dei sorgenti e della build.
Il pacchetto preliminare include manifest e hash, esclude modelli, ambienti
installati, dati SQLite e file laterali, cache, storico e diagnostica.

## Criteri di accettazione M6

| # | Criterio | Esito | Prova o limite |
| ---: | --- | --- | --- |
| 1 | Architettura integrata | PASS | Browser gestito, ASGI, HTTP |
| 2 | Avvio unificato | PASS | Smoke HTTP, porta occupata, chiusura |
| 3 | Scacchiera | PASS | Smoke browser e suite M1 |
| 4 | Regole | PASS | Suite e corpus M1–M5 |
| 5 | Stockfish WASM | PASS | Browser 2 thread e CLI single |
| 6 | Analisi progressiva | PASS | Suite M2 e output browser |
| 7 | Prediction | PASS | 40 plies CLI, test cache |
| 8 | Cache | PASS | Approfondito 147/147 e stress 526/526 hit a caldo |
| 9 | Scheduler | PASS | Preemption, deduplicazione e race tests |
| 10 | Contro il computer | PARTIAL | Suite M2, matrice browser aperta |
| 11 | Valutazione mosse | PASS | Suite M2/M4, Game Review |
| 12 | Varianti corrette | PASS | Verifica di legalità e corpus |
| 13 | Evidenze | PASS | Test M3 e feedback osservato |
| 14 | Feedback deterministico | PASS | ASGI, HTTP, browser |
| 15 | Gemma nel flusso applicativo | PARTIAL | ASGI, HTTP e browser in Studio; altre modalità aperte |
| 16 | Qualità didattica | PARTIAL | Esempi validi, piani e confronti limitati |
| 17 | Validazione semantica | PASS | Test avversariali e piano reale validato |
| 18 | Contesto | PARTIAL | Test di budget, campioni reali lontani dalla soglia |
| 19 | Streaming verificato | PARTIAL | NDJSON e barriera validati; latenza visibile non misurata |
| 20 | Cancellazione | PARTIAL | Test logici, drain stockfish e chiusura HTTP; rilascio Gemma aperto |
| 21 | Conversazione | PARTIAL | Domanda reale ricevuta, matrice domande aperta |
| 22 | Game Review | PASS | 192 semimosse CLI e smoke browser |
| 23 | Accuratezza | PASS | Test M4 e valore browser |
| 24 | Classificazioni | PARTIAL | Criteri implementati, categoria Brillante aperta |
| 25 | Brillante | FAIL | Indisponibile per mancanza di criterio affidabile |
| 26 | Tattica | PARTIAL | Rilevatori disponibili, motivi avanzati incompleti |
| 27 | Lezioni | PASS | 32 lezioni nel catalogo e smoke browser |
| 28 | Esercizi | PASS | 156 posizioni, test e suggerimento browser |
| 29 | Soluzioni multiple | PASS | Suite M5 e prove esaustive delle regole |
| 30 | Curriculum | PASS | 32 concetti, prerequisiti e build |
| 31 | Adattamento | PASS | Suite M5 con dati sintetici |
| 32 | Ripetizione | PASS | Suite M5 con orologio controllato |
| 33 | Diagnosi | PASS | Suite M5 |
| 34 | Memoria | PASS | Consenso, deduplicazione, cancellazione nelle suite |
| 35 | SQLite | PASS | Migrazioni, benchmark e avvio HTTP |
| 36 | Lacune didattiche | PARTIAL | Opposizione e settima traversa; migliore mossa globale aperta |
| 37 | Interfaccia | PARTIAL | Smoke desktop e mobile; revisione visiva integrale aperta |
| 38 | Accessibilità | PARTIAL | Focus e viewport verificati; audit WCAG incompleto |
| 39 | Browser | PARTIAL | Un browser gestito; matrice Chromium/Firefox/WebKit aperta |
| 40 | Touch e mobile | PARTIAL | Viewport 390 px; touch attendibile non verificato |
| 41 | Matrice E2E | PARTIAL | Smoke reale; IPC blocca runner Chromium |
| 42 | Benchmark applicativi | PARTIAL | CLI, ASGI e HTTP; distribuzione latenze browser aperta |
| 43 | Profiling memoria e long task | Non verificato | Nessuna misura di heap o long task |
| 44 | Stabilità prolungata | PARTIAL | 192 semimosse e race tests; sessioni ore/multiple modalità aperte |
| 45 | Offline | PARTIAL | Installazione e build dalla cache; matrice di runtime offline browser aperta |
| 46 | Sicurezza | PARTIAL | Difese e audit eseguiti; approfondimento dipendenze e matrice aperti |
| 47 | Licenze | PARTIAL | Distinte e attribuzioni; gate sorgenti corrispondenti ancora aperto |
| 48 | Privacy | PASS | Gate sorgenti/build e pacchetto preliminare neutro |
| 49 | Storico da pubblicare | PARTIAL | Copia neutra a zero commit; nessuno storico finale predisposto |
| 50 | Riproducibilità build | PASS | Parità byte a byte della copia |
| 51 | Installazione pulita | PASS | npm ci offline e Python con hash nella copia |
| 52 | Packaging | PASS | Archivio preliminare, manifest e verifica privacy locale |
| 53 | Documentazione | PASS | README, AGENTS, registro M6 e report |
| 54 | Regressioni M0–M5 | PASS | Suite indipendenti; le lacune browser precedenti restano aperte |
| 55 | Debito tecnico | PASS | Registro P0–P3 con condizioni di chiusura |

## Gate di rilascio

| Gate | Esito |
| --- | --- |
| Avvio, Stockfish e regressioni indipendenti | PASS |
| Gemma in tutte le modalità e qualità didattica | PARTIAL |
| Matrice E2E, touch e compatibilità | PARTIAL |
| Sicurezza, licenze e risoluzione di tutti i bloccanti | PARTIAL |
| Privacy della copia e del pacchetto preliminare | PASS |
| Verifica dello storico finale destinato al pubblico | PARTIAL |
| Installazione e build riproducibile | PASS |
| Funzionamento offline integrale | PARTIAL |

Nessun commit, push, tag, cambio ai remoti o pubblicazione. Titolo proposto
`feat(release): consolidate the local preliminary release`.
