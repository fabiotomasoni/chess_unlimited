# Roadmap incrementale e criteri di accettazione

Ogni incremento consegna un comportamento completo e verificabile. Nessuna
scadenza o latenza viene promessa prima del preflight e dei benchmark. Questa
prima consegna definisce le fondamenta approvate. M0 è approvata. M1 è implementata con verifiche residue esplicite nel report;
M2 è autorizzata e implementata; la validazione resta distinta dal debito E2E M1.

## 1. Incrementi e dipendenze

| Fase | Risultato concreto | Dipende da | Criteri di uscita |
| --- | --- | --- | --- |
| M0 — Ambiente e prove tecniche | Toolchain fissata, inferenza Gemma locale, piccola prova UCI WASM, baseline motori anonimizzata | Documentazione delle fondamenta | Build frontend minima eseguibile; dipendenze Python importabili; tag esatto caricato; JSON e streaming provati; Worker stoppabile; prestazioni e versioni registrate senza dati del dispositivo |
| M1 — Partita e tavola | React, Chessground, Chess.js, SVG classici, FEN/PGN, navigazione | M0 | Mosse e promozioni corrette; tutti i test regole; palette esatta; nessuna mossa illegale applicata; import/export coerente; interazione mobile e tastiera |
| M2 — Motore e gioco | Stockfish Worker, avversario computer, barra, MultiPV, progressione, cache e cancellazione | M1 | PV tutte legali; POV corretto; niente risultati obsoleti; forza configurata realmente; UI reattiva durante ricerca; arresto/riavvio verificati |
| M3a — Comprensione verificabile | Backend Python, contratti, SQLite, primi rilevatori, classificazione, commenti deterministici | M2 | Replay incrociato; evidenze riproducibili; tattiche distinte da euristiche; confronti migliore/giocata comparabili; dati recuperati dopo riavvio |
| M3b — Coach locale | Gemma, piano didattico, renderer, streaming per blocchi e domande su posizione | M3a e prova Ollama M0 | Solo tag esatto; nessuna proposizione concreta non verificata pubblicata; fallback reale; cancellazione e deduplica; primo blocco misurato |
| M4 — Revisione completa | Analisi partita a checkpoint, confronto alternative, tattiche avanzate e piani | M3b | Ripresa dopo interruzione; analisi coerente per ogni ply; opzioni mancate spiegate con prove; eventuale alternativa equivalente accettata |
| M5 — Insegnamento adattivo | Memoria errori, esercizi, lezioni, percorsi e progressi | M4 | Profilo basato su eventi verificati; campioni/denominatori visibili; esercizi risolvibili; feedback corretto; adattamento dimostrato e dati cancellabili |
| M6 — Consolidamento | Packaging locale, offline, accessibilità, browser, privacy e licenze | M1–M5 | Installazione riproducibile; nessuna rete esterna necessaria dopo setup; controlli prestazionali; sorgenti corrispondenti e attribuzioni presenti |

M3a deve funzionare completamente anche con Ollama spento. In M3b il dominio
delle risposte è inizialmente quello coperto dai rilevatori e dal catalogo
didattico. Il supporto di domande più libere cresce insieme ai verificatori,
non mediante una modalità nascosta di prosa scacchistica incontrollata.

## 2. Matrice di copertura funzionale

| Requisiti | Prima fase di implementazione |
| --- | --- |
| Scacchiera, drag, legali, ultima mossa, PGN/FEN, pannello mosse | M1 |
| Computer, analisi dopo ogni mossa, barra, migliori mosse e continuazioni | M2 |
| Frecce suggerite e UI di analisi progressiva | M2 |
| Classificazione preliminare comparabile | M2 |
| Suggerimenti deterministici, indicatori delle minacce verificabili | M3a |
| Materiale, forchette, inchiodature, indifesi, centro, mobilità, struttura e re | M3a |
| Commenti AI, confronto alternative e conversazione contestuale | M3b |
| Infilate, scoperte, sovraccarichi, sacrifici, combinazioni e piani più estesi | M4 |
| Revisione intera partita e memoria storica utilizzabile | M4 |
| Lezioni, esercizi, lacune ricorrenti, profilo, percorso adattivo e monitoraggio | M5 |
| Animazioni/accessibilità, licenze e privacy | Fin da M1, verifiche finali M6 |

L'analisi di apertura, mediogioco e finale usa Stockfish e gli indicatori del
dominio. Nomi ECO/repertori richiedono successivamente un dataset locale con
provenienza e licenza, non conoscenza non verificata del modello. Le tablebase
non sono necessarie per avviare il prodotto; senza di esse non si dichiarano
soluzioni esatte a qualsiasi finale.

