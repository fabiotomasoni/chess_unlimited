# Verifiche autonome e consolidamento M1.1

Il percorso locale resta quello primario; la CI è opzionale. Nessuna inferenza,
servizio a pagamento o modifica alle impostazioni di sicurezza è necessaria.
Il solo modello linguistico previsto rimane `gemma4:12b`; M2 è ora implementata; vedere `09-m2-engine.md`.

## Livelli distinti di evidenza

| Livello | Strumento e comportamento | Cosa dimostra |
| --- | --- | --- |
| Unità e integrazione server | Node e pytest | Regole, stato, contratti, privacy e server locale |
| Integrazione DOM in browser reale | `/m1-validation.html` | App React reale, Worker, rendering e interazioni sintetiche supportate |
| Input browser | Playwright oppure browser gestito autorizzato | Eventi di input del browser su UI reale |
| Visuale | Screenshot del contenuto e osservazione reale | Leggibilità, disposizione, palette e pezzi |
| CI predisposta | `.github/workflows/validate.yml` | Soltanto un protocollo futuro; nessuna prova di esecuzione finché non termina |

Un test DOM non viene promosso a E2E. Chessground 10.1.1 controlla `isTrusted`
nel percorso drag/touch; `trustAllEvents` resta disattivato. Non si modificano
queste protezioni per far passare eventi sintetici. Le relative prove sono
BLOCKED quando il browser gestito non offre un canale di input touch attendibile.
Le promozioni DOM usano la normale interazione tastiera prevista nell'applicazione.

## Procedura riproducibile

Con le versioni fissate e le dipendenze locali preparate:

```sh
python3 scripts/m1/run.py
node scripts/m1/browser-preflight.mjs
python3 scripts/m1/run.py --browser
node scripts/m1/domain-bench.ts
python3 scripts/m1/verify-sanitized.py
```

Il runner prepara asset e licenze, esegue build/typecheck e poi i test. L'ordine
è necessario anche in un checkout nuovo, senza `dist` o asset generati.
Con `--browser` avvia e termina esclusivamente il proprio server. I risultati
BLOCKED sono distinti dai FAIL e causano un esito non positivo. I percorsi di
cache del runtime restano privati; non finiscono nei report pubblici.

Il preflight avvia soltanto il browser con una pagina locale in memoria.
Un diniego IPC precede i test dell'app e non prova un difetto della scacchiera.
`--full` consente di verificare la distribuzione Chromium completa già installata;
non è una richiesta di elevazione e non modifica alcuna protezione.
Non ripetere una richiesta di autorizzazione definitivamente negata.

Se l'avvio CLI è negato, l'agente utilizza un browser gestito già autorizzato.
Può aprire il server locale e la fixture DOM, premere «Esegui verifiche DOM» e
leggere `#validation-results`. La fixture usa la stessa App e lo stesso dominio,
non repliche dei componenti o risultati predefiniti. Le verifiche comprendono
Worker reali, PGN/FEN, varianti, quattro promozioni, input non validi, annotazioni,
terminali, stabilità del DOM durante la digitazione e 20 cicli di montaggio,
esportazione e distruzione. Riporta separatamente PASS, FAIL e BLOCKED.

La fixture verifica listener globali effettivi, Worker e URL Blob ancora attivi
dopo ciascun ciclo. Non è un profiler dell'heap né una dimostrazione di assenza
di ogni possibile memory leak. Il risultato visualizzato non va alterato o
sostituito per ottenere PASS. Il viewport mobile si verifica con un controllo
reale delle dimensioni; non equivale a emulazione di un dispositivo touch.

Il browser gestito può fornire input mouse/tastiera e screenshot. Non si inventano
metodi touch/CDP non esposti. Eventuali sessioni browser preesistenti si usano
soltanto attraverso canali già autorizzati; niente scansione di porte o attivazione
della remote automation. Un driver installato che non risponde non è un PASS.

## Copia sanitizzata

`verify-sanitized.py` crea un checkout nuovo con storico neutro preservando
l'originale. Installa `node_modules` tramite `npm ci --offline`, con integrità
del lock; crea un venv distinto e installa i pacchetti Python con hash obbligatori.
Riutilizza i byte delle cache npm/pip locali. La wheelhouse privata viene ricavata
da wheel e archivi sorgente già presenti; non vengono modificati i contenuti.
Le dipendenze di build disponibili nella cache restano private e nessun download
viene tentato. Una cache incompleta provoca FAIL esplicito, non un'installazione
silenziosa senza controlli.

Dalla copia vengono realmente eseguiti asset, licenze, build, Node, pytest e
audit strict; si confrontano sorgenti e byte della build con l'originale.
Non bastano una copia dei report o un collegamento ai `node_modules` originali.
Le dipendenze installate e il venv restano ignorati e non sono distribuibili.
Rigenerare la copia dopo ulteriori modifiche ai file pubblicabili.

