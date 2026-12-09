# M1 — Report di verifica

**Stato complessivo: PARTIAL.** La scacchiera e i flussi di studio funzionano
nel browser reale. Test unitari/integrazione e build passano. La suite completa
Playwright è predisposta ma il suo browser non può essere avviato con i permessi
della sessione: touch emulato e l'intera matrice E2E non sono dichiarati PASS.

**Pubblicazione originale: BLOCCATA.** Lo storico originale contiene dati
identificativi. La copia locale sanitizzata ha storico neutro distinto e viene
verificata con il gate strict; non viene effettuato alcun push. L'idoneità privacy
dello snapshot sorgente non equivale al completamento funzionale della milestone.

## Funzionalità implementate

- Scacchiera React/Chessground con Chess.js autorevole: click, drag, tastiera,
  destinazioni legali, ultima mossa, scacco, coordinate, animazioni, orientamento.
- Dodici SVG classici locali già validati in M0; palette `#EBECD0` / `#779556`.
- Promozione esplicita ai quattro pezzi e annullamento della scelta; SAN/UCI.
- Nuova partita, riavvio, annullamento e ripristino della sessione precedente.
- Cursore storico distinto dall'endpoint della partita; continuazioni alternative
  conservate, pannello SAN selezionabile e finestra per partite lunghe.
- Arrocco, en passant, matto, stallo, materiale insufficiente, reclami per terza
  ripetizione/50 mosse, quinta ripetizione/75 mosse automatiche.
- PGN/FEN con validazione atomica in Worker, intestazioni, commenti, NAG, RAV e
  annotazioni manuali. Esportazione dello studio completo o della partita corrente.
- Layout desktop/mobile, dialoghi con focus gestito, sezioni M2/M3 indisponibili
  dichiarate. Nessuna valutazione, avversario o spiegazione AI simulata.
- Server statico Python locale, isolamento cross-origin e policy risorse locali.
- Audit privacy, gate build/release, hook e wrapper di commit, copia sanitizzata
  e archivio sorgente senza metadati identificativi.

Nessuna dipendenza aggiunta o aggiornata. Restano fissati React/DOM 19.2.3,
TypeScript 5.9.3, Chessground 10.1.1, Chess.js 1.4.0, Vite 7.3.1 e Playwright
1.58.2. Python e i relativi pacchetti mantengono il lock M0. Stockfish resta
19.0.1, configurazione futura 2 thread / Hash 64 MiB; unico LLM `gemma4:12b`.
Nessuna chiamata a Ollama eseguita per M1.

## File creati e modificati

| Area | File o directory |
| --- | --- |
| Direttive e documenti | `AGENTS.md`, `README.md`, `docs/01-architecture.md`, `docs/02-contracts.md`, `docs/03-roadmap.md`, `docs/04-sources.md`, `docs/06-m1-guide.md`, `docs/07-privacy.md` |
| UI e dominio | `apps/web/src/app/`, `apps/web/src/domain/`, `apps/web/src/features/` |
| Entrypoint e build | `apps/web/index.html`, `apps/web/m0.html`, `vite.config.ts`, `tsconfig.json`, `package.json` |
| Server locale | `apps/backend/src/chess_coach/` |
| Privacy | `.gitignore`, `.githooks/pre-commit`, `scripts/privacy/`, adattatore `scripts/m0/privacy.py` |
| Verifica | `scripts/m1/`, `tests/m1/`, `tests/privacy/`, URL del laboratorio in `scripts/m0/browser.mjs` |
| Risultati pubblici | `benchmarks/reports/m1/` |

L’elenco puntuale dei file è in [files.json](files.json).
I lock delle dipendenze e gli SVG validati restano invariati. Cache, dipendenze,
modelli, log completi e screenshot non fanno parte dei sorgenti pubblicabili.

## Test automatici ed E2E

