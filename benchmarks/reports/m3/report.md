# M3 — Istruttore locale e memoria

| Ambito | Esito |
| --- | --- |
| M3 complessiva | PARTIAL |
| Backend, comprensione, fallback, persistenza e integrazione React | PASS per build e test eseguiti |
| Integrazione funzionale completa con Gemma reale | PARTIAL, generazione non eseguita |
| Validazione browser/E2E | PARTIAL, Chromium IPC e bind loopback bloccati |
| Distribuzione definitiva | BLOCKED, debito E2E obbligatorio |
| Privacy albero e build | PASS |
| Pubblicazione del repository originale | BLOCKED per storico identificativo |
| Copia sanitizzata, sorgenti, build, regressioni e archivio | PASS |

## Funzioni e file

- `apps/backend/src/chess_coach/`: API locale, replay e verifica delle
  evidenze M2, estrazione tattica e strategica, renderer deterministico,
  adapter Ollama, verifica e streaming dei piani, scheduler e SQLite.
- `apps/web/src/features/coach/`, `src/app/main.tsx` e
  `src/engine/service.ts` del frontend: scheda coach, preferenze, domanda
  contestuale, evidenze sulla scacchiera e variante vincolata nello scheduler M2.
- `tests/m3/` e `scripts/m3/`: corpus sintetico, test avversariali,
  runner regressioni e browser, benchmark ripetibile.
- `scripts/privacy/audit.py`, `.gitignore`,
  `scripts/m1/verify-sanitized.py`: protezione database e verifica M3
  della copia senza commit. README, AGENTS e documentazione aggiornati.
- Nessuna dipendenza aggiunta. Restano locali, con le attribuzioni esistenti,
  React, Chessground, Chess.js, Stockfish WASM, Python, SQLite e Ollama.

Chess.js resta autorevole sullo stato e il Worker M2 sulle valutazioni.
Python rigioca le varianti, estrae evidenze e verifica separatamente i confronti
centipawn. Gemma potrebbe ordinare solo proposizioni supportate. Il renderer
compone la spiegazione senza inoltrare testo libero del modello. La memoria
locale è opzionale. Una sola categoria di errore ha supporto per persistenza e
ricorrenza: cattura nella risposta mostrata da Stockfish dopo una perdita
comparabile. La riapertura dell'app recupera le preferenze. La cancellazione
azzera profilo e osservazioni e non lascia file WAL o journal nel test.

## Verifiche

Build, typecheck, licenze, asset, audit, **148 test Node** e **64 test Python**.
Venti test Python M3 coprono replay, geometria contro cattura legale, matto in
uno, inchiodature, pedoni, confronto falsificato, priorità e cancellazione,
revisioni obsolete, origini, dimensione del payload, database assente e
persistenza. I test con trasporto simulato coprono JSON non valido, stream
interrotto, tag errato o mancante, evidenze inventate, concetti incompatibili,
conteggio di contesto non accettabile e domande ostili. Il test SQLite controlla
migrazione iniziale, transazioni, memoria non duplicata e cancellazione.
Nessuna regressione emersa nelle suite precedenti. Un avviso di deprecazione
upstream resta presente nella suite Python.

L'avvio di Ollama sul loopback è stato negato. Disponibilità del tag installato,
qualità di Gemma reale, generazione a caldo/freddo, TTFT, token/s, tempi di
cancellazione fisica, GPU, memoria di inferenza e contesa Stockfish/Gemma
restano non misurati. Il preflight Chromium ha confermato il diniego IPC.
Anche il bind del server applicativo è stato negato. Apertura della UI, touch,
mobile, browser alternativi, long task e memoria browser restano aperti;
il runner M3 è predisposto.

## Misure reali senza LLM

Quattro posizioni sintetiche legali. Dieci campioni per posizione, SQLite locale
con riga nuova per misura. Mediana / p95 in ms. Gli estremi per gruppo sono in
`measurements.json`. Durate misurate nel backend senza HTTP di rete, render
browser o Stockfish concorrente.

| Posizione | Estrazione | Feedback | Scrittura SQLite |
| --- | ---: | ---: | ---: |
| Apertura | 0,4056 / 0,5630 | 0,0239 / 0,0667 | 0,5673 / 0,8583 |
| Mediogioco | 0,5612 / 0,6203 | 0,0245 / 0,0340 | 0,5966 / 1,0918 |
| Finale | 0,1735 / 0,1956 | 0,0227 / 0,0273 | 0,7759 / 1,6909 |
| Tattica | 0,2921 / 0,3137 | 0,0274 / 0,0297 | 0,7287 / 2,0387 |

