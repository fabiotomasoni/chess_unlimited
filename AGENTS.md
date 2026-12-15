# Scacchi — direttive permanenti

Questo repository appartiene al progetto Scacchi / AI Chess Coach. Queste
istruzioni si applicano a tutte le milestone, ai collaboratori e agli eventuali
subagenti, allo sviluppo, alla manutenzione, ai test e alla distribuzione.
Integrano i requisiti approvati; non autorizzano cambiamenti arbitrari di stack.

## P0 — Privacy assoluta

Il progetto è destinato alla distribuzione open source. La privacy del
proprietario precede ogni altro requisito. File pubblicabili, build, archivi,
documentazione e storico destinato alla pubblicazione devono essere anonimi.

Non includere nomi, cognomi, username, email personali, hostname, nomi dei
dispositivi, percorsi assoluti o di directory utente, dati identificativi del
computer, caratteristiche hardware, versione del sistema operativo realmente
utilizzato, IP personali, identificativi hardware, seriali, variabili d'ambiente
personali, credenziali, token, chiavi o segreti. Escludere configurazioni IDE
personali, log ambientali, metadati identificativi dei file e degli autori dei
commit, file temporanei o nascosti del sistema, report non anonimizzati,
screenshot personali e riferimenti indiretti all'identità o all'ambiente.

Usare riferimenti relativi, placeholder neutri e istruzioni multipiattaforma.
Requisiti tecnici generici e versioni delle dipendenze sono ammessi; non associare
benchmark alle caratteristiche identificative del dispositivo effettivo.
Preservare le attribuzioni obbligatorie degli autori delle dipendenze: non sono
l'identità del proprietario del progetto.

Prima dei commit e della generazione di artefatti distribuibili eseguire controlli
automatici su file tracciati, staged e non tracciati pubblicabili, tutti gli
oggetti e riferimenti Git, storico e metadati dei commit, metadati dei file,
build, archivi, source map, lockfile, documenti, report e log pubblicabili.
Un semplice ignore Git non basta. Gli audit devono riportare categorie e
riferimenti neutri, senza riprodurre le informazioni sensibili trovate.

La pubblicazione del repository è bloccata se lo storico contiene dati personali.
Preparare quando necessario una copia locale sanitizzata e verificabile,
preservando l'originale. Identità Git neutre soltanto nel repository interessato,
mai cambiamenti arbitrari alla configurazione globale. Non riscrivere lo storico,
eseguire force push, cancellazioni irreversibili o modificare remoti senza
autorizzazione esplicita. Non effettuare push pubblici senza autorizzazione.

## P0 — Autonomia operativa

L'agente scrive il codice, installa e configura le dipendenze necessarie,
esegue comandi e script, avvia servizi, test, build e benchmark, verifica il
browser, analizza log, diagnostica e corregge errori, ripete le verifiche utili
e aggiorna la documentazione. Prima di installare, cercare installazioni
compatibili esistenti; evitare installazioni globali e modifiche invasive.

Non chiedere al proprietario di eseguire operazioni disponibili agli strumenti.
Usare soltanto meccanismi di autorizzazione consentiti, con permessi minimi.
Non aggirare sandbox o protezioni. Se un'operazione non è eseguibile, documentare
il blocco in forma anonima, completare autonomamente le attività indipendenti
e non dichiarare superata la verifica mancante. L'intervento umano è
un'eccezione motivata, non il normale metodo di sviluppo.

## Architettura e verità scacchistica

Stack vincolante: React, TypeScript, Chessground, Chess.js, Stockfish WASM in Web
Worker, Python, SQLite e Ollama con il solo modello `gemma4:12b`. Utilizzare le
dipendenze fissate e validate. Nessun servizio cloud obbligatorio, API AI a
pagamento, telemetria o risorsa remota necessaria nell'uso normale.

Chess.js è autorevole per stato e legalità nel client. Chessground visualizza e
riceve destinazioni legali, senza duplicare le regole. Stockfish calcola;
Python estrae e verifica evidenze; Gemma adatta la didattica e non determina la
verità delle mosse. Distinguere fatti, valutazioni del motore ed euristiche.
Rispettare contratti di posizione, storico, revisione e cancellazione.

Palette vincolante: `#EBECD0` e `#779556`. Usare i dodici SVG classici pieni
validati, disponibili localmente e con licenze; nessun Unicode come set definitivo.
Preservare accessibilità, responsive layout, tastiera, touch e reduced motion.

## Milestone, qualità e prestazioni

Implementare soltanto la milestone autorizzata. Non presentare funzioni future,
risultati, commenti AI, benchmark o test simulati come operativi. Nessuna
assistenza durante partite competitive online contro persone.

Eseguire test unitari, integrazione, E2E e verifica visiva reale quando consentiti.
Misurare le prestazioni, riportare campioni, mediana, p95 ed estremi, senza
promesse di latenza non verificate. Non bloccare l'interfaccia o subordinare i
risultati scacchistici alla velocità del modello. Configurazione motore di
partenza: due thread e Hash 64 MiB; un solo modello linguistico approvato.

Mantenere aperti fino a prova contraria: possibile troncamento del contesto
Gemma, rilascio GPU dopo cancellazione non dimostrato e compatibilità dei browser
non verificati. Prevedere un budget di contesto senza troncamento silenzioso.

## Consegna

Aggiornare README, istruzioni, architettura, contratti pertinenti, roadmap, test,
licenze e privacy. Il report anonimo distingue stato funzionale PASS/PARTIAL/FAIL
e idoneità alla pubblicazione, elenca funzionalità, file, dipendenze, test,
verifiche visive, misure, regressioni, problemi corretti, privacy e storico,
limiti, blocchi e stato di ogni criterio. Proporre un titolo Conventional Commits.
Non procedere alla milestone successiva senza approvazione.