## CI opzionale e criteri di chiusura

Il workflow usa versioni Node/Python dai file del progetto e azioni upstream
fissate a commit, con permessi di sola lettura e senza credenziali persistenti.
Installa il browser ufficiale del Playwright fissato e i prerequisiti del runner;
non carica screenshot, cache o log grezzi come artefatti. Non richiede un account
o un servizio cloud per il normale funzionamento dell'applicazione.
La configurazione del runner CI è generica e non descrive l'ambiente del proprietario.
Il workflow predisposto non è stato eseguito da questa sessione.

M1 diventa PASS soltanto quando tutta la matrice E2E obbligatoria ha prove reali
PASS, inclusi touch ed emulazione mobile. Implementazione funzionale, validazione
E2E e pubblicabilità restano tre giudizi separati. La pubblicazione dell'originale
resta bloccata finché il suo storico non supera l'audit; la copia ha un giudizio
separato. M2 è stata autorizzata conservando questo debito; M3 richiede approvazione.

## Estensione M2

```sh
python3 scripts/m2/run.py
python3 scripts/m2/run.py --browser
python3 scripts/m1/verify-sanitized.py --milestone m2
```

Il runner M2 prepara asset, verifica licenze, esegue tutti i test M0/M1/M2 e
privacy. La build precede i test server, anche nel checkout nuovo. `--browser` avvia e termina il proprio server; `--base`
consente un server locale esplicitamente fornito. Non tenta elevazioni e non
cambia protezioni. I log restano nella cache esclusa dalla pubblicazione.
Il workflow CI comprende entrambe le matrici M1 e M2, ma non è stato eseguito.
Il runner M2 include touch attendibile in un contesto mobile con verifica
congiunta della FEN, della PV corrispondente e dell'overflow orizzontale.
Il preflight della sessione di recupero ha confermato il blocco IPC di
Chromium. Anche il bind del server locale è stato negato.

Fallback autorizzato nel browser gestito:

- `/m2-validation.html`: UCI/Worker Stockfish reali, 180 ricerche, inizializzazioni,
  cancellazione, preemption, cache e prediction. Nessun input scacchiera simulato.
- `/m2-app-validation.html`: stessa App React e motore reale, controlli DOM
  sintetici per mosse, modalità, cronologia, preview e cicli di distruzione.
- `/m2-results.html`: esportazione locale JSON delle misure lette dalle fixture;
  nessun upload, telemetria o salvataggio remoto.
- `/?m1-metrics`: metriche anonime della UI, senza inventario del dispositivo.

Il benchmark completo usa cinque campioni per combinazione: thread 1/2, MultiPV
1/3/5, budget 200/700 ms e tre posizioni (apertura, mediogioco, finale). Ogni
campione parte con una nuova sessione UCI e Hash azzerata; non vengono svuotate
cache HTTP o cache di compilazione WASM. p95 è nearest rank e con cinque campioni
coincide con il massimo. Non aggregare i p95 di gruppi diversi come p95 globale.

Conservare soltanto misure anonimizzate e auditabili. Memoria heap/GPU e touch
attendibile mancanti restano non misurati. I test sintetici usano API di input
del DOM e requestAnimationFrame: non sono la latenza del touchscreen fisico.

## Stato M3

Il runner M3 esegue regressioni M0–M3, build e privacy. Le prove HTTP di
integrazione ASGI separano trasporti simulati e Ollama reale. Preflight Chromium
e bind loopback hanno confermato i blocchi della matrice completa.

## Verifiche M4

`scripts/m4/run.py` include regressioni e corpus. `scripts/m4/bench.ts`
esegue Stockfish WASM UCI senza browser. `scripts/m4/sqlite_bench.py`
misura transazioni locali con input sintetico. Il runner browser M4
rimane distinto e il preflight bloccato non vale come prova E2E.

## Verifiche M5

Il runner M5 include i corpus precedenti e tutte le prove didattiche.
Il test del catalogo ricontrolla soluzioni e varianti. CLI, ASGI e browser
restano livelli distinti. Il preflight bloccato lascia aperto il runner reale.

## M6

`python scripts/m6/run.py --independent` esegue il blocco offline e si usa
per la parità della copia. La modalità completa tenta anche launcher e runner
browser e conserva lo stato dei gate da verificare. Il browser gestito è una
prova distinta. `scripts/m6/python_audit.py` consulta soltanto nomi e versioni
pubbliche dei pacchetti del lock Python. `npm audit` verifica il grafo npm. Il flag
`--advisories` include entrambi nel comando unificato.