L'obiettivo di 100 ms del feedback è rispettato nei campioni locali.
I target di 1 s al primo blocco AI e 5 s per la spiegazione completa restano
non misurati. Zero affermazioni non supportate nei casi di trasporto simulato
asseriti, senza inferenza statistica sul comportamento del modello reale.

## Qualità e limiti

Esempi deterministici verificati: «Ultima mossa: e4», «Pedone isolato in c5»,
«Inchiodatura al re: torre in e2.» come caso di relazione geometrica da
contrastare con la legalità della cattura, e «Errore: 150 centipawn di perdita
stimata dalla prospettiva di chi ha mosso» nel confronto sintetico. La prova
avversariale di un punteggio incoerente è respinta. Il test della torre
inchiodata non genera la cattura illegale. Non sono state osservate catture
illegali pubblicate nel corpus. Il corpus non consente stime generali di
precisione o richiamo. Le forchette geometriche di pezzi diversi dal cavallo,
i guadagni forzati al di fuori delle PV disponibili e le ragioni posizionali
profonde restano casi di copertura parziale. Il profilo non inferisce Elo.
La tokenizzazione e la ritenzione effettiva del modello richiedono prove reali.

## Criteri di accettazione

| N. | Criterio | Esito |
| ---: | --- | --- |
| 1 | Backend operativo | PASS ASGI; porta locale bloccata |
| 2 | Contratto frontend/backend | PASS replay, API e typecheck; UI live bloccata |
| 3 | Comprensione tattica | PARTIAL, motivi base e legalità verificati; copertura di conseguenze limitata |
| 4 | Strategia preliminare | PASS per misure dimostrabili; valutazioni euristiche etichettate |
| 5 | Evidenze | PASS per schema, replay, confronto e riproducibilità |
| 6 | Feedback immediato | PASS backend e benchmark |
| 7 | Gemma reale | BLOCKED |
| 8 | Output strutturato Gemma | PASS trasporto simulato; modello reale BLOCKED |
| 9 | Validazione semantica | PASS per le proposizioni implementate, test simulati |
| 10 | Streaming verificato | PASS integrazione ASGI; browser e modello reale BLOCKED |
| 11 | Budget contesto | PARTIAL, test limite client/server; ritenzione modello non misurata |
| 12 | Annullamento | PASS logico e di stream nei test; rilascio GPU non misurato |
| 13 | Isolamento delle posizioni | PASS nei test di identità e revisioni; matrice browser aperta |
| 14 | Pannello | PARTIAL, build/typecheck; UI reale non eseguita |
| 15 | Conversazione | PARTIAL, ordinamento, storia corta e PV vincolata; qualità Gemma e UI live aperte |
| 16 | Personalizzazione | PASS per vincoli di livello e preferenze; qualità reale aperta |
| 17 | Fallback | PASS con Ollama simulato indisponibile e ambiente reale offline |
| 18 | SQLite | PASS transazioni, schema, errore e cancellazione |
| 19 | Memoria preliminare | PARTIAL, una categoria osservata con prova e preferenze ripristinabili |
| 20 | Benchmark | PARTIAL, estrazione, renderer e SQLite reali; Gemma e contesa bloccati |
| 21 | Correttezza | PASS nel corpus dichiarato; copertura tattica non esaustiva |
| 22 | Avversariali | PASS nei casi automatizzati |
| 23 | Integrazione | PASS ASGI e trasporti di test; UI live e Gemma bloccati |
| 24 | Regressioni M0/M1/M2 | PASS suite eseguite; E2E pregresso PARTIAL |
| 25 | Build e typecheck | PASS |
| 26 | Requisiti grafici | Asset e palette verificati; pannello responsive da osservare nel browser |
| 27 | Cloud | PASS, runtime esclusivamente locale |
| 28 | Privacy | PASS sui file correnti e build; storico originale BLOCKED |
| 29 | Copia sanitizzata | PASS offline con zero commit, parità sorgenti e build, audit e archivio |
| 30 | Documentazione e debito | PASS |

Nessun commit, push o modifica ai remoti. M4 richiede approvazione distinta.
Titolo proposto `feat: add verified local chess coaching and player memory`.
