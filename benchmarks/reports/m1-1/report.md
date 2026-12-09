# M1.1 — Consolidamento e validazione

| Giudizio | Esito |
| --- | --- |
| Implementazione funzionale, entro il perimetro documentato | **PASS** |
| Validazione E2E obbligatoria completa | **PARTIAL** |
| Pubblicabilità privacy del repository originale | **BLOCCATA** |
| Copia sanitizzata: privacy, build e test deterministici | **PASS** |
| Esito aggiornato M1 | **PARTIAL** |
| Avvio M2 | **Non raccomandato finché non è chiusa la matrice E2E; non avviato** |

## 1. Causa del blocco precedente

Chromium headless non arriva a caricare l'applicazione: il processo viene fermato
nel rendezvous IPC con un diniego di permesso. È un problema di avvio del browser,
non un test della scacchiera fallito. Anche il probe della distribuzione Chromium
completa installata non ha prodotto una sessione utilizzabile; non se ne attribuisce
una causa più specifica senza diagnostica sufficiente.

La richiesta di elevazione era stata rifiutata automaticamente dalla policy della
sessione durante M1. M1.1 non l'ha ripetuta, non ha cambiato impostazioni di
sicurezza e non ha abilitato remote automation o porte di debug.

Prima di M1.1 erano realmente passati 99 test JavaScript e 30 Python, build,
asset e licenze. La precedente matrice Playwright era bloccata prima del primo
caso. Le prove nel browser integrato erano distinte e documentate nel report M1.

## 2. Alternative valutate e implementate

| Alternativa | Esito effettivo |
| --- | --- |
| Chromium headless installato, prova minima locale | BLOCKED, diniego IPC prima del caricamento app |
| Distribuzione Chromium completa già installata | Nessuna sessione utilizzabile |
| Altri runtime Playwright nelle cache alternative | Nessuno disponibile |
| Driver nativo alternativo, protocollo MCP | Uscita immediata senza risposta; causa ulteriore non determinata; nessuna modifica alle impostazioni |
| Browser gestito autorizzato | Utilizzato per input reali, DOM, screenshot e benchmark |
| Integrazione DOM con la stessa App in browser reale | Implementata ed eseguita nei due viewport |
| Workflow CI opzionale riproducibile | Predisposto; **non eseguito**, non considerato PASS |

Il fallback è `/m1-validation.html`: monta gli stessi componenti e usa gli stessi
Worker dell'applicazione. Non ci sono dati o esiti predefiniti. Gli eventi
sintetici restano esplicitamente classificati come integrazione DOM.

Chessground 10.1.1 rifiuta l'inizio di drag/touch quando `isTrusted` è falso.
Le prime prove DOM hanno rilevato questo comportamento. È stato mantenuto:
`trustAllEvents` non è stato abilitato. Non si maschera un input sintetico come
attendibile. Le promozioni DOM passano attraverso il normale percorso tastiera;
i gesti mouse/touch sintetici rimangono BLOCKED. I test Playwright originali
con input browser restano presenti e sono stati ampliati, non indeboliti.

## 3. Risultati e matrice delle verifiche

| Prova | Risultato |
| --- | --- |
| JavaScript M0 + M1/M1.1 | **102/102 PASS**, rispetto ai 99 precedenti |
| Python M0 + server + privacy | **31/31 PASS**, rispetto ai 30 precedenti |
| TypeScript e build con gate privacy | **PASS** |
| Asset locali e licenze | **PASS**, dodici SVG e manifest upstream invariati |
| DOM desktop 1400×1050 | **18 PASS, 3 BLOCKED, 0 FAIL**, 0 errori JS |
| DOM mobile 390×844 | **18 PASS, 3 BLOCKED, 0 FAIL**, 0 errori JS |
| Cicli di vita DOM | **20 cicli per viewport**, 40 nella verifica finale |
| Copia: installazioni offline separate, build e test | **PASS** |
| Parità sorgenti e byte della build fra originale e copia | **PASS** |
| E2E gestito, prova prolungata | **60 round-trip PASS**, stato verificato a ogni ciclo, una sola tavola finale |
| CLI E2E completa | **BLOCKED** prima dei casi |

I 18 casi DOM superati per viewport verificano palette e SVG locali, orientamento,
quattro promozioni e annullamento, navigazione/varianti e round-trip, intestazioni,
commenti/NAG, input PGN e FEN non validi senza perdita dello studio, FEN completo,
annotazioni iniziali, terminali, responsive, DOM della tavola stabile durante
la digitazione, cicli Worker/export/distruzione e assenza di errori o risorse
fuori origine. L'elenco completo osservato è in `browser.json`.