| Verifica | Esito effettivo |
| --- | --- |
| JavaScript/TypeScript M0 + M1 | 99/99 PASS: 65 regressioni M0 e 34 test M1 |
| Python M0, privacy e server | 30/30 PASS: inclusi 8 casi avversi privacy e 2 integrazioni server |
| Typecheck e build con gate prima/dopo | PASS |
| Asset e licenze M0 | PASS, stessi 12 SVG e distribuzione motore verificata |
| Round-trip e salti della partita legale da 600 semimosse | PASS unitario e prova UI reale |
| Suite completa `scripts/m1/browser.mjs` | BLOCKED prima dei casi: avvio Chromium negato dalla sessione |
| Browser integrato, interazioni reali | Verificate separatamente, elenco seguente |

Le prove UI effettive hanno verificato posizione iniziale e ruoli re/donna,
click e drag reali, inversione, SAN, navigazione e variante esportata, PGN con
intestazioni/commenti/NAG/RAV, rifiuto di PGN illegale, caricamento FEN,
sottopromozione a cavallo, dialogo con promozione a torre da tastiera, riavvio,
arrocco, cattura en passant, matto, stallo, soglia 75 e reclamo 50 mosse.
Sono stati verificati modulo annotazioni ed export della freccia iniziale,
importazione del file PGN lungo, 16 righe virtualizzate al termine e ritorno
esatto al FEN finale dopo 20 salti per viewport. Queste prove non equivalgono
all'esecuzione di tutti i casi del runner Playwright.

Verifica visiva reale a 1400×1050 e 390×844: caselle chiare/verdi, pezzi pieni e
uniformi, leggibilità, orientamento, pannelli e dialoghi. Il gradiente calcolato
contiene RGB (235,236,208) e (119,149,86). Dopo la correzione, larghezza mobile
della pagina e scrollWidth sono entrambe 390 px. Nessun errore nella console
rilevata; diagnostica di sessione: 0 errori JS, 0 risorse fuori origine osservate.
Non sono stati verificati dispositivi touch fisici o tutti i browser supportabili.

## Benchmark effettivi

Tempi in ms, mediana ordinaria e p95 nearest-rank. Ogni viewport ha cinque
caricamenti; la cache non è stata svuotata. Il primo frame è misurato dal
navigation start al rAF successivo al mount. Input significa pointerup/keydown
→ prossimo rAF; aggiornamento significa inizio handler → prossimo rAF.
Non è una misura del ritardo fisico del display. Dati in `measurements.json`.

| Viewport / metrica | n | Mediana | p95 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop, caricamento | 5 | 34.735 | 72.095 | 33.565 | 72.095 |
| Desktop, input→frame | 70 | 2.980 | 8.910 | 1.920 | 9.015 |
| Desktop, mossa→frame | 10 | 3.680 | 7.365 | 3.215 | 7.365 |
| Desktop, navigazione breve | 60 | 2.863 | 8.920 | 1.925 | 9.040 |
| Mobile, caricamento | 5 | 30.575 | 41.520 | 28.185 | 41.520 |
| Mobile, input→frame | 60 | 2.892 | 3.750 | 1.995 | 4.275 |
| Mobile, mossa→frame | 10 | 3.458 | 4.085 | 2.640 | 4.085 |
| Mobile, navigazione breve | 50 | 2.812 | 3.435 | 1.975 | 3.760 |
| Desktop, salto 600 semimosse→frame | 20 | 8.807 | 10.345 | 4.985 | 11.490 |
| Mobile, salto 600 semimosse→frame | 20 | 8.207 | 9.475 | 3.690 | 9.630 |

Il benchmark di dominio separato misura importazione, esportazione e navigazione
Node senza browser. I risultati sono nel JSON allegato al report; non vanno
usati come tempi dell'interfaccia. Il confronto numerico con M0 non sarebbe
metodologicamente valido: M0 misura motori, M1 lo studio. Non sono stati
rieseguiti i benchmark pesanti Gemma/Stockfish per modifiche che non li integrano.

## Privacy e storico

Audit di file pubblicabili, index, build e source map: PASS. Test avversi:
staged diverso dal working tree, file non tracciati, source map con percorso,
contenuti storici e oggetti irraggiungibili, identità prospettica, file di sistema,
binari sconosciuti e archivi con metadati o contenuti vietati.

