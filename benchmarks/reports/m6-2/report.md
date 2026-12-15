# M6.2 — Coaching Intelligence e Final Release Gate

**M6.2 PARTIAL. M6 resta PARTIAL. Release Candidate NON APPROVABILE.**
Build locale preliminare, distribuzione bloccata. Le evidenze aggiornano
i [gate operativi](../../../docs/14-m6-release.md) e il
[registro del debito tecnico](../../../docs/10-technical-debt.md).

## Correzione e qualità comparativa

Il backend validava la ricerca limitata alla mossa giocata, ma non la
passava al renderer: la spiegazione tattica selezionava la risposta
dalla ricerca separata sulla posizione risultante. In analisi libera
mancava anche la ricerca comparativa su domanda esplicita. Ora la
richiesta verifica e usa le due linee a radice comune, stesso profilo,
budget e profondità, con punteggi esatti e mosse replayate. Il renderer
mostra le risposte avversarie, fino a sei semimosse confrontabili, e
l'eventuale differenza materiale o di matto nella finestra.
Se manca una differenza osservabile lo dichiara. Le variazioni di
valutazione rimangono stime Stockfish. Il motore non certifica che una
singola conseguenza spieghi l'intera valutazione. Il client riutilizza
il confronto disponibile oppure avvia le ricerche mirate per la domanda,
annullabili durante navigazione e sostituzione. Il fallback resta immediato
quando le evidenze sono disponibili. Su 30 richieste ASGI, estrazione p95 1,26 ms
e rendering deterministico p95 0,057 ms.

### Corpus e rubrica

Ottimizzazione e regressione di formato: le **60** posizioni M6.1,
fixture statiche senza ricerche complete in ciascuna domanda.
Verifica indipendente: **30 radici nuove**, deduplicate sulle prime
quattro componenti FEN rispetto al primo corpus, da partite sintetiche.
Stockfish 19 WASM, 1 thread, hash 64 MiB, profondità fissa 12, ricerca
libera e ricerca limitata a una diversa mossa legale. Le attese sono
costruite dai SAN delle due coppie mossa–risposta replayate, dalla
legalità delle PV, da punteggi esatti e dal materiale risultante.
Il motore è stato chiamato realmente; Gemma è stato chiamato realmente.

| Dimensione | Regola di valutazione | Riscontro |
| --- | --- | --- |
| Formato e correttezza | Proposizioni validate prima dello streaming, PV legalmente replayate | 60/60 sul corpus originario e 30/30 sul holdout, zero fallback nei run di riferimento |
| Pertinenza e confronto | Entrambe le risposte corrispondono alle linee premossa | 30/30 nel holdout, nel fallback deterministico e in Gemma |
| Motivazione | Indicare una differenza verificata nella stessa finestra | 25/30 con differenza materiale o di matto; 5/30 dichiarano il limite |
| Chiarezza e specificità | Mosse e risposte leggibili e prospettiva espressa | Esempi verificati; restano densi quando le PV sono lunghe |
| Utilità e ripetitività | Distinguere cosa cambia dal giudizio del motore | Il confronto aiuta a ricostruire la risposta, ma può figurare sia nel feedback immediato sia nel piano AI |
| Affermazioni non supportate | Nessun testo libero da Gemma, controllo dei riferimenti server | Nessuna osservata nei campioni; non è una valutazione della padronanza strategica generale |

Prima, sul caso con `Nxe5`, il fallback indicava la valutazione e
`Bd2` come proposta Stockfish. Dopo, spiega che la prima linea risponde
`Nxh6` e la seconda `d5`, con saldo materiale dopo sei semimosse di
−2 contro 0 per il Bianco. Nel browser reale dopo `f3`, entrambe le linee
rispondevano `e5`, ma la linea di `f3` arrivava a `…exd4` con saldo −1
contro 0 per `e4`. Il renderer distingue risposta immediata e differenza
che emerge più avanti. Cinque casi del holdout mostrano varianti senza
una causa materiale o di matto nella finestra: restano motivazioni
incomplete, anche quando il punteggio suggerisce una preferenza.

## Inferenza e latenza

`gemma4:12b` via Ollama. La lista normalmente parte da otto evidenze,
conserva le categorie essenziali e omette duplicazioni fra testo, case e SAN
del payload per il modello. Rimangono codici validati, budget 72/120,
contesto 8192 e feedback deterministico. Cache e deduplicazione esistenti
sono state mantenute. Nessun testo parziale viene pubblicato prima della
validazione del piano. Il confronto M6.1 è lo stesso corpus nel run
documentato precedente, senza controllo A/B intercalato. Le latenze M6.2
di riferimento sono dal run separato da holdout e context probe.