## Protocollo di consolidamento

Usare `docs/08-validation.md` per le verifiche future. Distinguere input browser
attendibile da eventi DOM sintetici. Non abilitare `trustAllEvents` per eludere
il controllo di Chessground. Conservare separatamente implementazione funzionale,
validazione E2E e idoneità privacy. Verificare build e test anche dal checkout
sanitizzato con dipendenze locali separate. Nessun workflow predisposto è un test
superato prima della sua esecuzione effettiva.

## Stato autorizzazioni e protocollo M2

M0 è approvata; M1/M1.1 sono funzionalmente approvate ma restano PARTIAL nella
validazione E2E. M2 e M3 sono autorizzate esplicitamente. M4 è autorizzata con riserva. Touch attendibile, emulazione mobile e runner Playwright CLI
mancanti restano debito obbligatorio e bloccante per la distribuzione definitiva.
Un viewport stretto verificato non dimostra un dispositivo touch emulato.

Seguire `docs/09-m2-engine.md` e `docs/10-technical-debt.md`. Mantenere un solo
motore attivo, due thread/Hash 64 MiB iniziali e fallback single-thread; nessun
risultato può contaminare un'altra sessione/posizione/revisione. Prima di un nuovo
job drenare quello cancellato. Cache, scheduler e prediction devono conservare
origine computazionale e identità del consumatore. Non trasformare bound, matto
o profondità incompatibili in classificazioni certe. Nessuna probabilità umana
inventata. I benchmark distinguono motore reale, controlli sintetici, input
attendibile e verifiche non eseguite. Nessuna chiamata Gemma per ogni mossa M2.

Eseguire `python3 scripts/m2/run.py` per le regressioni. Il runner browser resta
predisposto senza ripetere autorizzazioni negate. Verificare anche la copia con
`python3 scripts/m1/verify-sanitized.py --milestone m2`; tutti i file pubblicabili
modificati successivamente richiedono un nuovo controllo di corrispondenza.

## Protocollo M3

Seguire `docs/11-m3-coach.md`. Tenere il feedback deterministico indipendente
da Gemma. Pubblicare solo blocchi riconducibili a evidenze verificate e
annullare i flussi obsoleti. I database privati, journal e conversazioni
sono esclusi dagli artefatti pubblicabili. Eseguire `python3 scripts/m3/run.py`
e verificare la copia con `python3 scripts/m1/verify-sanitized.py --milestone m3`.

## Protocollo M3.1

M3.1 è autorizzata. Il report `benchmarks/reports/m3-1/report.md` aggiorna i
30 criteri M3 senza alterare i risultati storici. Rieseguire il corpus e le
regressioni tramite `python3 scripts/m3/run.py`, e la parità tramite
`python3 scripts/m1/verify-sanitized.py --milestone m3`. Tenere distinti
Stockfish WASM CLI, ASGI, trasporti simulati e browser reale. Le categorie
memorizzabili richiedono una mossa di allenamento realmente giocata e
un'evidenza riproducibile.

## Protocollo M4

M4 è autorizzata con riserva. M5 è autorizzata con riserva. Non avviare M6.
Seguire `docs/12-m4-review.md`, mantenere un solo scheduler per gioco e
revisione e preservare la priorità della partita attiva. Rieseguire
`python3 scripts/m4/run.py` e verificare offline
`python3 scripts/m1/verify-sanitized.py --milestone m4`.
I risultati CLI non sanano il debito browser e la validazione applicativa
con Gemma reale rimane obbligatoria per la distribuzione.

## Protocollo M5

M5 è autorizzata con riserva. M6 rimane non autorizzata. Seguire
`docs/13-m5-learning.md`. Verificare legalità e obiettivo delle soluzioni
indipendentemente da Gemma. La modalità didattica non altera la partita.
Per regressioni e copia offline usare `scripts/m5/run.py` e il verificatore
con `--milestone m5`. Non promuovere le verifiche Gemma o E2E senza prova reale.

## M6 — Validazione e rilascio

Il comando `python scripts/m6/run.py` conserva esiti separati per ambiente.
Usare `--independent` per la parità della copia neutra, evitando la creazione di
commit. Il launcher serve la build con API sullo stesso loopback. Usare dati
sintetici e una directory dati separata per test e benchmark. Verificare gli
archivi con il gate prima di qualsiasi autorizzazione alla pubblicazione.
Riferimenti correnti in `docs/14-m6-release.md` e `benchmarks/reports/m6/report.md`.

## M6.1 — Gate finale

Il perimetro autorizzato è il consolidamento del rilascio. Usare
`benchmarks/reports/m6-1/report.md` per i 55 criteri aggiornati. Mantieni la
validazione delle proposizioni prima dello streaming e separa sempre i risultati
del browser gestito dalla matrice Playwright. I benchmark Gemma usano
esclusivamente `gemma4:12b` e dati sintetici. Evita commit, tag e pubblicazioni.

## M6.2 — Confronti didattici e gate di rilascio

Usare i risultati della ricerca senza vincoli e di quella limitata alla mossa
giocata, dalla stessa posizione, per spiegare la differenza. Le linee replayate
a profondità e budget comparabili forniscono evidenze osservate. Il punteggio
del motore e il motivo didattico rimangono distinti. Se manca una conseguenza
verificabile, renderlo esplicito. Il report in
`benchmarks/reports/m6-2/report.md` aggiorna i 55 criteri. Nessun commit, push,
tag, modifica ai remoti o pubblicazione.