## 3. Criteri trasversali verificabili

| ID | Prova | Risultato richiesto |
| --- | --- | --- |
| A01 | Corpus di regole: arrocco attraverso scacco, en passant con re esposto, quattro promozioni, inchiodatura, stallo, patte | JS e Python concordano sugli esiti definiti; zero mosse illegali applicate |
| A02 | PGN con varianti/commenti/FEN iniziale, input malformato e file oltre limite | Round-trip semantico dei dati supportati; errore preciso senza perdere la partita attiva |
| A03 | Replay di tutte le PV e bestmove su corpus | Zero linee illegali mostrate; stato terminale verificato |
| A04 | Posizioni favorevoli al Bianco/Nero, matto, bound e tavola ruotata | Score e barra mantengono semantica; nessuna conversione mate→CP |
| A05 | 100 cambi rapidi di posizione, undo/redo e import con job attivi | Zero eventi di vecchia revisione applicati alla tavola/coach correnti |
| A06 | Stop/restart UCI, messaggi tardivi, readyok durante ricerca | Nessun messaggio attribuito al job nuovo; timeout provoca recupero limitato |
| A07 | Duplicazione e cancellazione di richieste condivise | Una ricerca per chiave equivalente; l'interessato rimasto riceve il risultato |
| A08 | Ollama scollegato, tag assente, output malformato e testo con tattica inventata | Motore e commenti deterministici restano fruibili; blocchi inventati respinti |
| A09 | Mossa giocata fuori dalle MultiPV e score di profondità diversa | Confronto dedicato o giudizio provvisorio; nessuna etichetta definitiva senza evidenza comparabile |
| A10 | Tattiche ambigue, pezzi attaccati da inchiodati e sacrifici apparenti | Distinzione geometria/legalità/guadagno; nessuna falsa affermazione forzata nel corpus |
| A11 | Chiusura/riapertura app, migrazione, writer occupato e disco non scrivibile | Dati confermati recuperabili; stato non salvato esplicito; backup coerente |
| A12 | Domande e PGN che contengono istruzioni ostili | Nessun tool, esfiltrazione o aggiramento del validatore tramite il modello |
| A13 | Lezioni/esercizi con più risposte buone e difese alternative | Soluzioni legali equivalenti accettate; obiettivo didattico verificato |
| A14 | Import ripetuto e revisione approfondita della stessa partita | Nessun raddoppio degli errori nel profilo; prove aggiornate con versione |
| A15 | Uso con rete esterna disabilitata, asset/pesi già installati | Gioco, analisi, coach e memoria funzionano senza cloud |
| A16 | Richiesta da origine non consentita e WebSocket privo di sessione | Nessun accesso a dati/API locali |
| A17 | Viewport 360 px, desktop e zoom 200%; tastiera e reduced motion | Tavola leggibile, nessun controllo essenziale perso, percorso alternativo al drag |
| A18 | Inventario build/asset | Colori esatti, dodici SVG pieni coerenti, attribuzioni e sorgente motore esatta |

Gli zeri del corpus sono criteri di regressione, non una dimostrazione di
correttezza universale. Precisione e copertura dei rilevatori vanno riportate
separatamente: è preferibile dichiarare un motivo non riconosciuto che inventare
una certezza. I casi sconosciuti diventano nuove fixture con revisione umana.

## 4. Strategia dei test

- **Unitari:** identità/hash, score/bound, parser UCI, predicati tattici, renderer,
  cache e policy di classificazione. Node test runner per TypeScript, pytest per Python, come fissato in M0.
- **Conformità:** stesso corpus fra Chess.js e python-chess, inclusi FEN con
  en passant e contesti di ripetizione. Gli scarti bloccano la release.
- **Integrazione:** Worker reale, API, database temporaneo e Ollama locale
  quando disponibile. Le suite senza Ollama usano fixture esplicitamente di test;
  non sono presentate come prova dell'inferenza vera.
- **E2E:** Playwright per partita, import, revisione, cancellazione, recupero e UI.
  La promozione non può essere coperta solo da un test del reducer.
- **Robustezza:** input limitati, JSON incompleti, stream troncati, worker crash,
  ordini di messaggi inattesi e migrazioni interrotte.
- **Didattica:** corpus annotato con motivi e controesempi, rubriche di chiarezza
  per livello e revisione umana delle spiegazioni. Nessun LLM-judge è usato come
  autorità sulla verità tattica.

