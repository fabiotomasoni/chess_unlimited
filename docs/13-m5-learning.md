# M5 — Lezioni e allenamento adattivo

M5 è autorizzata con riserva. Il sistema usa la scacchiera Chessground e il
dominio Chess.js esistenti. Dalla scheda **Lezioni** si può scegliere una
scheda, una singola posizione, un piano, un ripasso o una breve diagnosi.
La partita principale resta intatta. Stockfish e Gemma sono facoltativi per
completare una lezione.

## Curriculum e provenienza

`curriculum/lessons.tsv` contiene 30 schede originali con identificatore,
area, difficoltà, prerequisiti, obiettivo concreto, spiegazione e modalità.
`scripts/m5/catalog.py` seleziona cinque posizioni per scheda da percorsi
legali sintetici e costruzioni di finale. Scarta diagrammi duplicati e
diagrammi sovrapposti ai vecchi corpus. Nessun contenuto commerciale o PGN
reale. Il catalogo JSON contiene le prove e ha versione 1. Il corpus
scacchistico di M3.1/M4 rimane separato.

Le attività usano obiettivi verificabili. Sviluppo, attività, sicurezza del re
e pedoni passati sono prove di una proprietà locale. Non implicano che una
mossa sia la migliore secondo il motore. Per il matto entro due mosse,
la prova contiene **tutte** le difese legali e tutti i matti ammessi dopo
ciascuna difesa. Durante il tentativo si presenta una risposta riproducibile.
Sono accettate tutte le prime mosse dimostrate e tutte le continuazioni
corrette della risposta mostrata. La promozione ammette tutti i pezzi legali
quando l'obiettivo chiede soltanto di promuovere. Una cattura con guadagno
verifica il materiale e la peggiore ricattura immediata sulla casa, senza
concludere che la tattica sia vincente a orizzonte più lungo.

Opposizione, regola del quadrato, finali di torre, infilate, eliminazione
del difensore, sacrifici con compensazione e pianificazione strategica
restano aree da estendere. Non c'è una classe che insegni la migliore mossa
computazionale come optimum verificato su tutte le continuazioni. La
categoria Brillante resta indisponibile.

## Motore delle lezioni e delle prove

`model.ts` gestisce gli stati **tentativo**, **continuazione**, **autonomo**,
**assistito**, **soluzione mostrata** e **abbandonato**. Le azioni tipizzate
sono mossa, suggerimento, termina e visione precedente della soluzione.
La mossa viene validata con Chess.js prima del passaggio di stato. Le lezioni
guidate mostrano i passi legalmente rigiocati e offrono poi una prova.
Le comparative mostrano alternative e conseguenze dopo il tentativo.
La lezione è completata quando tutte le sue posizioni risultano risolte.
Dimostrazione e soluzione mostrata non contano come risoluzione.

I suggerimenti indicano il concetto, poi la zona, poi il pezzo e infine la
linea. Il quarto chiude il tentativo come soluzione mostrata. Errori seguiti
da successo, aiuti e prove rifatte in giornata dopo la visione della
soluzione registrata sono assistiti. Il conteggio dei suggerimenti è distinto
dalla visione in dimostrazione. Il tentativo successivo non può liberarsi
del vincolo semplicemente con un nuovo identificativo, quando la visione
risulta nell'archivio locale.

`learning_proof.py` ricalcola le prove tramite python-chess. Il server
ricostruisce gli esercizi personalizzati dai dati scacchistici e rigioca
gli eventi prima del salvataggio. Il riepilogo client proietta gli eventi
già verificati senza rieseguire la scacchiera per ogni lettura. Nessuna
risposta di Gemma modifica stato, obiettivo, soluzione o punteggio.

## Dalle partite e uso di Stockfish

Game Review permette di scegliere esplicitamente il colore da studiare.
Partendo dalla radice della semimossa selezionata, l'estrazione accetta
matti in una mossa mancati e correzioni di una minaccia di cattura
immediata a un pezzo rilevante. La mossa originale deve essere legale,
deve non risolvere l'obiettivo e, per la difesa, deve consentire la
cattura osservata. Posizioni terminali e obiettivi non verificabili
sono rifiutati. Dalla partita si può richiedere il matto in una
nella posizione visualizzata. La revisione non assegna una partita o
un errore all'identità del proprietario. Si conserva un tentativo
soltanto con il consenso didattico.

