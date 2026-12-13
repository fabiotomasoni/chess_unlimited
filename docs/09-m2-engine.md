# M2 — Motore, scheduler e prediction

M2 è autorizzata. M1/M1.1 restano PARTIAL per la matrice E2E incompleta.
Questa implementazione non chiama Ollama e non avvia M3. Il solo modello
linguistico previsto rimane `gemma4:12b`. Nessuna dipendenza aggiunta.

## Esecuzione e configurazione

Preparare le dipendenze fissate con `python3 scripts/m0/bootstrap.py`.
Eseguire `npm run assets`, `npm run build`, poi avviare il server locale:

```sh
python3 -m uvicorn chess_coach.app:app --app-dir apps/backend/src --host 127.0.0.1 --port 8767 --no-access-log
```

Aprire `http://127.0.0.1:8767`. Sono disponibili analisi libera, allenamento
assistito e partita contro il computer. L'assistenza è inizialmente nascosta
in partita e può essere attivata. Disattivando l'analisi automatica, il
computer continua a giocare i suoi turni. L'esplorazione delle PV usa una
copia dello studio. Il pulsante di ritorno ripristina la sessione di partenza
anche dopo aver aperto più varianti in sequenza.
Durante la navigazione storica il computer è in pausa; tornare alla posizione
corrente riprende il gioco. Nuova partita, cambio modalità, colore e livello
invalidano i consumatori precedenti. Il PGN rimane il mezzo di conservazione.

La distribuzione Stockfish 19.0.1 di M0 usa reti NNUE incorporate nel WASM,
verificate dal manifest con SHA256. Nessuna CDN nell'uso ordinario. La build
non include i pacchetti o modelli nel controllo versione. Asset e licenze sono
preparati dai runner. I file del motore sono serviti dalla stessa origine.

Il server Python e Vite inviano COOP `same-origin`, COEP `require-corp`, CORP
`same-origin`. La CSP consente soltanto l'esecuzione WASM necessaria tramite
`wasm-unsafe-eval`, senza abilitare l'eval JavaScript generale. Il coordinatore
verifica isolamento e SharedArrayBuffer: preferisce due thread/Hash 64 MiB,
ricade su un thread se necessario. Dopo un errore il riavvio è esplicito.
Il profilo conservativo configurabile usa un thread/Hash 32 MiB e la stessa rete
completa. Il digest della build distingue profili e cache. Non viene letta o
pubblicata una configurazione hardware personale per scegliere il profilo.

| Livello | Skill Level UCI | Limite tempo | Limite profondità |
| --- | ---: | ---: | ---: |
| Iniziale | 2 | 350 ms | 6 |
| Intermedio | 10 | 700 ms | 12 |
| Avanzato | 20 | 1200 ms | nessuno |

Le opzioni sono controllate rispetto agli intervalli annunciati dal motore.
I livelli definiscono configurazioni riproducibili, non Elo calibrati né mosse
identiche garantite fra ricerche parallele. Il motore a Skill ridotta può scegliere
una mossa diversa dalla prima PV: entrambe sono verificate per legalità.

## Responsabilità e ciclo UCI

`AnalysisService` coordina le modalità; `SearchScheduler` arbitra le ricerche;
`EngineClient` gestisce un coordinatore module Worker. Questo crea un solo
Worker Stockfish classico, con i thread interni richiesti. Il parsing e il replay
delle PV avvengono nel coordinatore, fuori dal thread della scacchiera.
Chess.js conserva l'unico stato autorevole della partita; Chessground riceve
posizione e destinazioni legali. Stockfish non modifica la partita.

L'handshake `uci`/`uciok` verifica identità e opzioni, applica Threads/Hash e
attende `readyok`. Le ricerche seriali configurano MultiPV/Skill, inviano
`position fen <root> moves <intera linea>` e `go` con budget. Una nuova sessione
riceve `ucinewgame`; nella stessa sessione si riutilizza la transposition table.
Il confronto tra FEN rigiocata e identità SHA256 precede ogni ricerca.

UCI non contiene request ID: il servizio non assegna i messaggi all'ultima
richiesta per supposizione. Un solo job è in volo; `stop` scarta i progressi,
attende il suo `bestmove`, esegue la barriera `isready`/`readyok`, poi consente
la ricerca successiva. Il watchdog di stop è 1500 ms; un timeout termina il
Worker. Epoca del Worker, ID richiesta e identità del consumatore proteggono
riavvii, cancellazioni, cambi sessione/nodo/revisione. L'ordinamento dei messaggi
previsto dal protocollo UCI è un requisito dell'adapter: un trasporto che viola
il protocollo non può essere reso identificabile dal solo testo `info`.

Ogni PV è rigiocata con Chess.js e convertita in SAN. Bestmove e ponder sono
controllati separatamente. Le iterazioni MultiPV raggruppano soltanto ranghi
della stessa profondità con mosse radice distinte. Se lo stop interrompe una
nuova iterazione e il bestmove proviene da essa, il risultato resta parziale;
non viene promosso a completo. Si conservano le ultime quattro profondità UCI.
`stable_best_depths` conta profondità consecutive con la stessa prima candidata:
non è una probabilità, una confidenza statistica o una prova tattica esaustiva.

## Progressione, priorità e backpressure