| Metrica | M6.1 60 casi, mediana / p95 | M6.2 60 casi, mediana / p95 | M6.2 holdout 30 casi, mediana / p95 |
| --- | ---: | ---: | ---: |
| Input token | 1171,5 / 1294 | 610 / 672 | 779 / 822 |
| TTFT s | 2,65 / 3,36 | 1,20 / 1,36 | 1,69 / 2,71 |
| Primo blocco server s | 3,53 / 6,57 | 1,66 / 2,07 | 3,16 / 3,89 |
| Risposta completa s | 3,55 / 6,59 | 1,68 / 2,09 | 3,18 / 3,91 |
| Output token | 12,5 / 17 | 12 / 17 | 9 / 9 |

Sul run isolato il primo blocco varia tra 1,20 e 2,92 s, TTFT tra
0,95 e 1,49 s, completamento tra 1,22 e 2,94 s. Prefill 1,07 s mediano,
generazione 0,62 s, validazione 0,10 ms. In un run concorrente con le
altre prove, 60/60 validi ma p95 del primo blocco 10,10 s. La
contesa conta. Il primo blocco entro 1 s resta aperto. Il p95 del
commento completo a caldo isolato è entro 5 s. In studio, dopo una
domanda che ha attivato la ricerca mirata dopo `f3`, il primo frame AI
è apparso a **4,78 s**, n=1. Il tempo include le ricerche mirate.

## Contesto, cancellazione e browser

Il probe reale ha misurato **1.970, 4.018, 6.066 e 7.922 token** con
riserva di 96 token di output. Recuperati 3/3 riferimenti in ciascun
caso, distribuiti all'inizio, al centro e alla fine. Tempi prefill
rispettivamente 4,03 / 8,31 / 13,09 / 18,23 s. La prova è recupero
sintetico di riferimenti e non misura qualità pedagogica o dialoghi
lunghi. Il budget applicativo resta conservativo e separato dal probe.

Cambio di revisione su HTTP reale: stream precedente chiuso in **7,53 ms**
e sostituzione con primo blocco validato dopo **2,48 s**. Ollama riporta
il modello residente dopo la sostituzione, con circa 9,04 GB riportati
per il modello. Il test conferma una nuova
richiesta utilizzabile e l'assenza di contenuto obsoleto, senza attestare
rilascio della GPU o l'interruzione fisica di ogni calcolo. Nel browser
il cambio posizione ha aggiornato il feedback senza mostrare la risposta
della posizione abbandonata.

Browser gestito con CSP same-origin: confronto verificato a fine
inferenza e finestra di **20 semimosse** con Stockfish e coach abilitati.
P95 mossa→frame **4,08 ms**, zero long task ed errori registrati, zero
risorse osservate fuori origin. Heap JS osservato da 8,0 a 14,1 MB.
È un campione breve; conteggio dei Worker/listener e assenza di leak
di lungo periodo non sono dimostrati. La policy di rete limita le
risorse del browser all'origine locale. Restano aperti la
disconnessione Internet al livello browser, Playwright Chromium
(blocco IPC di M6.1, nessun nuovo tentativo identico), Firefox, WebKit
indipendente, touch attendibile ed emulazione completa.

## Stockfish, Brillante e regressioni

Tutti gli hash dei binari distribuiti concordano con il manifest già
verificato. Stockfish.js 19.0.1, sorgenti fissati al commit
`0d5dd7944f88c817c07a26bc4fb1905d5f9c46d6`. La prova ASM.JS esegue
UCI fino a bestmove e trova byte per byte la rete Lite nella memoria.
Le quattro build WASM conservano la prova di identità delle reti M6.1.
Ricompilati **9/9 artefatti JS/WASM byte per byte**, incluso ASM.JS,
con Emscripten 6.0.9 e Terser 5.51.2. I primi tentativi hanno evidenziato
flag nativi incompatibili e riuso di oggetti tra configurazioni. La
prova riuscita usa un albero pulito per variante e passa
`TARGET_KERNEL=wasm` al Makefile upstream senza mutarne i sorgenti.
La [ricevuta di ricompilazione](../../../third_party/stockfish-rebuild.json)
registra flag e hash. L'archivio locale verificato
`.cache/m6-2/stockfish-19.0.1-source-inputs.tar.gz` include sorgenti,
script di compilazione upstream, reti, licenze, manifest SHA-256 e il
collegamento relativo upstream limitato all'albero. L'accesso equivalente
ai sorgenti durante una futura distribuzione resta da verificare sul
pacchetto pubblico effettivo. La ricompilazione byte-identica è una
prova aggiuntiva di provenienza e non il solo criterio.

Brillante resta indisponibile. Stockfish reale alle profondità 10 e 14
conferma `Qg8+ Rxg8 Nf7#` come matto forzato nel caso positivo. Con
una casa di fuga la stessa idea passa da +543 a −393 cp a profondità
14. Cedendo la donna in un terzo caso si arriva a materiale
insufficiente. Sono misure utili per delimitare il concetto e
insufficienti per un classificatore generale.

Conservati 33 lezioni, 159 esercizi, prediction a una candidata e
quota cache serializzata 16 MiB. Regressione cache su CLI **147/147**
hit a caldo (196 ms) e **526/526** (389 ms). npm audit e PyPI non
segnalano advisory nelle versioni esaminate. Gli audit non garantiscono
assenza universale di vulnerabilità.

