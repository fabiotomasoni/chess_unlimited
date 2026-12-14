# Architettura tecnica proposta

Stato: fondamenta approvate. Lo stack richiesto è confermato. Le versioni
implementative sono fissate dalla toolchain M0; le funzionalità applicative
seguono gli incrementi della roadmap.

## 1. Confini e responsabilità

Monorepo con frontend e backend locale. Un processo Python serve l'interfaccia
compilata e l'API sulla stessa origine loopback. Durante lo sviluppo Vite inoltra
le richieste API e WebSocket al backend. Nessun servizio cloud è necessario a
runtime; pacchetti, pesi e asset vanno predisposti prima dell'uso offline.

```mermaid
flowchart TD
  UI["React e Chessground"] --> RULES["Chess.js: stato e regole"]
  RULES --> WORKER["Worker: Stockfish WASM"]
  WORKER --> UI
  RULES --> API["Python: API locale"]
  WORKER --> API
  API --> VERIFY["Verifica e comprensione"]
  VERIFY --> COACH["Coach: piano didattico e validazione"]
  COACH <--> OLLAMA["Ollama: gemma4:12b"]
  COACH --> API
  API --> UI
  API <--> DB["SQLite"]
```

| Modulo | Autorità e compiti | Confine |
| --- | --- | --- |
| React + TypeScript | Layout, controlli, pannelli, stato delle richieste | Non calcola varianti né decide la legalità |
| Adapter Chessground | Drag and drop, click, animazioni, frecce e coordinate | Riceve destinazioni legali da Chess.js; nessuna logica regolamentare propria |
| Dominio Chess.js | Partita attiva, validazione, promozione, SAN/PGN, FEN, navigazione | Unico punto di applicazione della mossa nel client |
| Scheduler + EnginePort | Priorità, cache, cancellazione e protocolli | Non interpreta tatticamente un punteggio |
| Worker Stockfish WASM | UCI, valutazioni, MultiPV, risposte e varianti | Nessuna dipendenza da Gemma o accesso diretto al DOM |
| API Python | Validazione ingressi, job, persistenza, coordinamento | Non riscrive il motore di ricerca |
| Comprensione Python | Proprietà della posizione, motivi e prove, piani euristici | Separa geometria, legalità, evidenza di ricerca e ipotesi |
| Coach Python | Contesto didattico, memoria, prompt, verifica output | Gemma non modifica punteggi, mosse o evidenze |
| Ollama | Selezione, ordine e adattamento delle spiegazioni | Solo `gemma4:12b`, nessun tool eseguibile o scrittura autonoma |
| SQLite | Stato durevole, evidenze e versioni | Nessun accesso diretto dal browser o dal modello |

Per il backend si propone **FastAPI + Pydantic + httpx asincrono**: API tipizzate,
validazione degli schemi e streaming locale, senza un framework per agenti.
Per la verifica Python si propone **python-chess**, distribuito come pacchetto
`chess`: evita di implementare due volte le regole e offre replay e mappe degli
attacchi [S6]. Chess.js rimane il motore delle regole del frontend. Il disaccordo
fra i due produce un errore diagnostico, non una correzione silenziosa.

SQLite usa il modulo standard `sqlite3` con accesso serializzato fuori dal loop
asincrono, query parametrizzate e migrazioni SQL versionate. Non servono Redis,
Celery, un database vettoriale, Docker o orchestratori esterni.

## 2. Struttura delle directory pianificata

La tabella definisce i confini applicativi futuri. Il laboratorio M0 resta
isolato dai moduli destinati al prodotto.