| Livello | Budget iniziale | Uso |
| --- | ---: | --- |
| A | 200 ms | prima valutazione e PV progressiva |
| B | 1200 ms | approfondimento posizione selezionata |
| C | 2800 ms | ulteriore ricerca dopo 750 ms di inattività |
| Confronto mossa | 700 ms per ricerca | migliore e giocata dalla stessa radice |
| Prediction | 250 ms per candidata | due candidate massime, un solo ply speculativo |

Questi sono limiti di ricerca, non attese prima di rendere disponibile la
scacchiera. Le misure reali sono nel report M2. La UI pubblica progressi con
coalescing di 32 ms; gli aggiornamenti della tavola non dipendono dal completamento
del motore. Le forme automatiche si aggiornano separatamente dal FEN.

Priorità: mossa computer, posizione corrente, confronto mossa, posizione storica,
affinare, prediction. Coda massima 24 job. Richieste equivalenti per chiave e
budget condividono il calcolo ma mantengono ID e revisioni dei consumatori.
ID duplicati attivi sono respinti. La cancellazione dell'ultimo consumatore
rimuove subito il job dalla deduplica: una nuova richiesta non si aggancia a
un lavoro già abortito. La rimozione verifica anche l'identità del job, evitando
che la fine del vecchio lavoro elimini quello sostitutivo.

Una priorità maggiore interrompe e drena quella inferiore. Le riprese sono
limitate a due preemption ordinarie; la mossa del computer ha sempre precedenza.
L'aging ogni 600 ms porta i job in attesa fino alla priorità 1, mai davanti al
computer. L'overflow rifiuta o espelle il job pendente meno urgente. Tutte le
ricerche hanno limiti temporali e un errore non riavvia cicli illimitati.

## Cache e prediction

Cache LRU in memoria: 128 risultati e 16 MiB massimi stimati dalla serializzazione.
La chiave include SHA256 dell'intero contesto (radice, tutta la linea UCI, FEN
completa e provenienza dello storico), digest motore/NNUE, thread, Hash, forza,
MultiPV, searchmoves e limiti di profondità/nodi. Il riuso non estende equivalenze per trasposizione e
non confonde identità di sessione con identità scacchistica. Il budget richiesto
deve essere compatibile con quello calcolato; un risultato parziale, annullato
o non validato non entra nella cache completa. Una profondità osservata resta
metadato di qualità, senza promettere la stessa profondità per un budget.

La prediction prende le prime due candidate della ricerca B, conserva la
cronologia completa e analizza le rispettive posizioni figlie. Per ciascuna
mostra la migliore risposta e alternative effettivamente calcolate. Nessuna
espansione ricorsiva, probabilità umana o modello comportamentale. I job obsoleti
sono cancellati e hanno priorità minima. La posizione effettivamente giocata può
riusare il precalcolo compatibile nel livello A; il livello B continua il lavoro.
La provenienza conserva richiesta/contesto originari e distingue il consumatore.
Il benchmark controllato misura separatamente hit, miss e riuso speculativo;
non rappresenta la distribuzione statistica di partite umane.

## Punteggi, barra e classificazione

Tutti i centipawn sono normalizzati al Bianco; per la radice con turno Nero
si inverte anche il verso lower/upper bound. Il matto conserva vincitore,
distanza e bound, senza conversione generale in centipawn. La barra usa
`50 + 45*tanh(cp/450)` per la quota bianca; matto e vittoria terminale usano
0/100, patta 50. La quota si inverte geometricamente con l'orientamento; il
segno del punteggio resta dal Bianco. Assenza di analisi distinta da equilibrio.
Questa proporzione non è una probabilità di vittoria.

Il confronto preliminare usa due ricerche dalla posizione prima della mossa:
libera e vincolata alla giocata. Si confrontano soltanto profondità completate
comuni, stesso budget/profilo/contesto e score senza bound. Fino a profondità 7
il giudizio è provvisorio; da 8 è una stima consolidata M2, sempre limitata
alla ricerca. La valutazione dopo la mossa è riportata separatamente e non
sottratta a una ricerca incompatibile.

| Perdita dal punto di vista del giocatore | Etichetta |
| --- | --- |
| Mossa uguale alla prima candidata | Migliore mossa |
| fino a 10 cp | Ottima mossa |
| 11–40 cp | Buona mossa |
| 41–90 cp | Imprecisione |
| 91–200 cp | Errore |
| oltre 200 cp | Grave errore |

Matto mantenuto/perso e matto subito sono trattati separatamente. L'assenza di
matto a orizzonte limitato non prova che sia evitabile: un matto rilevato soltanto
nella ricerca vincolata resta un giudizio provvisorio. Queste soglie sono una
convenzione M2 verificabile, non la classificazione proprietaria di altri siti.
Nessun riconoscimento avanzato di mosse brillanti, sacrifici o motivazioni M3.

## Contratto per M3

`engine/evidence.ts`, `chess_coach/evidence.py` e
`contracts/evidence-v1.schema.json` definiscono un pacchetto rigoroso con
posizione/storico, riferimenti del consumatore e origine, mossa precedente,
PV SAN/UCI, score/bound, profilo, qualità, confronto e ID delle evidenze.
Il test incrociato genera il pacchetto TypeScript e lo rigioca indipendentemente
con Python/chess; i campi extra e le varianti alterate vengono respinti.
La validazione di legalità non attesta che una valutazione numerica sia una
verità matematica. Non viene aggiunta un'API di inferenza o persistenza avanzata.
Restano aperti budget del contesto Gemma, troncamento, rilascio risorse dopo
cancellazione e contesa: M3 richiede approvazione separata.
