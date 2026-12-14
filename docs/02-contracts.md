# Contratti tra componenti — proposta v1

Questo documento specifica i contratti approvati da implementare. Gli esempi sono
descrittivi: non sono endpoint attivi, file TypeScript compilati o schemi già
generati. La roadmap include i test che renderanno vincolante questa proposta.

## 1. Regole comuni e versionamento

- API sotto `/api/v1`; schemi con `schema_version: 1`.
- Modelli Pydantic come sorgente dei contratti di trasporto; export JSON Schema
  versionato in `contracts/`, tipi TypeScript generati e validazione runtime dei
  confini nel client. Nessuna copia manuale mantenuta indipendentemente.
- Campi sconosciuti respinti per richieste e piani LLM. Stringhe, array, numeri,
  profondità e dimensioni hanno limiti dichiarati nello schema implementato.
- ID opachi locali, timestamp UTC ISO 8601, durate in millisecondi, conteggi
  interi non negativi. Durate Ollama native convertite da nanosecondi nell'adapter.
- `null` significa assenza esplicita, non zero o falsa valutazione di parità.
- Errori con codice stabile, messaggio comprensibile, `request_id`, recuperabilità
  e dettagli tecnici non sensibili. Nessun traceback o percorso privato nella UI.
- Modifiche incompatibili richiedono una nuova versione del contratto. Fixture
  vecchie restano leggibili o hanno una migrazione dichiarata.

## 2. Identità e contesto della posizione

```typescript
type PositionContext = {
  variant: 'standard';
  root_fen: string;          // Tutti e sei i campi FEN, normalizzati.
  moves_uci: string[];       // Sequenza completa dalla radice disponibile.
  fen: string;               // Deve coincidere con il risultato del replay.
  history_complete: boolean; // Storia sufficiente dal principio della partita.
};

type ContextRef = {
  session_id: string;
  game_id: string | null;
  node_id: string | null;
  revision: number;          // Cresce anche per undo, import e cambio ramo.
  position_key: string;
};
```