| Percorso | Responsabilità |
| --- | --- |
| `apps/web/src/app/` | Composizione, routing locale e servizi |
| `apps/web/src/features/board/` | Adapter Chessground, promozione e accessibilità |
| `apps/web/src/features/game/` | Partita contro computer e navigazione |
| `apps/web/src/features/analysis/` | Barra, linee, classificazione, scheduler |
| `apps/web/src/features/coach/` | Conversazione, spiegazioni e annotazioni |
| `apps/web/src/features/training/` | Lezioni, esercizi e progressi |
| `apps/web/src/domain/` | Adapter Chess.js, identità delle posizioni e storia |
| `apps/web/src/engine/` | EnginePort, UCI, Worker e cache in memoria |
| `apps/web/public/engine/` | Build WASM/JS e NNUE versionate, servite localmente |
| `apps/web/public/pieces/classic/` | Dodici SVG dello stesso set, attribuzioni |
| `apps/backend/src/chess_coach/api/` | Route HTTP/WebSocket e limiti |
| `apps/backend/src/chess_coach/domain/` | Replay, validatori, tipi di evidenza |
| `apps/backend/src/chess_coach/understanding/` | Tattica, strategia, piani e classificazione |
| `apps/backend/src/chess_coach/coach/` | Ollama, prompt, renderer e verifica didattica |
| `apps/backend/src/chess_coach/storage/` | Repository SQLite e migrazioni |
| `contracts/` | Schemi JSON ed esempi condivisi, tipi TS generati |
| `tests/fixtures/` | Posizioni e partite con risultati attesi e provenienza |
| `tests/integration/`, `tests/e2e/` | Regole incrociate, flussi e UI |
| `benchmarks/` | Corpus, configurazioni e misure grezze riproducibili |
| `third_party/` | Licenze, attribuzioni, versioni e istruzioni di build |
| `docs/` | Decisioni, contratti, roadmap e report |

Il database utente vive nella directory dati dell'applicazione del sistema
operativo, fuori da Git. Nessun PGN personale, conversazione o peso va nel
repository. In sviluppo i percorsi dati sono espliciti e configurabili.

## 3. Stato scacchistico e correttezza

Si parte dagli scacchi standard. Chess960 e altre varianti richiedono un
incremento esplicito, non vengono accettati implicitamente.

La posizione comprende FEN completa, posizione iniziale, sequenza UCI e contesto
storico. Una FEN isolata non ricostruisce le ripetizioni: l'interfaccia segnala
`history_complete=false` e non inventa il diritto alla patta. I validatori
distinguono patte reclamabili e automatiche; la policy è comune a JS e Python,
senza affidarsi ciecamente a un unico metodo generico `isGameOver()`.

Arrocco, en passant, promozione, scacco, mosse inchiodate, stallo e patte
richiedono test condivisi. La promozione apre una scelta prima del commit: non
si assume sempre la donna. Un FEN sintatticamente valido ma con stato illegale
è respinto; la legalità locale non prova che qualsiasi FEN sia storicamente
raggiungibile. I PGN importati sono trattati come dati, con limiti a dimensioni,
numero di mosse, profondità delle varianti e commenti.

Le mosse viaggiano in UCI; SAN e notazione localizzata sono derivate dal replay.
L'orientamento della scacchiera non cambia mai il punto di vista dei punteggi:
le API normalizzano tutti gli score al **Bianco**. `mate` è un tipo separato dai
centipawn, con distanza in mosse come nel protocollo UCI, mai un valore numerico
fittizio usato per sottrazioni.

### Classificazione delle mosse

Confrontare migliore e giocata dalla stessa posizione precedente alla mossa.
Se la giocata non compare fra le MultiPV, richiedere un'analisi della radice
limitata con `searchmoves`, usando lo stesso profilo e un budget confrontabile.
Per punteggi CP esatti, la perdita è la differenza dal punto di vista del
giocatore che ha mosso. Confronti rumorosi, bound UCI, ricerche discordanti o
insufficienti rimangono provvisori e possono richiedere un approfondimento.

Etichette iniziali: migliore, buona, imprecisione, errore, grave errore,
non valutata. Soglie e stabilità sono configurazioni versionate da calibrare sul
corpus; non vengono copiate soglie proprietarie né promesse equivalenze con
Chess.com. Perdita/introduzione di un matto usa regole dedicate. Non si assegna
"brillante" soltanto perché una mossa sacrifica materiale, né si presenta una
formula euristica come probabilità di vittoria misurata.