Le verifiche statiche includono typecheck, lint e validazione dei contratti
generati. La CI verifica unitari/integrazione deterministica; la prova reale
Gemma e i benchmark hardware sono locali, riproducibili e distinti dalla CI.

## 5. Protocollo dei benchmark

I report M0 e M1 conservano le misure effettive anonimizzate. Le soglie
seguenti sono obiettivi progettuali, non risultati automaticamente acquisiti.

Preparare almeno 60 posizioni con provenienza riutilizzabile: aperture, tattiche,
posizioni calme, re esposto, promozioni, finali, situazioni terminali e contesti
di ripetizione. Tenere un insieme separato di validazione per evitare di
calibrare tutte le soglie sugli stessi esempi. Aggiungere partite brevi e lunghe
per la revisione batch, con input e ordine fissati.

Registrare pubblicamente solo metodo, campioni, versione/digest WASM/NNUE,
thread/hash, MultiPV, opzioni di forza, digest Gemma, quantizzazione dichiarata,
contesto, prompt, limiti token e concorrenza. Separare:

1. Caricamento a freddo e modello già residente.
2. Cache miss, hit in RAM e hit persistente.
3. Stockfish da solo, Gemma da solo ed esecuzione concorrente.
4. Single thread e multithread su configurazioni esplicitamente identificate.
5. Sessione singola, cambi rapidi e revisione con prefetch attivo/disattivo.

Usare almeno cinque ripetizioni per posizione per le misure rapide e dichiarare
numero effettivo di prove per inferenza e cold start. Riportare p50/p95, massimi,
dispersione, errori, timeout e condizioni; non scartare silenziosamente gli errori.
Le misure cold start dichiarano se includono avvio servizio e caricamento pesi;
non svuotano arbitrariamente cache di sistema o dati personali.

| Metrica | Come si misura | Obiettivo iniziale, non risultato |
| --- | --- | --- |
| Commit interazione → frame aggiornato | Performance marks e browser trace | p95 ≤ 100 ms nel protocollo di prova dichiarato |
| Long task UI durante ricerca | PerformanceObserver e trace | Nessun task ≥ 50 ms attribuibile al calcolo motore nel main thread |
| Prima valutazione legale disponibile | Da mossa applicata a snapshot valida | Baseline misurata; soglia concordata dopo M0, distinguendo cold/warm |
| Approfondimento | Tempo/nodi/profondità e stabilità del bestmove | Budget iniziali sperimentali, nessuna profondità minima universale |
| Primo token Gemma / primo blocco pubblicato | Tempi separati backend/renderer | Report entrambi; non chiamare il primo token "spiegazione verificata" |
| Stop client / stop Worker / rilascio Ollama | Marcatori distinti e osservazione job | Zero risultati obsoleti visibili; risorse liberate entro budget da misurare |
| Cache e deduplica | Contatori hit/miss e lavori effettivi | Una generazione per chiave e contesto equivalente mentre è in corso |
| Memoria e pressione risorse | RSS backend/Worker, osservazioni processo Ollama quando accessibili | Nessun OOM; tetti espliciti dopo misura RAM M0 |
| Precisione rilevatori | TP/FP/FN sul corpus annotato | Zero falsi fatti concreti pubblicati nel corpus di accettazione; recall riportato |
| Revisione completa | Tempo, risorse e correttezza per partita | Risultati parziali salvati, ripresa senza duplicazioni |

Per iniziare le prove si possono usare budget rapidi di 100–300 ms e
approfondimenti di 1–3 s, con tetti di nodi/tempo. Sono **parametri sperimentali
di ricerca**, non promesse di risposta: caricamento, hardware e scheduling
concorrono alla latenza reale. L'interfaccia deve restare utilizzabile anche
quando nessun bestmove è ancora disponibile.

Salvare JSON/CSV grezzi, configurazione e script in `benchmarks/`, con report
versionati. Una regressione si valuta su condizioni confrontabili; nuovi test
si aggiungono quando un cambiamento introduce un rischio, senza moltiplicare
suite che ripetono soltanto i dettagli dell'implementazione.

## 6. Criticità, mitigazioni e decisioni da chiudere