`position_key` è SHA-256 dei byte UTF-8 della serializzazione JSON compatta
dell'array `[variant, root_fen, moves_uci, history_complete, fen]`, senza spazi
aggiunti, usando booleani JSON e stringhe FEN/UCI ASCII normalizzate. La
normalizzazione dell'en passant segue una policy esplicita comune a JS/Python
(campo FEN dell'ultima doppia spinta, anche se non catturabile); non dipende dal
default differente delle librerie. I test confrontano byte e hash fra runtime.

Il replay controlla ogni mossa, i diritti di arrocco, en passant e contatori.
Una divergenza produce `POSITION_MISMATCH`. `root_fen` importata senza storico
precedente richiede `history_complete=false`, anche con contatori apparentemente
plausibili. Un cambio di solo orientamento UI non cambia la revisione scacchistica.

## 3. EnginePort e protocollo Worker

```typescript
type SearchBudget = {
  max_time_ms: number;
  max_nodes: number | null;
  max_depth: number | null;
}; // Arresto al primo limite raggiunto; tutti soggetti a massimi di sistema.

type EngineRequest = {
  schema_version: 1;
  request_id: string;
  context: ContextRef;
  position: PositionContext;
  purpose: 'play' | 'analysis' | 'assessment' | 'review' | 'prefetch';
  profile_id: string;        // Configurazione immutabile/versionata del motore.
  budget: SearchBudget;
  multipv: number;
  searchmoves_uci: string[] | null; // null = tutte le mosse legali.
};

type EngineCommand =
  | { type: 'init'; config_id: string }
  | { type: 'search'; request: EngineRequest }
  | { type: 'cancel'; request_id: string }
  | { type: 'dispose' };

interface EnginePort {
  initialize(configId: string): Promise<void>;
  submit(request: EngineRequest): void;
  cancel(requestId: string): void;
  subscribe(listener: (event: EngineEvent) => void): () => void;
  dispose(): void;
}
```

`EngineEvent` è l'unione discriminata degli eventi seguenti:

| Evento | Payload specifico |
| --- | --- |
| `engine.ready` | Engine ID/versione, digest build e NNUE, opzioni effettive, capacità |
| `engine.started` | Request ID, contesto, epoca Worker, configurazione effettiva |
| `engine.snapshot` | Snapshot immutabile descritta sotto |
| `engine.completed` | Ultima snapshot disponibile, bestmove UCI o null terminale, motivo di arresto |
| `engine.cancelled` | Request ID, epoca, cancellazione osservata dal bridge |
| `engine.error` | Request ID se noto, epoca, codice e recuperabilità |

Tutti gli eventi di ricerca riportano identità completa e sequenza monotona per
job. `submit` non avvia ricerche concorrenti nella stessa istanza: lo scheduler
serializza. `cancel` è idempotente. Il client può smettere subito di ascoltare,
ma il bridge deve comunque drenare UCI prima di riutilizzare l'istanza.

L'adapter legge `uci`/`uciok`, configura solo opzioni annunciate dalla build e
attende `readyok`. Usa `position fen <root_fen> moves <moves_uci>` per preservare
il contesto. Un job con forza limitata e uno a forza piena hanno profili e cache
distinte. Ponder UCI non è richiesto: il prefetch è lavoro esplicito cancellabile.

## 4. Snapshot del motore e punteggi

```typescript
type Score =
  | { kind: 'cp'; value: number; pov: 'white';
      bound: 'exact' | 'lower' | 'upper' }
  | { kind: 'mate'; winner: 'white' | 'black'; distance_moves: number;
      bound: 'exact' | 'lower' | 'upper' }
  | { kind: 'terminal'; outcome: 'white_win' | 'black_win' | 'draw';
      reason: string };

type PrincipalVariation = {
  rank: number;
  root_move_uci: string;
  moves_uci: string[];
  score: Score;
  depth: number;
  seldepth: number | null;
  replay_validated: boolean;
};

type AnalysisSnapshot = {
  snapshot_id: string;
  request_id: string;
  context: ContextRef;
  worker_epoch: number;
  engine_digest: string;
  nnue_digest: string;
  config_id: string;
  searchmoves_uci: string[] | null;
  elapsed_ms: number;
  nodes: number;
  nps: number | null;
  lines: PrincipalVariation[];
  multipv_requested: number;
  multipv_complete: boolean;
  stage: 'preliminary' | 'refined';
  stop_reason: 'running' | 'budget' | 'terminal' | 'cancelled';
};
```

I punteggi UCI sono riportati alla radice e normalizzati al Bianco. Quando si
inverte il punto di vista si scambiano anche lower/upper bound. Una profondità
maggiore non trasforma `exact` UCI in verità matematica: significa valore non
riportato come bound dalla ricerca, con i limiti del suo budget.

Prima di disegnare una linea, Chess.js ne verifica il replay dalla radice. Python
lo ripete prima di usarla come evidenza del coach. Una PV illegale viene
respinta e diagnosticata, non troncata silenziosamente per farla sembrare valida.
`bestmove (none)`/`0000` è ammesso solo se lo stato terminale è verificato.

Una snapshot MultiPV completa contiene tutti i rank previsti (limitati dal numero
di mosse legali) alla stessa profondità completata. Non si combinano rank vecchi
e nuovi come se fossero una singola iterazione. Snapshot parziali sono marcate
e non autorizzano classificazioni definitive. La UI può coalescere gli update
di ricerca, ma non perdere eventi terminali o di errore.

La provenienza del Worker locale viene registrata; la validazione Python di
schema e replay non ricalcola da sola il punteggio Stockfish. Il servizio non
accetta analisi arbitrarie da origini esterne. In un'eventuale distribuzione
multiutente servirebbe un motore autorevole server-side: non è il modello
operativo di questa applicazione locale.

## 5. Evidenze e proposizioni

```typescript
type Evidence = {
  evidence_id: string;
  context: ContextRef;
  kind: 'rule_fact' | 'engine_supported' | 'strategic_heuristic';
  proposition_type: string; // Enum chiuso nello schema della release.
  parameters: Record<string, unknown>; // Schema specifico per proposition_type.
  source_snapshot_ids: string[];
  detector_id: string;
  detector_version: string;
  verification: {
    status: 'verified' | 'supported' | 'heuristic';
    method: string;
    witness_line_uci: string[] | null;
    branch_scope: 'position' | 'line' | 'exhaustive';
    coverage_description: string;
  };
};
```

`Record<string, unknown>` è solo abbreviazione descrittiva: nel contratto reale
ogni proposizione ha uno schema chiuso, con `additionalProperties=false`.
Esempi di tipi iniziali: `material_count`, `absolute_pin`,
`legal_double_attack`, `line_material_change`, `engine_preferred_move`,
`isolated_pawn`, `king_safety_heuristic` e `candidate_plan`.

Invarianti del validatore:

- `verified` è riservato ai predicati deterministici effettivamente controllati;
  `engine_supported` usa `supported`, mai una falsa prova esaustiva.
- Il testimone parte dalla posizione dichiarata; ogni mossa è legale.
- "Nella linea si guadagna una torre" richiede confronto materiale con eventuali
  compensazioni e orizzonte dichiarato; non diventa "guadagni forzatamente".
- Una freccia verso una mossa usa una mossa già verificata. Una zona di rischio
  euristica ha un tipo di annotazione diverso.
- `exhaustive` richiede un certificato controllabile che copra le risposte
  pertinenti, altrimenti il valore è respinto.
- Nessuna confidence numerica viene chiamata probabilità senza calibrazione.

## 6. Coach e piano didattico

```typescript
type CoachRequest = {
  request_id: string;
  context: ContextRef;
  snapshot_ids: string[];
  profile_id: string;
  profile_revision: number;
  language: 'it';
  intent: 'explain_move' | 'compare' | 'question' | 'lesson' | 'exercise';
  question: string | null;
};

type ExplanationBlock = {
  block_id: string;
  template_id: string;        // Dal catalogo revisionato/versionato.
  evidence_ids: string[];     // Solo prove del contesto consentito.
  move_refs: string[];        // Riferimenti a mosse verificate, non UCI inventate.
  teaching_level: 'beginner' | 'intermediate' | 'advanced';
  emphasis: 'observation' | 'consequence' | 'alternative' | 'practice';
};
```

Gemma sceglie blocchi, ordine e adattamento entro il catalogo consentito. Il
backend controlla la compatibilità fra template, prove, livello e mosse e
risolve i parametri. Il piano non contiene un campo di prosa concreta arbitraria
da mostrare senza verifica. Un blocco può spiegare una regola, confrontare due
mosse o proporre una domanda guidata usando template didattici differenziati.
Le proposizioni nuove richiedono job di verifica e non arrivano direttamente
al renderer. Le risposte fuori dominio vengono limitate esplicitamente.

Il piano finale registra modello **`gemma4:12b`**, digest, versione prompt,
catalogo, verificatore e riferimenti delle prove. Il rendering è riproducibile
anche senza rieseguire l'LLM. Un riavvio del coach non ricalcola il motore se
le evidenze sono ancora valide. Una revisione più recente può sostituire i
blocchi precedenti con un evento esplicito.

## 7. API HTTP pianificata

| Metodo e percorso | Contratto essenziale |
| --- | --- |
| `GET /health` | Processo vivo, senza dettagli privati |
| `GET /api/v1/capabilities` | Regole, storage, versione contratti, Ollama raggiungibile, tag esatto presente; distinguere `unknown`, `ready`, `unavailable` |
| `POST /api/v1/games` | Crea partita da posizione iniziale o FEN validata |
| `GET /api/v1/games/{id}` | Stato salvato e revisioni |
| `POST /api/v1/games/{id}/moves` | Mossa UCI, nodo padre, revisione attesa e operation ID idempotente; conflitto 409 |
| `POST /api/v1/imports/pgn` | Import limitato e validato; errori con partita/ply, nessun successo parziale implicito |
| `GET /api/v1/games/{id}/pgn` | Esporta mosse e metadati preservati; commenti sanitizzati |
| `POST /api/v1/analyses` | Invia contesto e snapshot dal Worker, valida/restituisce job di comprensione; non avvia un motore Python nascosto |
| `GET /api/v1/analyses/{id}` | Stato, prove e risultato, anche dopo riconnessione |
| `POST /api/v1/coach/jobs` | Crea job con CoachRequest ed evidenze salvate |
| `GET /api/v1/coach/jobs/{id}` | Stato e blocchi già verificati |
| `DELETE /api/v1/jobs/{id}` | Cancellazione idempotente, 202 se accettata |
| `POST /api/v1/reviews` | Piano di revisione PGN a checkpoint; ricerche inviate al Worker collegato |
| `GET /api/v1/profiles/{id}/progress` | Aggregati con numerosità e incertezza |
| `POST /api/v1/training/sessions` | Lezione/esercizio validato per profilo |
| `POST /api/v1/training/attempts` | Tentativo, posizione, soluzione e feedback verificati |
| `GET /api/v1/exports/profile/{id}` | Export esplicito dei dati del profilo |
| `DELETE /api/v1/profiles/{id}` | Cancellazione esplicita del profilo e relazioni, con conferma nel prodotto |

Le route vengono introdotte solo con l'incremento relativo: non si creano stub
che restituiscono risultati finti. Creazione job e mosse usano chiavi idempotenti
persistite e hash del payload; riuso di una chiave con contenuto diverso è 409.
Gli endpoint di profilo non espongono file o percorsi arbitrari del computer.

## 8. Comunicazione in streaming

Una connessione WebSocket su `/api/v1/events` per sessione, autenticata e
vincolata all'origine. HTTP crea i job; il client sottoscrive i job autorizzati
sul canale. Il canale trasporta anche le richieste motore di una revisione batch
al browser che ha dichiarato disponibilità della EnginePort. Nessun motore
continua un batch WASM quando il browser non è collegato.

Envelope comune:

```json
{
  "schema_version": 1,
  "event_id": "opaque-event-id",
  "job_id": "opaque-job-id",
  "request_id": "opaque-request-id",
  "seq": 1,
  "context": {
    "session_id": "local-session",
    "game_id": null,
    "node_id": null,
    "revision": 1,
    "position_key": "sha256-value"
  },
  "type": "job.started",
  "payload": {}
}
```

Gli ID dell'esempio sono segnaposto documentali, non fixture da accettare come
hash valido. Lo schema reale valida tutti i formati.

| Tipo | Significato |
| --- | --- |
| `job.started` | Job effettivamente iniziato |
| `analysis.evidence` | Set di prove verificato, con versione |
| `analysis.assessment` | Classificazione con fonti, provvisorietà e policy |
| `coach.block` | Blocco già validato e testo prodotto dal renderer |
| `coach.replaced` | Nuova versione della spiegazione, riferimenti sostituiti |
| `engine.task` | Ricerca batch da eseguire nella EnginePort del browser |
| `job.completed` | Risultato finale e versione persistita |
| `job.cancelled` | Job cancellato; ulteriori chunk non vengono pubblicati |
| `job.failed` | Codice di errore e recuperabilità |

`seq` cresce per job. Eventi duplicati si ignorano per ID/seq. Su disconnessione
il client legge lo stato HTTP e riprende dalla snapshot persistita: non si
promette un replay illimitato dei token. Il controllo dei risultati obsoleti
avviene anche dopo la riconnessione. Code limitate; coalescing degli stati
preliminari, conservazione degli esiti e backpressure sui blocchi verificati.

## 9. Errori di dominio e accettazione

| Codice | Stato e azione |
| --- | --- |
| `INVALID_FEN`, `INVALID_PGN`, `ILLEGAL_MOVE` | 422, correggere input; partita precedente preservata |
| `POSITION_MISMATCH`, `REVISION_CONFLICT` | 409, riallineare stato senza applicare due volte la mossa |
| `ENGINE_TIMEOUT`, `ENGINE_CRASH` | Errore evento Worker, riavvio controllato |
| `INVALID_ENGINE_LINE` | Snapshot esclusa dal coach, diagnostica e possibile nuova ricerca |
| `OLLAMA_UNREACHABLE`, `MODEL_NOT_FOUND` | Coach 503/failed, commento deterministico disponibile |
| `MODEL_OUTPUT_INVALID`, `UNSUPPORTED_CLAIM` | Nessun blocco non verificato, risposta limitata o fallback |
| `QUEUE_FULL` | 429, nessun accumulo illimitato; retry-after se applicabile |
| `STORAGE_UNAVAILABLE` | 503, UI segnala dati non ancora salvati |
| `UNAUTHORIZED_ORIGIN` | 403, nessun dettaglio di dati locali |

I test dei contratti devono coprire round-trip JS/Python, campi extra, payload
troppo grandi, hash incoerenti, replay illegale, rank incompleti, inversione
dei bound e mancata disponibilità del tag esatto. Le proprietà di prestazione
e le soglie operative sono definite nella [roadmap](03-roadmap.md).

## Contratto di stato M1

`GameSession` è l'unico proprietario delle mosse validate. Lo snapshot
immutabile contiene `revision`, `treeRevision`, `rootFen`, `historyComplete`,
`view` e `live`. Ogni navigazione rilevante incrementa la revisione; una modifica
all'albero incrementa anche `treeRevision`. La sessione espone la sottoscrizione
per `useSyncExternalStore`. I nodi hanno ID locali alla sessione e non
sostituiscono `position_key`.

L'identità asincrona cattura revisione e contesto prima del calcolo SHA-256;
non associa un hash vecchio a una revisione nuova. Il payload segue il contratto
M0: variante standard, FEN radice, percorso UCI completo, storico completo o
incompleto, FEN completo corrente. Il FEN da solo non identifica le ripetizioni.

`Study` versione 1 è un DTO interno fra Worker e UI: nodi, radice, cursore,
endpoint, intestazioni, risultati dichiarati e reclami. Non è un formato JSON
importabile dall'utente. Il Worker riceve `{kind:'pgn'|'fen',text}` oppure
`{kind:'export',study,mode:'study'|'current'}` e risponde con un risultato
discriminato da `ok`. Nessun risultato parziale viene applicato.

Il PGN distingue dichiarazioni di risultato da esiti forzati dalla posizione.
Le limitazioni e la conservazione semantica dei dati sono descritte nella guida
M1. Nessun campo di spiegazione, valutazione o suggerimento viene simulato.

## Consolidamento dei confini M1.1

`GameSession.identity()` include ora `session_id`, `game_id: null` e `node_id`
oltre a revisione, chiave e contesto. Una sessione nuova ha un ID opaco distinto,
anche se la posizione è identica; hash e revisione sono catturati prima dell'await.
Non esiste ancora persistenza o integrazione motore M2.

Nodi e collezioni annidate, stato terminale e notazione in cache sono immutabili
anche a runtime. Il DTO del Worker non permette di modificare indirettamente lo
stato autorevole della sessione. Le callback della scacchiera sono stabili e il
componente è memorizzato; digitare nel campo SAN non aggiorna il DOM della tavola.
Listener diagnostici e istanze Chessground seguono il montaggio/smontaggio React.

## Contratti implementati in M2

I tipi eseguibili sono in `apps/web/src/engine/types.ts`. SearchRequest schema 1
contiene request_id univoco, ContextRef, PositionContext completo, Profile con
digest motore/NNUE, Budget, MultiPV, eventuali searchmoves e Purpose. Snapshot
conserva origine, epoca, PV con SAN e replay validato, centipawn dal Bianco oppure
matto/terminale separati, bound e qualità. Delivery aggiunge l'identità del
consumatore e la fonte engine/cache/prediction/shared senza sovrascrivere l'origine.
La cancellazione è completata solo dopo drain e barriera UCI; vecchi messaggi non
possono essere rietichettati come nuova richiesta. Un ID attivo duplicato è errore.

`contracts/evidence-v1.schema.json` deriva dal modello Python rigoroso e viene
controllato nei test. `engine/evidence.ts` costruisce il pacchetto per M3; Python
verifica SHA256 del contesto, replay, SAN, legalità, completezza MultiPV dichiarata
e modello unico `gemma4:12b`. I campi extra sono vietati. Evidenza e confronto
restano distinti da una prova esaustiva delle valutazioni computazionali.
Nessuna inferenza linguistica è implementata in questa milestone.

## Stato M3

Il percorso M3 implementato usa `POST /api/v1/coach/jobs` con pacchetto M2,
prove collegate e stream NDJSON. Le route WSS descritte sopra rimangono di
progetto. Schema e semantica effettiva in [M3](11-m3-coach.md).

### Aggiornamento M3.1

Il blocco deterministico può contenere `limit` per spiegare l’assenza di una
conseguenza concreta. I blocchi AI vengono pubblicati dopo la validazione
dell'intero piano, comprese chiavi duplicate, coerenza concetto-evidenza,
conclusione dello stream e budget dichiarato. La richiesta Stockfish vincolata
è cancellabile indipendentemente dall'inferenza. La memoria SQLite v2
registra al massimo una osservazione per partita, posizione e categoria. Vedere
[protocollo e corpus](11-m3-coach.md#m31--consolidamento).

## Checkpoint M4

`/api/v1/reviews` espone creazione, elenco, lettura, checkpoint incrementale e
cancellazione. La scrittura richiede revisione attesa, serie contigua e
pacchetti M2 legati alla radice della semimossa. Un checkpoint identico può
essere ritentato senza duplicare la scrittura. Il server ricontrolla le
classificazioni numeriche prima del salvataggio. Vedere [M4](12-m4-review.md).

## Tentativi M5

`/api/v1/learning` versiona gli eventi e verifica consenso, azioni e
revisione attesa. Gli esercizi dalle partite richiedono un colore esplicito
e un obiettivo verificato. [Contratti e persistenza M5](13-m5-learning.md).