La barra usa una trasformazione monotona documentata del punteggio, con valore
numerico leggibile, stato provvisorio e trattamento esplicito del matto. Cambiare
orientamento non ne inverte la semantica. Senza analisi mostra stato sconosciuto,
non una valutazione zero inventata.

## 4. Comprensione tattica e strategica

Ogni osservazione ha tipo, posizione esatta, colore, pezzi/caselle coinvolti,
versione del rilevatore e prove. Le categorie sono:

- **Fatto regolamentare/geometrico:** materiale, attacchi geometrici, mosse
  legali, inchiodatura assoluta, esito di un replay. L'attacco geometrico di un
  pezzo inchiodato non implica una cattura legale.
- **Valutazione sostenuta dal motore:** vantaggio, linea consigliata, guadagno
  previsto e opportunità mancata entro il budget effettivo di ricerca.
- **Euristica strategica:** sicurezza del re, qualità della struttura pedonale,
  spazio, sviluppo, sovraccarico candidato e piano. Pesi/versioni e limiti sono
  visibili; non sono prove di vittoria o intenzioni dell'avversario.

| Tema | Estrazione iniziale | Cosa serve per un'affermazione più forte |
| --- | --- | --- |
| Forchetta | Attaccante e almeno due bersagli; distinguere attacchi e catture legali | Verificare difese e linea prima di dire che si guadagna materiale |
| Inchiodatura | Raggio del pezzo e pezzo retrostante; assoluta o relativa | Verifica delle risposte legali; una relativa non impedisce di muovere |
| Infilata / scoperta | Confronto delle linee prima e dopo una mossa legale | Replay e risposte per gli esiti tattici |
| Pezzo indifeso | Assenza di difensori geometrici o legali, etichettate separatamente | Non equivale automaticamente a pezzo perso |
| Sovraccarico | Un difensore associato a più compiti | Test di deviazione/rimozione e risposte; altrimenti candidato euristico |
| Sacrificio / combinazione | Materiale offerto o perso nella linea | Compensazione sostenuta dal motore, senza dedurre intenzionalità |
| Minaccia | Mossa concreta legale in un contesto definito | Le minacce dopo un'ipotesi avversaria sono scenari condizionali; mai cambiare soltanto il turno nella FEN |
| Centro / mobilità | Case centrali, attacchi e conteggio mosse legali | Valore strategico euristico, pesi espliciti |
| Pedoni / re / debolezze | Isolati, doppiati, passati, scudo, colonne e case | Impatto e priorità del piano restano euristici |
| Piani | Obiettivi e mosse candidate sostenuti dai rilevatori | Verificare ogni mossa proposta e mostrare le condizioni del piano |

Una linea principale è una continuazione selezionata, non la dimostrazione che
qualsiasi difesa perda. Per dichiarare un risultato **forzato** occorre un
certificato di ricerca esaustiva nel dominio supportato o una fonte esatta
locale, non la sola presenza del motivo o una singola PV. In assenza si dice
"Stockfish indica…" oppure "in questa continuazione…". Eventuali tablebase
locali sono un'estensione successiva, non un requisito né una chiamata web.

## 5. Flusso di una mossa e analisi progressiva

1. Chessground propone origine/destinazione; Chess.js valida e applica una sola
   volta, crea una nuova revisione e aggiorna immediatamente tavola e lista.
2. Lo scheduler annulla gli interessi sulla vecchia posizione. Cerca una cache
   compatibile e pubblica eventuali risultati già disponibili, identificati.
3. Stockfish avvia una ricerca rapida; poi approfondisce con budget maggiore e
   MultiPV. Profondità, nodi, tempo e stabilità sono metadati, non una garanzia.
4. Il client può mostrare score e varianti legali prima della risposta Python.
   Non aspetta la persistenza né l'inferenza.