| Ambito E2E richiesto | Evidenza disponibile / residuo |
| --- | --- |
| Click | Input nativo su viewport mobile: e2–e4 applicata e FEN verificato |
| Drag | Input nativo desktop: g1–f3 applicata e FEN/SAN verificati; drag mobile non validato |
| Touch | BLOCKED per input attendibile; gli eventi DOM sono rifiutati correttamente |
| Emulazione mobile | Viewport e layout reali verificati; touch/device emulation completa BLOCKED |
| Promozioni | Quattro scelte PASS anche tramite input browser; annullamento PASS DOM |
| Inversione | Verificata con input browser e DOM, colori/lati coerenti |
| Storico e varianti | PASS anche con input browser: endpoint, undo, ramo e round-trip |
| Annotazioni, PGN e FEN | PASS DOM e input browser con Worker reale; runner CLI separato |
| Input non validi e terminali | PASS anche con input browser; inclusi arrocco, en passant e reclamo per ripetizione |
| Responsive | PASS ai due viewport, nessun overflow finale |
| Errori JS e rete esterna | 0 errori e 0 risorse fuori origine osservate; policy locale invariata |
| Sessioni prolungate | PASS per i 40 cicli DOM e per 60 round-trip con input browser gestito |

La prova prolungata è stata eseguita in quattro blocchi da 15 round-trip, con
verifica del FEN a ogni ciclo: una sola scacchiera finale, 0 errori JS e
0 risorse fuori origine osservate. I contatori diagnostici registrano 127 frame
di mossa e 537 frame di input nell’intera sessione, inclusi i casi precedenti.

La validazione E2E resta PARTIAL per touch attendibile, emulazione mobile completa,
drag mobile e intera matrice CLI non eseguita. La sola
preparazione del workflow non cambia questo giudizio.

## 4. Audit visivo e difetti corretti

Osservata la scacchiera renderizzata nei viewport desktop e mobile: pezzi classici
pieni con Bianchi chiari e Neri scuri, nessun Unicode al posto degli SVG, disposizione
re/donna corretta e orientamento coerente. Il gradiente calcolato contiene
RGB (235,236,208) e (119,149,86), equivalenti a `#EBECD0` e `#779556`. Gli SVG
sono decodificabili e provengono solo dall'origine locale. Il design approvato
non è stato modificato.

Le animazioni restano configurate a 150 ms, con rispetto di reduced motion.
Le interazioni native osservate non mostrano difetti evidenti; non viene dichiarata
una prova completa del frame pacing delle animazioni su dispositivi touch.

Difetti corretti durante il consolidamento:

- Riferimenti a oggetti annidati modificabili dall'esterno: nodi, forme, mosse,
  collezioni e stato in cache sono ora immutabili anche a runtime.
- Identità incompleta rispetto ai contratti futuri: aggiunti sessione opaca,
  nodo e `game_id: null`, mantenendo l'hash approvato e la cattura prima dell'await.
- Listener diagnostici con vita di modulo: ora installazione e rimozione seguono
  React; cancellati i frame ancora pendenti allo smontaggio.
- Aggiornamenti inutili della tavola durante la digitazione: callback stabili
  e componente memorizzato; test DOM conferma zero mutazioni della tavola.
- Focus del download PGN: il link entra nel ciclo Tab del dialogo; verificato
  anche con input tastiera del browser.
- Primo avvio di un checkout vuoto: corretto l'ordine asset → build → test server.
- Overflow della sola pagina di test causato dal JSON non spezzato: corretto
  il wrapping della fixture; nessuna variazione al layout di prodotto.
- Test en passant: sostituita una sottostringa FEN incompleta con le verifiche
  del pedone bianco in d6 e della rimozione in d5, mantenendo il pedone avversario
  in a6. Il difetto era nell’asserzione, non nella cattura effettiva.
- Audit dello snapshot senza Git: include anche i workflow CI; regressione aggiunta.

Lo stato autorevole resta unico in GameSession/Chess.js. Chessground visualizza
il FEN e le destinazioni validate. Posizione vista ed endpoint restano distinti;
checkpoint e contatori di ripetizione conservano la storia di ramo. La
sottoscrizione si rimuove in modo idempotente. Il test di ciclo misura listener
globali, Worker e URL Blob che rimangono attivi dopo lo smontaggio: nessuna crescita
osservata nei cicli finali. Non è una prova universale dell'assenza di memory leak
né una misura dell'heap o della GPU.

## 5. Benchmark pertinenti

Tempi in ms, p95 nearest-rank, cinque caricamenti per viewport. Cache non svuotate.
Primo frame: navigation start → rAF successivo al mount; input: pointerup/keydown
→ rAF; aggiornamento: inizio handler → rAF. Il ritardo fisico del display non è
misurato. Campioni completi aggregati e benchmark di dominio in `measurements.json`.

