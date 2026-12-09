# Verifica dell'ambiente

Rilevazione: **9 dicembre 2026**, ambiente di lavoro del progetto
`/Users/fabio/Progetti/chess_unlimited`.

## Evidenze raccolte

| Componente | Evidenza | Conseguenza |
| --- | --- | --- |
| Repository | Directory inizialmente vuota salvo Git; nessun commit; branch `main`, remoto `origin` configurato | Nessun codice preesistente da migrare; sincronizzazione remota non verificata |
| Sistema | macOS 27.2.1, ARM64 | Sviluppo locale su Apple Silicon |
| CPU | 10 processori logici rilevati con `os.cpu_count()` | Il numero di thread effettivo va scelto tramite benchmark |
| RAM e modello CPU | Lettura `sysctl` negata dai permessi di sessione | Nessuna stima affidabile delle risorse disponibili |
| Node.js / npm / pnpm | Non trovati nel PATH; Node assente anche nei tre percorsi standard controllati | Toolchain frontend da predisporre; non si afferma l'assenza in ogni percorso possibile |
| Runtime integrato nell'app | Ricerca runtime tramite integrazione dell'ambiente fallita | Nessun Node alternativo verificato |
| Python | `/opt/homebrew/bin/python3`, versione 3.14.7 | Runtime disponibile; compatibilità delle dipendenze ancora da provare |
| SQLite | Modulo standard Python disponibile, SQLite 3.53.4 | Non serve un server database separato |
| Git | 2.55.0 | Disponibile |
| Ollama CLI | `/usr/local/bin/ollama`, client 0.40.19 | Client installato |
| Ollama servizio | CLI segnala connessione non riuscita; GET a `127.0.0.1:11434/api/tags` fallisce con `Operation not permitted` | Stato del servizio e inferenza non verificabili da questa sessione; non prova che il servizio sia spento |
| `gemma4:12b` su disco | Manifest esatto presente; 740 blob referenziati presenti, nessuna dimensione divergente | Artefatti locali presenti; non ancora prova di caricamento o integrità crittografica completa |
| Stockfish nativo | Comando non trovato nel PATH | Non è un blocco per la soluzione WASM; nessuna build WASM ancora acquisita |
| Docker | CLI 29.9.2 | Non richiesto; daemon non verificato |

Il manifest del tag esatto è stato letto nella directory dei modelli Ollama
predefinita o configurata. SHA-256 del manifest:
`c6c61e74c905ac3a15f209c421dddf59444e2b28a10f25e8012a3d222e67c6e1`.
Dimensione complessiva dichiarata dei 740 blob unici: **7.714.247.731 byte**.
Il controllo ha confrontato esistenza e dimensione dei file, senza leggere e
ricalcolare gli hash dei pesi. Lo spazio occupato dai pesi non misura la RAM
necessaria per eseguire il modello.

Il catalogo ufficiale conferma il nome `gemma4:12b` [S1]. Il modello configurato
resterà esattamente questo: nessuna sostituzione con `latest`, varianti MLX,
modelli più piccoli o tag cloud. Il digest locale va registrato nel preflight,
perché lo stesso tag può essere aggiornato.

## Preflight da completare in M0

1. Predisporre una versione Node LTS compatibile con le release scelte di Vite e
   Chessground; registrare versione esatta e lockfile. Non scegliere le versioni
   dei pacchetti prima della verifica incrociata degli `engines`.
2. Creare un ambiente virtuale Python isolato. Provare FastAPI, Pydantic,
   `httpx` e il pacchetto `chess` su Python 3.14; in caso di incompatibilità
   documentare e fissare una versione Python supportata prima di procedere.
3. Da un ambiente con accesso al loopback, controllare `ollama list`,
   `ollama show gemma4:12b`, `GET /api/version`, `GET /api/tags` e
   `POST /api/show` con `{"model":"gemma4:12b"}`.
4. Eseguire una richiesta breve a `POST /api/chat` con il tag esatto e uno schema
   JSON minimo. Verificare anche streaming, risposta interrotta e caricamento a
   freddo. Registrare versione server, digest, opzioni e metriche. Non effettuare
   automaticamente un nuovo download se i file sono già presenti.
5. Misurare RAM disponibile e picco durante inferenza e Stockfish concorrenti;
   iniziare con contesto ridotto, non con il massimo dichiarato dal modello.
6. Acquisire una build Stockfish WASM da sorgente identificabile, verificare
   licenza, hash, rete NNUE e handshake UCI nel browser. Provare single thread e
   isolamento per il multithreading prima di selezionare il profilo predefinito.
7. Provare Chrome, Firefox e Safari nelle versioni realmente disponibili;
   dichiarare il supporto sulla base dei risultati, includendo i dispositivi mobili.

Sono verifiche di avvio, non risultati già ottenuti. Il divieto di rete della
sessione non è un difetto accertato di Ollama. Non è stato richiesto di aggirarlo,
né sono stati modificati permessi o configurazioni del computer.

## Esito della fase

La progettazione può procedere. L'avvio dell'applicazione e la qualità delle
spiegazioni locali restano subordinati ai controlli M0. Non sono disponibili
misurazioni di latenza, memoria, throughput o precisione didattica del prodotto.

Riferimenti: [fonti S1–S9](04-sources.md).