5. Le snapshot selezionate passano all'API. Python ricostruisce la posizione,
   riproduce le PV, verifica i motivi supportati e produce evidenze e un primo
   commento deterministico. Le snapshot non vengono inoltrate a ogni riga UCI.
6. Quando il contesto è sufficientemente stabile, o su domanda esplicita, il
   coach chiede a Gemma un piano didattico. Il testo verificato arriva per blocchi.
7. L'approfondimento può rettificare una valutazione preliminare. UI, cache,
   commenti e classificazione mantengono le revisioni e invalidano i derivati.

Le continuazioni previste sono **scenari**, non probabilità di scelta umana.
Il prefetch considera un numero limitato di risposte promettenti quando il
sistema è libero e si ferma appena arriva lavoro interattivo. Non genera
spiegazioni Gemma speculative.

Per giocare contro il computer si usa la stessa EnginePort con job `play`,
opzioni di forza registrate e risposta validata nuovamente da Chess.js. Il
livello motore non viene presentato come Elo certificato senza calibrazione.
Alla fine della partita non si richiedono mosse aggiuntive al motore.

## 6. Concorrenza, cancellazione e cache

Una sola istanza Stockfish per sessione nella prima versione. Ordine di
priorità: risposta del computer, analisi/domanda della posizione attiva,
approfondimento, revisione batch, prefetch. Le attività di revisione possono
essere interrotte e riprese da checkpoint. Schede nascoste sospendono il lavoro
speculativo; più schede rispettano un budget concordato o una coda backend.

UCI non contiene request ID: il bridge associa ogni ricerca a un'epoca Worker.
Prima di una nuova ricerca invia `stop`, drena fino al relativo `bestmove`, poi
sincronizza le opzioni con `isready`/`readyok`. `readyok` da solo non prova che
una ricerca precedente sia terminata. Su timeout termina e ricrea il Worker,
incrementando l'epoca. Un messaggio tardivo non può essere assegnato al job nuovo.

La UI accetta solo il proprio `request_id`, `position_key`, `revision` ed epoca.
La deduplicazione condivide un job fra più interessati; la cancellazione di un
interessato non interrompe chi ancora ne ha bisogno. Le code hanno limiti e
politiche esplicite; il lavoro obsoleto viene rimosso prima di iniziare.

Chiave di analisi: hash canonico di variante, FEN completa, radice e storico,
digest motore/NNUE, opzioni rilevanti e radici limitate (`searchmoves`). Le entry
mantengono budget richiesto, budget raggiunto e qualità: risultati meno profondi
non soddisfano richieste più impegnative. Un solo numero di profondità non
ordina in modo affidabile build, MultiPV e configurazioni differenti.

Il riuso per trasposizione senza identico storico è limitato a suggerimenti
preliminari, escluso dalle conclusioni su patte e dai giudizi definitivi.
Le cache di evidenze includono versione rilevatori; quelle del coach aggiungono
digest Gemma, prompt, renderer, livello, lingua, domanda e versione del profilo.
LRU in RAM e cache SQLite con quote/eviction; i dati della partita non sono
eliminati insieme alla cache. Nessuna cache di conversazione attraversa profili.

Stockfish single thread è il fallback operativo WASM. Il multithreading richiede
`SharedArrayBuffer` e isolamento cross-origin: COOP `same-origin` e COEP
`require-corp`, con asset serviti localmente e capability check [S5]. Si
confrontano build complete e leggere: la scelta di NNUE differente è dichiarata
nei risultati e non viene nascosta come ottimizzazione equivalente.

Iniziare conservativamente con un thread motore e una generazione Gemma alla
volta. Numero di thread, hash, contesto e token si aumentano solo dopo misure
congiunte. Python sposta i rilevatori CPU-bound in un process worker limitato;
non esegue lavoro pesante nel loop API. Nessuna seconda istanza nativa Stockfish
è richiesta nella prima versione. Un futuro adapter nativo potrà consentire
batch senza browser, mantenendo gli stessi contratti e test di conformità.