Lo storico originale conserva due commit con metadati identificativi e un
contenuto storico ambientale in `docs/00-environment.md`. Anche ramo, reflog e
configurazione locale vengono controllati senza divulgarne i valori. Il
repository originale viene preservato: nessuna riscrittura, cancellazione,
modifica globale Git, modifica remoto o push.

La procedura `scripts/privacy/sanitize.py` crea una copia nuova con un commit,
autore/email neutri, data convenzionale, hook configurato localmente e nessun
remoto. L'esito verificato è riportato in `privacy.json`. Il sorgente esportato
ha metadati gzip/tar neutralizzati ed è nuovamente ispezionato. L'autorizzazione
a pubblicare o riscrivere l'originale non viene presunta.

## Problemi corretti e limiti residui

Corretti: conservazione dell'en passant standard e del contesto, precedenza del
matto, differenza tra reclamo e patta automatica, isolamento dei rami, export
senza mutazione dello stato, commenti con graffe da punto e virgola, conservazione
della FEN radice con storico ignoto, annotazioni sulla radice PGN, etichette dei
lati dopo inversione e overflow mobile delle coordinate. La formattazione dei
sorgenti non ha modificato i byte della build verificata.

Un avviso di deprecazione transitorio nella dipendenza del test client Python
non impedisce i test; nessuna versione è stata aggiornata arbitrariamente.
Un falso positivo sulle sequenze interne di un asset motore ha portato a usare
confini di parola per le identità testuali, mantenendo i controlli sui percorsi.

Limiti espliciti: copertura conservativa del materiale insufficiente, non ogni
posizione morta possibile; FEN senza prova completa di raggiungibilità storica;
limiti PGN descritti nella guida; sessione in memoria; browser/touch e matrice
Playwright ancora da completare. Nessuna regressione bloccante è emersa nei test
M0 rieseguiti; la regressione motore completa nel browser non è stata rieseguita.

Restano aperti da M0 possibile troncamento del contesto Gemma, rilascio GPU dopo
cancellazione non dimostrato e compatibilità di browser non verificati.
Nessun intervento manuale richiesto al proprietario. Per completare la matrice
E2E occorre una sessione autorizzata ad avviare il browser; l'elevazione richiesta
è stata rifiutata automaticamente dalla policy della sessione. Non sono state
aggirate le protezioni.

## Criteri di accettazione

| # | Criterio | Stato |
| --- | --- | --- |
| 1 | Scacchiera realmente funzionante | PASS, browser integrato |
| 2 | Palette esatta | PASS, stile calcolato e verifica visiva |
| 3 | SVG pieni e conformi | PASS, asset M0 e rendering reale |
| 4 | Validazione mosse | PASS, Chess.js e test atomici |
| 5 | Regole speciali e patte richieste | PASS nel corpus; limite posizioni morte dichiarato |
| 6 | Navigazione preserva lo stato | PASS, incluso storico lungo |
| 7 | Continuazioni coerenti | PASS, albero e round-trip |
| 8 | Import/export PGN | PASS, unitari e Worker/UI |
| 9 | Import/export FEN | PASS, sei campi e validazione |
| 10 | Responsive | PASS ai due viewport verificati |
| 11 | Risorse locali | PASS, asset verificati e policy origine |
| 12 | Unitari, integrazione ed E2E tutti superati | PARTIAL: unitari/integrazione PASS, matrice automatica browser BLOCKED |
| 13 | Build senza errori | PASS |
| 14 | Verifica visiva reale | PASS |
| 15 | Prestazioni misurate | PASS, campioni e metodo riportati |
| 16 | Assenza regressioni bloccanti M0 | PASS nei test eseguiti; benchmark motore completo non ripetuto |
| 17 | Direttive permanenti | PASS, AGENTS.md |
| 18 | Privacy file e artefatti | PASS, audit automatico |
| 19 | Storico sanitizzato o pubblicazione bloccata | PASS condizionato: originale BLOCCATO, copia distinta verificata |
| 20 | Documentazione aggiornata | PASS |

**Titolo commit consigliato:** `feat: add local chess study with privacy gates`

M2 non avviata. M1 richiede ancora la chiusura del criterio 12 per dichiarare PASS.
