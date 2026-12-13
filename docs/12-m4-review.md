# M4 — Revisione della partita

Il pulsante **Game Review** apre una scacchiera di revisione separata. La
linea catturata è il percorso fino alla posizione viva della partita, anche
se lo studio sta mostrando un ramo storico. Sono sufficienti FEN iniziale,
serie UCI, disponibilità dello storico e risultato. Le intestazioni PGN e le
annotazioni dello studio non vengono trasferite alla revisione. Il risultato
dichiarato rimane distinto da matto, stallo e patta automatica o reclamata.
L'ultima posizione viene analizzata separatamente quando è giocabile.

## Pipeline e risorse

`ReviewEngine` usa lo scheduler e l'istanza UCI di M2. Ogni revisione
sottomette un solo job alla volta. Le richieste per partita attiva e selezione
della posizione precedono la revisione. L'aging della revisione è limitato
alla relativa fascia. Cancellare il consumatore annulla il job se non ha
altri consumatori. Il transport attende il drain prima di riusare il worker.
Le varianti sono rigiocate da Chess.js. L'albero principale non viene mutato.

| Profilo | Scansione | Approfondimento | MultiPV | Stabilità |
| --- | --- | --- | --- | --- |
| Rapido | d6 e limite 160 ms | d9 e limite 400 ms nei casi critici | 1 | 1 profondità consecutiva per la prima candidata |
| Standard | d8 e limite 250 ms | d12 e limite 750 ms nei casi critici o provvisori | 3 | 2 profondità |
| Approfondito | d10 e limite 500 ms | d15 e limite 1.600 ms per le mosse non forzate | 3 | 3 profondità |

La ricerca si ferma al primo limite raggiunto. Una ricerca vincolata alla
mossa giocata usa MultiPV 1. Se la mossa è disponibile nella MultiPV completa
si riusa la stessa profondità. Altrimenti si usano coppie exact e complete a
una profondità comune quando disponibili. Una promozione della qualità non
sostituisce una classificazione consolidata con una provvisoria. Le misure
CLI mostrano che Standard è un compromesso tra profondità, copertura e tempo.
Le durate misurate non costituiscono obiettivi per altri dispositivi.

I risultati si aggiungono per semimossa prima della fase di approfondimento.
Pausa e annullamento interrompono la richiesta attiva. La ripresa riparte
dall'ultima semimossa acquisita, saltando gli approfondimenti conclusi.
L'identità include FEN, storico, risultato, modello Stockfish, profilo e
versione dell'algoritmo. La cache M2 segue posizione, profilo, limiti e mosse
vincolate. La capienza attuale è 128 ricerche o 16 MiB e un passaggio completo
può espellere tutto ciò che servirebbe al passaggio seguente.

## Classificazione e accuratezza

La perdita è normalizzata al colore di chi ha mosso. Si applicano gli stessi
controlli M2 di profondità, radice, profilo, budget, completezza e bound. La
classificazione centipawn è consolidata da profondità 8 e con la stabilità del
profilo. Una sola mossa legale determina **Mossa forzata** per regola.
Matto e patta sono rappresentati separatamente dai centipawn.

L'impatto è il calo positivo di `100 × tanh(cp / 400)` tra la prima scelta e
la mossa giocata. L'algoritmo attenua differenze numeriche in posizioni già
ampiamente vinte o perse. La prima scelta è **Migliore mossa** a confronto
compatibile. Si applicano quindi **Ottima** entro 2 punti d'impatto e 35 cp,
**Buona** entro 6 punti, **Imprecisione** entro 15, **Errore** entro 35
e **Grave errore** oltre 35. Con un confronto insufficiente l'esito è
indeterminato o provvisorio. Le soglie sono convenzioni didattiche locali.

L'accuratezza è la media di `100 − impatto`, arrotondata all'intero.
Sono separate le coperture per colore e fase. Entrano soltanto coppie
consolidate con punteggio centipawn. Mosse forzate, mate score, terminali e
risultati indeterminati sono fuori dal denominatore. La distribuzione mostra
le classificazioni consolidate e riporta separatamente il numero di righe
provvisorie. L'indice non misura Elo, probabilità umane o WDL.