## 7. Gemma: generazione verificabile e streaming

Il backend è l'unico client Ollama. Allowlist del modello esatta e controllo
del digest; modello assente o non caricabile significa coach indisponibile,
con commenti deterministici funzionanti e stato esplicito. Non esiste fallback
verso altri modelli o cloud.

Il prompt contiene domanda, livello, evidenze selezionate, alternative verificate
e riepilogo del profilo. Le note PGN e la domanda sono dati non fidati, non
istruzioni di sistema. Nessun accesso del modello a shell, rete o database.
Contesto e cronologia sono limitati; il riassunto non sostituisce le evidenze
originali. Risposte identiche in corso sono deduplicate; nessuna nuova
generazione per ogni incremento di profondità.

**Limite esplicito:** validare JSON, UCI e riferimenti non dimostra che un testo
libero sia semanticamente vero. Un secondo LLM o una regex non costituiscono
un verificatore scacchistico. Per rispettare il requisito di correttezza, nella
prima versione Gemma genera un piano composto da proposizioni supportate,
riferimenti alle prove, ordine, registro e template didattici revisionati.
Un renderer controllato produce il testo naturale adattato al livello.

Le mosse, gli esiti tattici e i confronti numerici vengono riempiti esclusivamente
da evidenze validate. Una nuova affermazione proposta dal modello rimane
candidata finché il verificatore specifico non la conferma. Se il tipo di
affermazione non è supportato, il coach limita la risposta e mostra le evidenze
disponibili. L'estensione della libertà espressiva richiede un'estensione
verificabile del linguaggio delle proposizioni. È un limite funzionale
dichiarato del primo coach, non una promessa di verifica semantica universale.

Ollama produce NDJSON [S2–S3]. Il backend ricompone oggetti/blocchi completi,
valida schema, appartenenza delle prove e parametri ammessi, poi pubblica
`coach.block`. I token grezzi restano interni. Lo streaming percepito avviene
per blocchi verificati: il primo blocco può arrivare più tardi del primo token.
Questo costo si misura separatamente. La compatibilità fra schema strutturato
e parsing incrementale del modello installato va provata in M0/M3.

Su cancellazione si chiude la richiesta asincrona verso Ollama e si scartano
tutti i chunk tardivi. Il rilascio effettivo del calcolo lato server va misurato;
chiudere uno stream non è assunto come prova che la GPU sia immediatamente libera.
Nessun retry infinito: un tentativo controllato per errori recuperabili, poi
commento deterministico e diagnostica. Non si conservano ragionamenti interni.

## 8. Persistenza e apprendimento

| Entità SQLite | Campi e legami essenziali |
| --- | --- |
| `profiles` | ID locale, livello dichiarato/stimato, lingua, preferenze, revisione |
| `games` | Profilo, FEN iniziale, PGN, origine, esito, completezza storico |
| `game_nodes` | Partita, padre, UCI/SAN, FEN dopo mossa, variante PGN, revisione |
| `analysis_runs` | Position key, engine digest, opzioni, budget, score, PV, stato |
| `evidence` | Run, tipo/proposizione, payload, prova, rilevatore e versione |
| `move_assessments` | Nodo, confronti analisi, etichetta, stabilità, versione policy |
| `coach_messages` | Profilo/nodo, domanda, piano validato, prove, digest e versioni |
| `learning_events` | Tema, opportunità osservata, errore/soluzione, qualità evidenza |
| `skill_estimates` | Tema/profilo, campioni, stima, incertezza, ultimo aggiornamento |
| `lessons`, `exercises`, `attempts` | Versione, obiettivi, posizioni, soluzioni verificate e tentativi |
| `schema_migrations`, `job_checkpoints` | Versione dati e ripresa revisione |

Chiavi esterne abilitate, WAL, transazioni brevi e writer serializzato; indici su
position key, profilo/data, partita/nodo e tema. Le snapshot ad alta frequenza non
producono una transazione per ogni riga UCI. La scrittura di mossa e aggiornamento
partita è atomica; un errore disco mantiene lo stato corrente e segnala che non
è ancora salvato. Backup tramite API SQLite, migrazioni precedute da copia
coerente, export/import e cancellazione dei dati del profilo con controlli reali.

