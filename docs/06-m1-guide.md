# M1 — Studio locale

M1 introduce una partita di studio gestita dai due lati. La scacchiera usa
Chessground, mentre ogni mossa e SAN provengono da Chess.js. Non sono attivi
avversario computer, valutazioni, suggerimenti o chiamate a Gemma.

## Avvio riproducibile

Usare le versioni fissate in `.node-version`, `package-lock.json` e
`requirements.lock`. Il bootstrap M0 riutilizza le installazioni compatibili.
Dalla radice del progetto:

```sh
python3 scripts/m0/bootstrap.py
npm run build
python3 -m uvicorn chess_coach.app:app --app-dir apps/backend/src --host 127.0.0.1 --port 8767 --no-access-log
```

Attivare prima l'ambiente `.venv` e, se necessario, aggiungere
`.toolchain/node/bin` al PATH della sola sessione. Su Windows l'attivazione si
trova in `.venv/Scripts`. Aprire `http://127.0.0.1:8767`.
Per lo sviluppo è disponibile `npm run dev`. Il laboratorio M0 è separato in
`/m0.html`; non è l'interfaccia del giocatore.

## Interazioni e stato

Trascinare un pezzo oppure selezionare origine e destinazione. Da tastiera,
Tab entra nella griglia, le frecce scelgono una casella ed Enter/Spazio la
selezionano. Sono disponibili anche SAN/UCI nel campo mossa e i pulsanti di
navigazione. Nel pannello mosse, Tab/Enter selezionano una mossa e
Sinistra/Destra/Home/End navigano. La promozione richiede una scelta esplicita.

La posizione visualizzata e il punto corrente della partita sono distinti.
Navigare non modifica il punto corrente. Annullare arretra il punto corrente
senza cancellare i rami; giocare dal passato crea una continuazione. Le
continuazioni restano selezionabili. Nuova partita, riavvio e importazione
mantengono una sola sessione precedente ripristinabile. I dati sono in memoria:
esportare il PGN prima di chiudere. La persistenza SQLite appartiene alle fasi
successive.

Le annotazioni manuali sono frecce o cerchi con il tasto destro, oppure tramite
il modulo accessibile anche senza drag. Appartengono alla posizione e vengono
salvate in PGN come `%cal` e `%csl`. Gli SVG classici sono locali, senza CDN.
La palette è esattamente `#EBECD0` / `#779556`.

## Regole e limiti dichiarati

Chess.js valida movimenti, catture, arrocco, en passant, promozione, scacco,
matto e stallo. Il livello di dominio distingue terza ripetizione / 50 mosse
reclamabili da quinta ripetizione / 75 mosse automatiche. Sono disponibili i
reclami sulla posizione corrente o su una mossa intenzionale legale, prima di
eseguirla. Il matto dopo la mossa prevale sulla soglia automatica delle 75 mosse.
Riferimento: [FIDE, articoli 5 e 9](https://handbook.fide.com/chapter/E012023).
Questo studio non implementa orologi, arbitri o la regola fisica del pezzo toccato.

Le ripetizioni usano turno, pezzi, arrocco e possibilità legale di catturare en
passant; i contatori non fanno parte di questa chiave. Il FEN completo conserva
separatamente i sei campi, incluso il bersaglio standard en passant. Una FEN
importata non inventa ripetizioni antecedenti. La validazione rifiuta re
adiacenti, il re della parte che ha appena mosso attaccato, diritti di arrocco
incoerenti e dati en passant incoerenti. Non dimostra la raggiungibilità storica
di ogni possibile FEN.

Il riconoscimento del materiale insufficiente usa quello conservativo di
Chess.js. Non è un risolutore generale di tutte le posizioni morte FIDE, per
esempio blocchi pedonali che rendano impossibile qualsiasi matto. Questa
limitazione resta esplicita e richiede un'estensione prima di dichiarare
copertura regolamentare universale.

## PGN e FEN

Importazione ed esportazione PGN avvengono in un Web Worker. La sostituzione è
atomica: input non valido o errore del Worker lasciano intatto lo studio.
Sono supportati una partita standard, intestazioni sconosciute conservate,
FEN iniziale, SAN legale, commenti tra graffe o con punto e virgola, NAG 0–255,
glifi `!?`, varianti RAV annidate e annotazioni `%cal`/`%csl`.
L'esportazione normalizza numerazione, spazi e rappresentazione dei commenti:
il round-trip è semantico, non una riproduzione byte per byte.

I limiti sono 1 MB, 10.000 nodi e 32 livelli di varianti. File multi-partita,
varianti scacchistiche diverse da standard, escape line `%`, commenti con graffe
annidate e risultati locali ai rami RAV vengono rifiutati esplicitamente.
I metadati incorporati nei commenti non interpretati restano testo. Un risultato
PGN non forzato dalla posizione viene conservato come dichiarazione, e consente
continuazioni di studio. Un risultato incompatibile con un esito forzato viene
rifiutato. Non è possibile ricostruire da PGN il motivo di ogni reclamo.

«Studio con varianti» conserva tutti i rami, anche il futuro di mosse annullate.
«Partita corrente» esporta soltanto il percorso fino al punto corrente. La FEN
visualizzata è selezionabile e copiabile dal relativo pannello. I file PGN
importati possono contenere dati dei giocatori: sono dati locali della sessione,
non devono essere inseriti automaticamente nel repository o nei report pubblici.

## Test e benchmark

```sh
python3 scripts/m1/run.py
python3 scripts/m1/run.py --browser
npm test
npm run test:e2e
node scripts/m1/domain-bench.ts
```

Il runner usa il venv e la toolchain locale, avvia e termina soltanto il proprio
server per le prove browser. Diagnostica e screenshot sono in `.cache/m1`,
esclusi dai file pubblicabili. L'opzione browser richiede che la sessione possa
avviare Chromium. Un avvio negato non costituisce un test superato.

La suite browser verifica mosse reali nell'interfaccia, drag, click, tastiera,
touch emulato, palette calcolata, SVG decodificabili, responsive, promozioni,
PGN/FEN, terminali, assenza di errori e richieste fuori origine. Usa una partita
originale deterministica di 600 semimosse legali per la navigazione lunga.
La suite non richiede Ollama. I test M0 di regole e protocollo restano inclusi.

Per misurazioni assistite nel browser, `/?m1-metrics` espone un output DOM
nascosto `#m1-metrics`, senza rete o inventario del dispositivo. Riporta primo
frame dopo il mount, evento pointerup/keydown → prossimo frame, handler di
mossa/navigazione → frame, conteggio errori e richieste fuori origine. È uno
strumento di misura e non una garanzia di latenza; non misura il ritardo fisico
dell'hardware o l'intero evento pointerdown. I tempi delle chiamate degli
strumenti di automazione non vengono usati come latenza dell'applicazione.
Il benchmark di dominio Node non è confrontabile con la latenza del browser.
Non esiste un confronto applicativo diretto M0/M1 perché M0 era un laboratorio
motore. La configurazione futura Stockfish resta 2 thread, Hash 64 MiB.

Restano aperti da M0: budget/troncamento del contesto Gemma, rilascio GPU dopo
cancellazione non dimostrato e compatibilità di browser non verificati.
Prima di M3 occorre calcolare il budget del contesto, rifiutando troncamenti
silenziosi delle evidenze. Il solo modello approvato rimane `gemma4:12b`.
