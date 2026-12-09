# Ambiente di sviluppo

La documentazione pubblica descrive requisiti software, configurazione
riproducibile e risultati aggregati. Non contiene percorsi personali,
informazioni sul dispositivo, sistema operativo utilizzato, nomi utente,
hostname, identificativi hardware, timestamp o metadati di sessione.

## Toolchain verificata

| Componente | Versione |
| --- | --- |
| Node.js | 24.24.0 |
| npm | 11.21.3 |
| Python | 3.14.7 |
| FastAPI | 0.128.0 |
| Pydantic | 2.12.5 |
| httpx | 0.28.1 |
| python-chess, pacchetto chess | 1.11.2 |
| jsonschema | 4.26.0 |
| pytest | 9.0.2 |

Le dipendenze JavaScript sono fissate nel manifest e nel lock npm; il lock
Python include dipendenze transitive e hash. SQLite usa il modulo standard
Python. Nessuna installazione globale è richiesta.

## Modello locale

Il solo modello consentito è gemma4:12b. Il setup non esegue pull automatici,
non sostituisce il tag e non utilizza cloud. La validazione controlla i file
esistenti e poi esegue richieste vere al servizio locale quando accessibile.
La presenza dei file non viene presentata come prova di inferenza riuscita.

## Privacy della diagnostica

Le informazioni necessarie al confronto tecnico completo restano nei dati locali
ignorati da Git. L'esportatore pubblico usa un elenco chiuso di campi aggregati.
Non copia log, screenshot, inventario del dispositivo, risposte del sistema,
variabili d'ambiente o metadati delle connessioni.

L'audit controlla i file destinati alla pubblicazione e segnala separatamente
la cronologia Git. Correggere il contenuto attuale non elimina i dati dei commit
precedenti. I comandi operativi e lo stato delle verifiche sono nella guida M0.