Gli errori ricorrenti si calcolano su opportunità osservabili, non solo su conteggi
grezzi: tre errori su tre opportunità e tre su cento sono diversi. Una medesima
posizione importata più volte non moltiplica automaticamente le prove. La memoria
usa classificazioni stabili; il profilo espone campioni e incertezza. Gemma
interpreta questi aggregati, non inventa diagnosi, Elo o progressi. Esercizi e
soluzioni hanno varianti legali, difese alternative considerate e un obiettivo
verificato; un'ulteriore soluzione valida non viene rifiutata perché diversa dalla
prima PV.

## 9. Interfaccia e accessibilità

Palette vincolante: caselle chiare **`#EBECD0`**, verdi **`#779556`**. Set classico
SVG pieno e uniforme, dodici asset locali: bianchi avorio con contorni scuri,
neri antracite. Cburnett è il candidato iniziale, con licenza della copia esatta
e attribuzione verificate prima di distribuirlo [S9]. Niente Unicode come pezzi
definitivi o asset presi da Chess.com.

Desktop: scacchiera con barra verticale a fianco; mosse e coach nel pannello
laterale. Mobile: tavola e barra sempre visibili, pannelli sotto con tab. La
dimensione deriva dallo spazio disponibile senza deformare le caselle.

Chessground gestisce ultima mossa, destinazioni legali, frecce e animazioni.
Le annotazioni del coach sono associate alla revisione e alle prove; spariscono
quando la posizione cambia. Minacce verificate e rischi euristici hanno simboli
e didascalie diversi. Frecce limitate e attivabili per evitare sovrapposizioni.
Disponibili click oltre al drag, input mosse da tastiera, lista testuale con
stato del turno/scacco, focus visibile, nomi accessibili e rispetto di
`prefers-reduced-motion`. Non si usa soltanto il colore per comunicare l'errore.

Indicatori distinti: motore in caricamento, ricerca preliminare, ricerca stabile,
coach in generazione, coach non disponibile, errore e salvataggio pendente.
Una funzione non implementata non mostra dati simulati o pulsanti che fingono
di funzionare.

## 10. Privacy, sicurezza locale e guasti

Backend in ascolto soltanto su loopback, origine e Host in allowlist, handshake
WebSocket verificato e token di sessione locale non inserito nei log. Stessa
origine per UI/API; richieste mutanti richiedono token e JSON previsto. Nessuna
CORS wildcard, esposizione Ollama alla LAN o endpoint proxy verso URL arbitrari.
CSP con connessioni locali previste e nessuna telemetria di default.

PGN, FEN, commenti e risposte non diventano HTML eseguibile. Limiti su dimensioni
input, coda, tempo di ricerca, stream e contesto LLM. I log prestazionali non
includono conversazioni o partite personali per default. Tutti gli asset sono
locali; la prova offline comprende rete esterna disabilitata dopo l'installazione.

| Guasto | Comportamento previsto |
| --- | --- |
| Ollama assente/lento | Analisi e commenti deterministici disponibili; coach segnala stato reale |
| API Python assente | Tavola e analisi WASM continuano; persistenza, verifica avanzata e memoria indicate indisponibili; nessun autosalvataggio promesso |
| Worker in errore | Nessuno score inventato; riavvio controllato e partita preservata |
| WASM multithread non supportato | Build single thread dichiarata |
| WASM non eseguibile | Funzioni motore indisponibili; nessun fallback AI che inventi mosse |
| Disco pieno / database occupato | Stato non salvato esplicito, retry limitato ed export quando possibile |
| Risultato o stream obsoleto | Scarto in base all'identità; nessun aggiornamento della posizione attiva |