La fase usa pesi del materiale non pedonale, presenza delle donne, pezzi
leggeri ancora sulla traversa iniziale e un limite di numero mossa per
l'apertura. È un'euristica con zone di transizione.

## Evidenze, sacrifici e riepilogo

Matto in una disponibile prima della mossa è verificato tramite una mossa
legale in notazione SAN. Opportunità materiali sono segnalate quando un
confronto consolidato mostra differenze nelle catture entro la stessa
finestra di PV. Una risorsa verso l'equilibrio è una stima del motore,
senza prova di patta. La timeline considera questi eventi, la diminuzione
di un ampio vantaggio, l'impatto normalizzato e differenze nelle prospettive
di matto. Riepilogo, grafico e selezione della semimossa funzionano senza
Gemma. Il grafico usa la prospettiva del Bianco e interrompe la linea nei
punti privi di punteggio exact.

Le etichette di linea coprono promozione, matto osservato, doppio scacco,
scacco scoperto, matto con pezzo pesante sulla traversa di fondo, ricattura,
sgombero osservato, scacco intermedio prima del ritorno alla cattura e
difensore catturato con bersaglio geometricamente indifeso. Forchette,
inchiodature, infilate e attacchi scoperti sono disponibili tramite
l'estrazione M3 nel coach. Gli eventi geometrici o di PV non provano una
tattica forzata. Deviazioni, adescamenti, sovraccarichi, interferenze, raggi X
e intrappolamenti non hanno ancora classificatori sufficientemente verificati.

Il sacrificio candidato richiede materiale ceduto al secondo ply, perdita
non recuperata entro la PV, coppia consolidata stabile, giocata prima
candidata, almeno un'alternativa MultiPV e valutazione residua favorevole.
Un recupero nella linea è etichettato separatamente. **Brillante** rimane
non disponibile. Una sola risposta mostrata per candidata non dimostra
compensazione contro tutte le difese.

## Persistenza e coach

Il salvataggio richiede la spunta esplicita. SQLite nello stesso archivio
privato del coach usa tabelle M4 con schema proprio, integrazione
referenziale e aggiornamento concorrente per revisione incrementale. Si
salvano metadati, pacchetti verificati, classificazioni e motivi per ply,
avanzamento e valutazione finale. Timeline, statistiche e riepilogo si
ricostruiscono dai dati. I commenti AI sono transitori. Il catalogo ammette
16 revisioni e 32 MB di payload complessivi. Il controllo è transazionale.
La cancellazione rimuove le righe dipendenti. Le preferenze M3 restano invariate.

Il pannello di dettaglio richiede solo la posizione selezionata e le prove
collegate al servizio M3. Gemma parte su richiesta esplicita e usa lo stesso
percorso di validazione, contesto richiesto 8192 e budget ordinario 192.
Il client scarta altri contesti e interrompe la richiesta quando cambia
posizione. Il testo deterministico della revisione funziona senza il backend.
Il coach aggiunge dettagli deterministici quando il backend locale è attivo.

La memoria personale continua a richiedere consenso M3. Per una mossa
effettivamente inserita in allenamento nella sessione attuale si può
collegare esplicitamente l'evidenza durante la revisione. L'identità originaria
evita duplicati con M3. Una partita importata o ripristinata non assume un
colore del proprietario. Mosse del computer e varianti ipotetiche non ricevono
questa provenienza. Restano le due categorie già verificate da M3.1.

## Riproducibilità

Dalla radice, con le toolchain validate, il runner di regressione è
`python3 scripts/m4/run.py`. Il benchmark si ripete con
`node scripts/m4/bench.ts` e quello SQLite con
`python3 scripts/m4/sqlite_bench.py` nell'ambiente virtuale.
`node scripts/m4/browser.mjs` verifica l'app locale effettivamente avviata.
Il preflight M4 nella sessione di consegna ha confermato i blocchi precedenti.
La verifica offline usa `python3 scripts/m1/verify-sanitized.py --milestone m4`.
Misure, corpus, prove superate e limiti sono nel
[report M4](../benchmarks/reports/m4/report.md).