| Criticità | Impatto | Mitigazione / decisione |
| --- | --- | --- |
| Ollama non raggiungibile dalla sessione | Inferenza non provata | Preflight da ambiente con loopback disponibile; nessuna sostituzione del modello |
| RAM ignota e contesa CPU/memoria | Latenza, swap o OOM | Misura concorrente; contesto ridotto, un job Gemma e budget conservativi |
| Node assente dal PATH | Frontend non eseguibile | Predisporre toolchain in M0 e fissare versioni |
| Compatibilità Python 3.14 | Dipendenze non installabili o non testate | Venv e smoke test; runtime supportato fissato se necessario |
| Dimensione WASM/NNUE | Avvio lento e memoria | Misurare build completa/leggera; asset locali e digest distinti |
| Isolamento cross-origin | Thread indisponibili o asset bloccati | Header corretti, same-origin e fallback single thread verificato |
| Cache senza storico | Valutazioni errate sulle patte | Identità completa e limiti al riuso per trasposizione |
| UCI privo di request ID | Risultati assegnati alla posizione sbagliata | Serializzazione, drain `bestmove`, epoche e test con messaggi tardivi |
| Ricerca selettiva e orizzonte tattico | Etichette instabili o conclusioni eccessive | Provvisorietà, ricerca mirata, distinzione linea/prova esaustiva |
| Prosa libera non verificabile in generale | Spiegazioni persuasive ma false | Piano a proposizioni tipizzate e renderer controllato; estensione graduale del dominio |
| Streaming JSON incompleto | Pubblicazione prematura | Buffer di unità complete validate; misurare latenza dei blocchi |
| Batch dipendente dal browser | Revisione sospesa chiudendo la scheda | Checkpoint e stato esplicito; adapter nativo futuro se necessario |
| Scritture SQLite frequenti | Contesa e blocco API | Coalescing, writer unico, transazioni brevi e I/O fuori event loop |
| Patte e normalizzazione diverse JS/Python | Incoerenza regolamentare | Corpus di conformità e policy comune |
| Licenze dei componenti e degli asset | Distribuzione non conforme | Inventario della copia esatta, sorgenti corrispondenti e licenza progetto GPL-3.0-or-later |

Le scelte aperte non modificano le tecnologie approvate: riguardano versioni,
build e budget misurabili. La licenza del codice è GPL-3.0-or-later; il packaging
si verifica prima di distribuire. Nessun servizio a pagamento o account cloud
è un requisito di implementazione.

## Stato della consegna M1

La guida operativa è in `06-m1-guide.md`, il controllo privacy in
`07-privacy.md` e l'esito con tutte le prove in
`../benchmarks/reports/m1/report.md`. Le verifiche browser automatizzate bloccate
non sono equiparate alle prove UI realmente effettuate nel browser integrato.
La pubblicazione dello storico originale è bloccata; è prevista una copia
sanitizzata distinta, senza alcuna riscrittura o push automatico.

## Consolidamento M1.1

La verifica della copia con installazioni offline separate, l'immutabilità del
dominio, le identità di sessione e i cicli di distruzione sono consolidati.
L'esito aggiornato è in `../benchmarks/reports/m1-1/report.md`. Le verifiche DOM
restano distinte dagli E2E. M2 è stata successivamente autorizzata con questo
debito esplicitamente aperto.

## Consegna M2

L'implementazione e i budget sono descritti in `09-m2-engine.md`, gli esiti in
`../benchmarks/reports/m2/report.md`. Il debito bloccante è in
`10-technical-debt.md`. Il contratto M3 è definito e verificato senza inferenza;
quella consegna terminava al perimetro M2.

## Stato M3

M3 è autorizzata e ha stato PARTIAL. L’inferenza reale e la matrice browser
restano bloccate nella sessione di verifica. M4 richiede autorizzazione distinta.

### M3.1

Consolidamento autorizzato e consegnato come PARTIAL per i blocchi ambientali
di inferenza reale ed E2E. La revisione partita prevista da M4 è separata e
non autorizzata. I 30 criteri aggiornati sono nel
[report M3.1](../benchmarks/reports/m3-1/report.md).

## Stato M4

M4 è autorizzata con riserva. Game Review è implementata e verificata
in CLI e ASGI. La milestone resta PARTIAL per validazione browser, Gemma
applicativa e copertura tattica limitata. M5 e M6 non sono autorizzate.

## Stato M5

M5 è autorizzata con riserva e resta PARTIAL per le verifiche applicative
reali e le lacune del catalogo avanzato. M6 non è autorizzata.

## M6 — Chiusura della roadmap originaria

M6 PARTIAL. La build preliminare `0.1.0-rc.1` ha esecuzione locale,
consolidamenti a coach, cache e lezioni e verifiche eseguite via CLI, ASGI
e browser gestito. La matrice E2E obbligatoria, la qualità didattica
(Gemma 4) nell'insieme delle modalità e i gate di rilascio restano aperti.
Esiti distinti nel [report M6](../benchmarks/reports/m6/report.md).