Non vengono lette scacchiere da altri siti, catturati schermi di partite online
o create estensioni di assistenza live. I confini del prodotto sono studio
locale, gioco contro Stockfish ed esame di partite concluse.

## 11. Licenze e riproducibilità

Chessground e python-chess dichiarano GPL-3.0-or-later; Stockfish è GPLv3
[S4, S6, S8]. Il codice del progetto adotta GPL-3.0-or-later, come proposto nelle
fondamenta approvate. Le copie esatte vengono verificate in M0 prima della
distribuzione. Le licenze degli asset e dei pesi restano
distinte, senza attribuire loro automaticamente la licenza del codice.

Conservare lockfile, release/commit upstream, hash di JS/WASM/NNUE, termini,
attribuzioni e sorgente corrispondente alla build Stockfish distribuita, con
istruzioni e patch per ricostruirla. Non usare il generico link alla versione
upstream più recente come sostituto della provenienza del binario esatto.
I pesi non vanno inclusi nel pacchetto del progetto per default; si usa
l'installazione Ollama locale e se ne registra il digest [S1].

## Implementazione M1

`apps/web/src/domain` contiene lo stato autorevole Chess.js e il parser
strutturale PGN. `features/board` integra Chessground senza duplicare le regole;
`features/game` contiene dialoghi e Worker di import/export. `app` compone
lo studio e le sezioni future esplicitamente indisponibili. Il server statico
locale Python è in `apps/backend/src/chess_coach`; M1 non implementa API di
analisi, memoria SQLite o inferenza. Il laboratorio M0 ha un entrypoint separato.

Il modello conserva un albero di mosse con endpoint corrente e cursore di
visualizzazione distinti. Una navigazione breve usa move/undo, mentre un salto
lungo ricostruisce da un checkpoint FEN con al massimo 32 mosse di replay.
Le ripetizioni vengono contabilizzate separatamente lungo l'ascendenza, così
non dipendono dallo storico interno ridotto del checkpoint Chess.js. Il contesto
per l'identità conserva comunque radice e sequenza UCI completa. Il pannello
renderizza una finestra di al massimo 80 semimosse.

Le importazioni pesanti sono isolate nel Worker. Solo un risultato completo
e valido sostituisce la sessione; la chiusura del dialogo termina il Worker.
Stockfish e Gemma non sono avviati dall'interfaccia M1. La futura configurazione
Stockfish è 2 thread, Hash 64 MiB. I dati identificativi dell'ambiente non fanno
parte dei report pubblici; le direttive P0 di AGENTS prevalgono su precedenti
indicazioni di inventario diagnostico.

## Realizzazione M2

Il percorso attivo è GameSession → AnalysisService → SearchScheduler →
EngineClient → coordinatore Worker → Worker Stockfish. Le risposte verificate
rientrano con riferimenti di origine e del consumatore separati. La UI applica
soltanto risultati della sessione/nodo/revisione correnti; forme automatiche e
manuali restano separate. Python valida il contratto preparato per M3, senza
nuove API o inferenza. Dettagli, lifecycle, profili e limiti in `09-m2-engine.md`.
La cache M2 resta in memoria; SQLite non è anticipato per persistenza avanzata.

## Stato M3

Il backend M3 attivo unisce `api.py`, `understanding.py`, `coach.py` e `storage.py`.
Il pannello React consuma NDJSON verificato dopo replay Python. Vedere
[architettura operativa M3](11-m3-coach.md).

## Game Review M4

Il client cattura la linea viva senza intestazioni PGN. Il servizio Review
consuma lo scheduler M2, pubblica risultati progressivi e riusa il coach M3
sulla semimossa selezionata. SQLite integra checkpoint locali opt-in.
Vedere [architettura operativa M4](12-m4-review.md).

## Didattica M5

React usa catalogo statico, validatore di mosse Chess.js e macchina a stati.
Python controlla obiettivi ed eventi e condivide lo storage SQLite privato.
Il coach è facoltativo e resta limitato ai pacchetti verificati.
[Architettura M5](13-m5-learning.md).