| Viewport / metrica | n | Mediana | p95 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop, caricamento | 5 | 37.485 | 40.495 | 34.540 | 40.495 |
| Desktop, input→frame | 60 | 6.265 | 7.940 | 3.150 | 8.400 |
| Desktop, mossa→frame | 10 | 4.238 | 4.605 | 3.780 | 4.605 |
| Desktop, navigazione breve | 50 | 6.543 | 8.045 | 3.170 | 8.415 |
| Mobile, caricamento | 5 | 34.475 | 35.675 | 34.005 | 35.675 |
| Mobile, input→frame | 60 | 4.900 | 7.830 | 2.870 | 8.555 |
| Mobile, mossa→frame | 10 | 4.375 | 4.695 | 4.290 | 4.695 |
| Mobile, navigazione breve | 50 | 5.743 | 8.470 | 2.900 | 8.600 |
| Node, import 600 semimosse | 5 | 33.105 | 35.917 | 32.659 | 35.917 |
| Node, export 600 semimosse | 5 | 0.413 | 0.505 | 0.339 | 0.505 |
| Node, salto 600 semimosse | 100 | 0.584 | 1.284 | 0.008 | 1.422 |

Confronto con M1: il p95 mossa desktop passa da 7.365 a 4.605 ms; quello mobile
passa da 4.085 a 4.695 ms. Il p95 navigazione mobile sale da 3.435 a 8.470 ms:
è un aumento osservato e non viene nascosto. Il p95 desktop passa da 8.920 a
8.045 ms. Le sessioni non sono una prova controllata di causalità: non si attribuiscono
le differenze a una singola modifica. I valori rilevati restano sotto l'obiettivo
progettuale di 100 ms, senza garanzie per browser/dispositivi non verificati.
Nessun benchmark Stockfish/Gemma è stato ripetuto e nessuna inferenza è stata avviata.

## 6. Copia Git sanitizzata e privacy

La copia viene costruita da tutti i file pubblicabili correnti, mantenendo M0,
M1, test, documentazione, manifest e attribuzioni. Ha uno storico integralmente neutro
(snapshot e aggiornamento del report), con identità neutra e data convenzionale,
nessun remoto e nessun oggetto
storico personale recuperabile secondo l'audit completo.

La verifica non riusa i `node_modules` dell'originale: esegue `npm ci --offline`
in una directory distinta. Crea inoltre un venv distinto, ricava wheel e sorgenti
dalle cache locali e installa Python con `--require-hashes`, senza rete. È stato
necessario includere anche l'archivio sorgente del pacchetto chess, perché la
cache non conteneva una wheel direttamente utilizzabile con il lock. La prima
installazione incompleta è fallita esplicitamente; l'estensione alla cache dei
sorgenti ha risolto il problema mantenendo il controllo degli hash.

Dalla copia sono eseguiti realmente asset, licenze, build, 102 test Node e 31 test
Python. I sorgenti coincidono e i byte della build sono uguali all'originale.
Il contenuto Git tracciato non viene modificato dall'installazione e dai test.
L'audit finale della copia è PASS. I risultati sono in `sanitized.json`.

L'audit originale rileva ora cinque commit con metadati identificativi; i valori
non sono riprodotti. Permane il contenuto storico ambientale già noto. La
pubblicazione dell'originale resta BLOCCATA. Sono controllati anche index,
untracked pubblicabili, oggetti irraggiungibili, riferimenti, reflog, metadati,
build, source map e archivi. Il report dell'audit non espone identità o percorsi
sensibili. L'archivio sorgente ha metadati gzip/tar neutralizzati.

Nessuno storico originale riscritto o cancellato, nessun force push, modifica
remota, identità globale modificata o push pubblico. Cache, dipendenze installate,
log grezzi e screenshot personali non vengono distribuiti.

L’elenco dei file creati e modificati è in [files.json](files.json).

## 7. Riproducibilità, limiti e decisione

Le istruzioni sono in `docs/08-validation.md`. Sono aggiunti preflight del browser,
fixture DOM con risultati espliciti, verifica indipendente della copia e workflow
CI opzionale con azioni fissate a commit. Il workflow non è stato eseguito; la
normale applicazione resta locale e gratuita. Nessuna dipendenza runtime cambiata.

Restano invariati i limiti documentati M1 (incluso riconoscimento conservativo
del materiale insufficiente) e i rischi M0: budget/troncamento del contesto Gemma,
rilascio GPU dopo cancellazione non dimostrato e compatibilità di browser non
verificati. Configurazione futura Stockfish: 2 thread, Hash 64 MiB; unico LLM
previsto `gemma4:12b`. Nessuna integrazione M2 anticipata.

**Conclusione: M1 PARTIAL.** L'implementazione funzionale consolidata è PASS;
la validazione E2E resta PARTIAL. La copia è idonea sul piano privacy/build,
mentre lo storico originale è non pubblicabile. Non si raccomanda di avviare M2
prima delle prove E2E mancanti. Non è richiesto al proprietario di eseguire comandi.

Titoli Conventional Commits consigliati:

- `fix: harden chess session state and board lifecycle`
- `test: add reproducible browser validation and sanitized checkout checks`
- `docs: record M1 consolidation results and remaining E2E blockers`