L'approfondimento facoltativo riusa il pacchetto M4 compatibile evitando
una nuova ricerca. Per una posizione di catalogo passa dallo scheduler
esistente con un limite a profondità 8 e 250 ms. La richiesta viene
annullata quando si lascia la posizione. Il coach usa il percorso M3
di rendering di prove, soltanto dopo il tentativo. Configurazione
M3 invariata: solo `gemma4:12b`, contesto richiesto 8192, 192 token
ordinari e 384 per la domanda esplicita. La qualità dell'inferenza
applicativa reale resta da verificare. Il catalogo e le prove non
consumano slot di inferenza. La prova CLI su trenta posizioni ha
prodotto riferimenti Stockfish con un thread e Hash 64 MiB.

Nel campione M4 Approfondito, 147 richieste per passaggio oltrepassavano
la cache da 128 ricerche. Lo scorrimento sequenziale espelleva le ricerche
utili prima del loro riuso. Gli esercizi generati usano prove deterministiche
e l'approfondimento da Game Review usa l'evidenza già presente. Non è
stato necessario cambiare la politica M4 o la memoria dello scheduler.
La cache M4 Approfondito e la contesa con Gemma restano debito tecnico.

## Competenze, diagnosi e piano

`adaptive.ts` espone tentativi, successi autonomi e assistiti, errori,
aiuti, soluzione mostrata, ultima esercitazione, difficoltà e osservazioni
M3 compatibili con il consenso. Il livello dichiarato resta distinto
dalla diagnosi facoltativa. Quest'ultima propone fino a sei posizioni
in tre fasce e avanza dopo due risoluzioni autonome nella fascia.
Il consiglio di ingresso non aggiorna automaticamente la preferenza.

Un prerequisito per i consigli richiede due soluzioni autonome in
posizioni distinte. La scelta libera resta disponibile. Prima vengono
i ripassi scaduti e le difficoltà osservate in più tentativi, poi le
schede non valutate compatibili col livello. Su almeno quattro tentativi
recenti (finestra massima di sei), al massimo un esito autonomo abbassa di
una fascia la difficoltà consigliata e almeno quattro la alzano di una.
I prerequisiti restano necessari. Osservazioni dalla memoria
possono influire sull'ordine, non sull'attribuzione di competenza.
Si favoriscono posizioni meno recenti. Il piano evita duplicati
nella stessa sessione e usa stime da 5 a 120 minuti. Con meno di cinque
tentativi dichiara un percorso generale.

La ripetizione usa 1, 3, 7, 14, 30 e 60 giorni per successi autonomi in
giornate UTC distinte. Un esito assistito, rivelato o abbandonato azzera
la serie e ripropone dopo un giorno. Per la difficoltà 3 gli intervalli
sono ridotti al 75% e arrotondati per eccesso. Il consolidamento richiede
almeno tre successi distribuiti nel tempo e almeno due posizioni autonome.
Una scadenza restituisce lo stato **Da ripassare**. Sono conteggi e regole
deterministiche, senza stima Elo o probabilità di competenza.

## Persistenza e privacy

`/api/v1/learning` espone preferenze, generazione, eventi e cancellazione.
Lo schema aggiunge tabelle M5 versionate nell'archivio SQLite locale
esistente. Il catalogo immutabile è letto dal repository, evitando una
seconda copia delle prove in SQLite. Si salvano ID di esercizio e tentativo,
versione, azioni, date e, per le prove personalizzate, la posizione
convalidata senza intestazioni PGN. Progressi, ripassi e piani vengono
ricostruiti. Le scritture richiedono consenso, controllo della revisione e
transazione. I ritenti identici sono idempotenti. Il limite è 800 tentativi,
80 eventi per tentativo e 8 MB. Una versione incompatibile non viene ripresa.

La revoca blocca le scritture e nasconde le statistiche persistite. La
cancellazione esplicita elimina i dati didattici e compatta il database.
Tabelle M3 e M4 restano intatte. Con servizio locale assente si può usare il
catalogo e tenere il progresso nella sessione. Il database e gli eventuali sidecar
rimangono fuori dal rilascio.

## Verifiche ripetibili

- Regressioni e build `python3 scripts/m5/run.py`.
- Rigenerazione controllata `python3 scripts/m5/catalog.py --check`.
- Misure locali `node scripts/m5/bench.ts` e `python3 scripts/m5/sqlite_bench.py`.
- Prova browser reale `node scripts/m5/browser.mjs`, con il servizio locale attivo.
- Parità offline `python3 scripts/m1/verify-sanitized.py --milestone m5`.

Vedere [report M5](../benchmarks/reports/m5/report.md) per misure, prove
superate e verifiche bloccate.
