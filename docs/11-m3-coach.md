# M3 — Istruttore locale

Avviare la build tramite il server Python descritto nel README. Il pannello
Istruttore locale usa lo stesso origin del server. Il frontend resta operativo
se il servizio è assente. Il frontend può mostrare la prima candidata Stockfish;
le evidenze deterministiche approfondite sono elaborate in Python e funzionano
con Ollama spento. Durante le partite contro il computer il coach segue la
visibilità dell'assistenza M2. La memoria è disattivata inizialmente.

## Percorso dei dati

Chess.js resta autorevole sulla partita. Il Worker M2 produce le ricerche e
annulla i consumatori di posizioni obsolete. Il coach usa la consegna M2 con
identità del consumatore e origine del calcolo. Il server rigioca FEN, storia,
SAN e PV indipendentemente. Un confronto consolidato in centipawn richiede
ricerche libera e vincolata nella stessa radice, budget e profondità, bound
esatti e profilo coerente. La perdita viene ricontrollata dal punto di vista di
chi ha mosso. Le valutazioni, sempre attribuite a Stockfish, rimangono stime.
Il browser locale è la fonte computazionale originaria: il server verifica la
coerenza dei dati ricevuti e non ricalcola la valutazione Stockfish.

`understanding.py` restituisce ID deterministici, chiave di posizione,
revisione, categoria, pezzi, case, metodo, fonte, PV e condizioni. Le etichette
Fatto, Mossa verificata, Schema geometrico, Analisi Stockfish e Indizio
posizionale spiegano la natura del supporto. Un bersaglio indifeso, un
allineamento da infilata o una forchetta geometrica richiedono verifica delle
risposte. Matto in uno e catture immediate sono controllati sulle mosse legali.
Il saldo delle prime tre semimosse di una PV conta solo le catture lungo quella
linea, con en passant. Sicurezza del re e attività sono conteggi geometrici.
La copertura delle forchette geometriche è limitata al cavallo. Infilate,
inchiodature relative e attacchi scoperti usano raggi; non dimostrano una
combinazione forzata. I cambiamenti fra posizioni coprono materiale e anello
del re. Nell'allenamento il confronto M2 può evidenziare una perdita senza
attribuirle una causa tattica priva di prova.

Il feedback usa template italiani. Per un'alternativa non presente nelle PV,
scrivere per esempio «Cosa succede se gioco e2e4?» oppure «Se gioco Nf3?».
Il client verifica la notazione e inoltra una ricerca vincolata allo scheduler
M2. Case e varianti si possono esplorare senza modificare lo studio originale.
Il livello didattico limita numero di blocchi e lunghezza delle PV cliccabili,
con più indicazioni per leggere la geometria al livello principiante.
La conversazione è legata alla revisione visualizzata e conserva al massimo
due domande precedenti in RAM. Le domande vengono usate per ordinare le
evidenze. Per domande fuori copertura resta il feedback verificabile disponibile.

## API e modello

`/api/v1/coach/health` controlla il tag esatto. `POST /api/v1/coach/jobs`
consuma il payload definito da `CoachRequest` e restituisce NDJSON. Ogni evento
porta il contesto. Il primo evento utile è `deterministic`, seguito da
`block`, `complete` o `fallback`. L'annullamento client chiude lo stream. Il
server segnala anche le revisioni superate e interrompe il flusso a valle.
Quattro richieste simultanee complessive, una generazione attiva e al massimo
una domanda esplicita in attesa di una generazione automatica annullata.
La cache RAM conserva fino a 32 risposte validate per contesto compatibile.
Una cancellazione logica non prova il rilascio delle risorse GPU. Richieste e
risposte HTTP non abilitano strumenti, processi o navigazione per il modello.

L'adapter usa Ollama sul solo loopback, senza proxy e redirect. Usa
`gemma4:12b`, JSON Schema `Plan`, streaming, `num_ctx=8192`, `num_predict=192`
per il commento ordinario e 384 per una domanda. Il prompt riserva 2048 unità
per template/schema oltre all'output, usa byte UTF-8 come stima conservativa,
deduplica e seleziona le evidenze, conta quelle omesse e conserva le priorità
tattiche essenziali. Il contatore effettivo `prompt_eval_count` viene controllato
a fine flusso. Il margine non misura la tokenizzazione reale: ritenzione di
contesto e troncamento vanno ancora verificati sul modello installato.

