# Verifiche autonome e consolidamento M1.1

Il percorso locale resta quello primario; la CI è opzionale. Nessuna inferenza,
servizio a pagamento o modifica alle impostazioni di sicurezza è necessaria.
Il solo modello linguistico previsto rimane `gemma4:12b`; M2 non è implementata.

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
separato. Non si avvia M2 senza approvazione.