Suite indipendenti **591 test superati (161 Node, 430 Python)**. Build,
typecheck, catalogo e asset eseguiti. La
copia sanitizzata verifica installazione offline, sorgenti, build e
metadati neutri. Lo storico originale è bloccato. L'archivio applicativo
preliminare esclude Git, cache, modelli, database, journal/WAL e log.
Il sorgente Stockfish è un archivio locale separato.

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
| 8 | Cache | PASS | 147/147 e 526/526 hit a caldo; quota 16 MiB |
| 9 | Scheduler | PASS | Preemption, deduplicazione e race tests |
| 10 | Contro il computer | PARTIAL | Partita d4 d5 nel browser; matrice completa aperta |
| 11 | Valutazione mosse | PASS | Suite M2/M4, Game Review |
| 12 | Varianti corrette | PASS | Verifica di legalità e corpus |
| 13 | Evidenze | PASS | Prova a radice comune, SAN replayato e punteggi comparabili |
| 14 | Feedback deterministico | PASS | Confronto deterministico e limite esplicito nei casi senza conseguenza |
| 15 | Gemma nel flusso applicativo | PARTIAL | 60/60 + 30/30, confronto nel browser; non tutte le modalità |
| 16 | Qualità didattica | PARTIAL | 25/30 conseguenze verificabili; spiegazione strategica ancora limitata |
| 17 | Validazione semantica | PASS | Test avversariali e piano reale validato |
| 18 | Contesto | PARTIAL | 3/3 riferimenti fino a 7922 token; dialogo lungo aperto |
| 19 | Streaming verificato | PASS | Blocco validato e primo frame browser; piano intero verificato prima di pubblicare |
| 20 | Cancellazione | PARTIAL | Stream sostituito 7,53 ms, disponibilità successiva; GPU aperta |
| 21 | Conversazione | PARTIAL | Confronto esplicito in studio; matrice conversazionale aperta |
| 22 | Game Review | PASS | 192 semimosse CLI e smoke browser |
| 23 | Accuratezza | PASS | Test M4 e valore browser |
| 24 | Classificazioni | PARTIAL | Classificazioni esistenti; casi di sacrificio verificati senza nuova etichetta |
| 25 | Brillante | FAIL | Tre casi Stockfish reali, criterio generale insufficiente |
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
| 37 | Interfaccia | PARTIAL | Studio e domanda comparativa reali con risorse locali |
| 38 | Accessibilità | PARTIAL | Focus e layout a 390 px; audit WCAG incompleto |
| 39 | Browser | PARTIAL | Browser gestito; Chromium CLI IPC e Firefox/WebKit non verificati |
| 40 | Touch e mobile | PARTIAL | 390 px senza overflow; touch attendibile non verificato |
| 41 | Matrice E2E | PARTIAL | Smoke gestito; matrice Playwright non rieseguita per IPC noto |
| 42 | Benchmark applicativi | PARTIAL | Due corpus, TTFT e p95; obiettivo 1 s e matrice browser aperti |
| 43 | Profiling memoria e long task | PARTIAL | Profiling reale di 20 mosse; crescita di lungo periodo aperta |
| 44 | Stabilità prolungata | PARTIAL | 20 semimosse e race tests; sessioni prolungate aperte |
| 45 | Offline | PARTIAL | CSP same-origin, zero off-origin; disconnessione Internet non verificata |
| 46 | Sicurezza | PARTIAL | Audit dipendenze senza segnalazioni; validazione completa aperta |
| 47 | Licenze | PARTIAL | 9/9 JS/WASM byte-identici; gate distributivo aperto |
| 48 | Privacy | PASS | Sorgenti, index, build e archivio applicativo preliminare |
| 49 | Storico da pubblicare | PARTIAL | Copia neutra senza commit; storico finale da pubblicare assente |
| 50 | Riproducibilità build | PASS | Parità byte a byte della copia |
| 51 | Installazione pulita | PASS | npm ci offline e Python con hash nella copia |
| 52 | Packaging | PASS | Archivio applicativo preliminare e archivio locale sorgenti Stockfish |
| 53 | Documentazione | PASS | README, AGENTS, registro M6 e report |
| 54 | Regressioni M0–M5 | PASS | Suite indipendenti; le lacune browser precedenti restano aperte |
| 55 | Debito tecnico | PASS | Registro P0–P3 con condizioni di chiusura |

## Gate di rilascio

Aperti matrice E2E/browser e touch, verifica offline integrale,
profiling prolungato, qualità didattica e latenza nelle condizioni di
riferimento, ritenzione in dialoghi lunghi, misura effettiva del rilascio
delle risorse, controllo definitivo della distribuzione dei sorgenti
corrispondenti e storico finale approvato. Il pacchetto resta preliminare.
I test indipendenti e la copia neutra attestano quanto verificato.

Titolo futuro `feat(coach): explain moves with matched engine lines`.
**Raccomandazione finale NON APPROVABILE.** Nessun commit, push, tag,
pubblicazione o modifica ai remoti.