Il modello seleziona soltanto ID e concetti dal vocabolario controllato.
Il renderer verifica esistenza, pertinenza del concetto e supporto;
le affermazioni sono prodotte esclusivamente da template. JSON malformato,
evidenza sconosciuta, concetto incompatibile, tag inatteso, risposta
incompleta o timeout attivano il fallback. La verifica avviene sull'intero piano prima di pubblicare blocchi AI, così una
risposta parziale o con chiavi duplicate non lascia frammenti visibili.
Il livello deterministico continua a essere disponibile subito. Un tentativo
di generazione per richiesta. API upstream [Ollama Generate](https://docs.ollama.com/api/generate).

## Preferenze e memoria

`GET/PUT /api/v1/coach/preferences` gestisce il livello e il consenso.
`DELETE /api/v1/coach/memory` interrompe i job associati e azzera preferenze,
cache e dati persistenti. SQLite risiede in `.cache/coach/`, con migrazione
iniziale tramite `user_version`, transazioni, integrità referenziale, query
parametrizzate, journal `DELETE` e `secure_delete`. La cancellazione esegue
anche `VACUUM`. La memoria conserva al massimo 256 posizioni di allenamento,
insieme a partita, mossa, analisi, classificazione, evidenze e commento
deterministico. Il digest di Stockfish invalida le analisi incompatibili.
Le domande e il testo grezzo del modello non vengono persistiti. Il database
personale e i relativi journal sono esclusi e bloccati dall'audit pubblicabile.

La prima osservazione persistita richiede una perdita comparabile e la cattura
di un pezzo nella prima risposta mostrata da Stockfish. La formulazione
conserva questo limite. Tre osservazioni distinte rendono il segnale ricorrente
nel campione e modificano l'ordine delle evidenze, senza inferire Elo o profili
definitivi. Le altre categorie di errore richiedono corpus e verificatori
specifici; non vengono dedotte da una semplice etichetta geometrica.

## Verifica ripetibile

- Regressioni anonime: `python3 scripts/m3/run.py`.
- Benchmark dal venv: `python3 scripts/m3/bench.py --samples 10`.
- Browser su server locale attivo: `node scripts/m3/browser.mjs`.
- Copia sanitizzata: `python3 scripts/m1/verify-sanitized.py --milestone m3`.
- [Report M3](../benchmarks/reports/m3/report.md) e [debito tecnico](10-technical-debt.md).


## M3.1 — Consolidamento

Il [corpus sintetico versionato](../tests/m3/fixtures/corpus-v1.json) contiene
169 FEN finali distinti con FEN iniziale, cronologia, mossa di interesse,
risultati attesi, categorie vietate dove pertinenti e metodo di verifica.
Il test confronta catture, arrocchi, matti in una mossa, mobilità e risultati
terminali con riferimenti precalcolati dal generatore legale e dal replay
python-chess. Le annotazioni per i motivi provengono da costruzioni manuali.
La legalità dipende quindi anche dalla stessa libreria usata a runtime.
Cinque casi hanno un controllo supplementare Stockfish WASM CLI a profondità
12, 1 thread e Hash 64 MiB, senza modificare la configurazione del browser.
`scripts/m3/reference.py` ripete queste ricerche.

Il confronto didattico affianca la prima risposta nelle linee della mossa
giocata e di quella alternativa su finestre di eguale lunghezza. La perdita
in centipawn non viene attribuita automaticamente alla cattura mostrata.
Il matto in una mossa mancato è verificabile dalla posizione precedente
mediante generazione legale e replay. Il coach risponde sull'arrocco e
dichiara i limiti per minacce o confronti senza conseguenze concrete.
Una forchetta resta uno schema geometrico; il corpus include una risposta
che cattura il cavallo autore del doppio attacco. Il ramo scoperto e il doppio
attacco si riferiscono ad attacchi geometrici effettivamente nuovi.

SQLite v2 mantiene le osservazioni preesistenti ma esclude dai conteggi
attivi le v1 che non sono state riesaminate. Le categorie v2 sono
`capture_after_error` (perdita comparabile e saldo peggiore nella finestra
delle risposte mostrate) e `missed_mate_in_one` (alternativa di matto
immediato realmente legale). Si memorizzano soltanto mosse immesse
dall'utente in allenamento. Nessuna registrazione per modalità computer,
cronologia, import o rami ipotetici. Tre osservazioni deduplicate attivano
la priorità didattica della categoria, senza inferire forza o Elo.

Il prompt esplicita i limiti delle linee ed elenca una prova essenziale per
categoria prima degli elementi facoltativi. La stima include schema/template,
SAN, domanda, cronologia e riserva per l'output. La cronologia più vecchia
viene omessa se non rientra. Un conteggio effettivo fuori budget produce
fallback; ritenzione e tokenizzazione restano da misurare con Gemma reale.

Per i numeri e la matrice di accettazione consultare il
[report M3.1](../benchmarks/reports/m3-1/report.md).
