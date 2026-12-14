# Privacy e pubblicazione

Le direttive permanenti P0 sono in `AGENTS.md`. L'audit non stampa valori
sensibili, identità, percorsi locali, hash dei commit originali o nomi privati
dei riferimenti. Identifica categorie e riferimenti neutri; i file problematici
sono indicati solo quando il loro nome è sicuro.

## Controlli automatici

```sh
python3 scripts/privacy/audit.py
python3 scripts/privacy/audit.py --strict
python3 scripts/privacy/audit.py --export
python3 scripts/privacy/sanitize.py
python3 scripts/privacy/commit.py -m "feat: add local chess study"
```

Il controllo ordinario consente lo sviluppo con storico bloccato, ma fallisce
per problemi nei file pubblicabili. `--strict` blocca anche lo storico; il wrapper
di commit aggiunge identità e date neutre limitate al comando. L'hook
`.githooks/pre-commit` verifica albero, index e identità del commit. Nella copia
sanitizzata `core.hooksPath` è configurato localmente. Il repository originale
non viene riconfigurato né riscritto automaticamente; usare il wrapper che
forza l'hook anche quando la configurazione originale non è scrivibile.

Prebuild e postbuild eseguono il controllo file/artefatti; il gate di release
`npm run privacy:release` richiede anche lo storico pulito. Questi gate non
sono sostituibili dal solo `.gitignore`. Come tutti gli hook locali possono
essere aggirati intenzionalmente: la verifica strict resta obbligatoria sullo
snapshot effettivamente destinato alla pubblicazione.

Sono analizzati file tracciati, index separato dal working tree, file non
tracciati potenzialmente pubblicabili, documentazione, lockfile, report, tutti
gli oggetti Git conservati (compresi gli irraggiungibili), autori/committer/tag,
date, firme, riferimenti, reflog e configurazione locale. `dist` viene analizzato
anche se ignorato, incluse source map. Gli archivi passati al comando tramite
l'API `audit(..., artifacts=[...])` vengono aperti e controllati, insieme a nomi,
header, metadati e contenuti. L'export sorgente effettua sempre questa verifica
prima di confermare il risultato.

Symlink, file di sistema, metadati estesi e formati binari/metadati non
revisionati bloccano il gate. I soli binari WASM ammessi negli artefatti sono i
byte upstream verificati dai digest nel manifest Stockfish. Le attribuzioni
legittime dei fornitori nelle licenze non sono identità del proprietario.
Nessun modello, dipendenza installata, cache o diagnostica viene esportato.

Il rilevamento combina dati identificativi mantenuti soltanto in memoria,
pattern di percorsi/credenziali e rifiuto dei formati non revisionati. Non è una
prova matematica dell'assenza di ogni riferimento indiretto o segreto arbitrario:
nuovi formati e nuove distribuzioni richiedono revisione. Il report dell'audit
non include i valori che hanno generato un rilievo.

## Storico originale e copia verificabile

L'audit eseguito durante M1 rilevava due commit con metadati identificativi; un contenuto
storico di `docs/00-environment.md` conserva anche percorsi personali e
informazioni ambientali. Un riferimento di ramo e il reflog mantengono
accessibile lo storico. I report usano etichette C0001/C0002/R0001, non valori
identificativi. La pubblicazione del repository originale resta BLOCCATA. L’inventario aggiornato
del consolidamento è nel report M1.1; il precedente report M1 conserva la fotografia
della propria verifica.

`sanitize.py` preserva l'originale e crea sotto `.cache` una nuova copia dei
soli file verificati, con un nuovo storico di un commit, autore neutro, data
fissa convenzionale, nessuna firma e nessun remoto. Non preserva lo storico
precedente: è uno snapshot sorgente nuovo, esplicitamente distinto da una
riscrittura autorizzata dell'originale. Dopo il commit esegue nuovamente l'audit
strict. Il puntatore locale è `.cache/sanitized-location.json`; non contiene
percorsi assoluti. Lo snapshot va rigenerato dopo qualsiasi modifica.

`--export` produce `.cache/public-source.tar.gz` senza Git, con header gzip,
mtime, UID/GID, nomi autore e metadati tar neutralizzati. L'export non certifica
lo storico originale e non autorizza alcuna pubblicazione. Non vengono eseguiti
force push, push o modifiche ai remoti. Una riscrittura dell'originale richiede
un'autorizzazione distinta.

## Confine M2

Anche `contracts/`, fixture di verifica, JSON dei benchmark e bundle dei
coordinatori Worker fanno parte dell'audit. I report non includono inventari
hardware, user agent, screenshot grezzi, timestamp o percorsi del dispositivo.
I test di regressione verificano che i contratti siano controllati anche senza
Git. I pacchetti di evidenze non vengono caricati su servizi esterni.
Il verificatore M2 ricostruisce una copia sanitizzata con i file nello stage
di un repository vuoto. Verifica sorgenti, archivio, installazioni offline
separate, regressioni e corrispondenza byte per byte della build senza creare
commit.
L'originale resta preservato e bloccato alla pubblicazione; non viene effettuato
alcun push o cambiamento ai remoti.

## Stato M3

L’audit M3 respinge database SQLite, journal e WAL nei file pubblicabili,
nello stage, nello storico o negli archivi. La memoria privata usa eliminazione
sicura SQLite, journal DELETE e VACUUM alla cancellazione. Le conversazioni
restano in RAM. Vedere [M3](11-m3-coach.md).

### M3.1

SQLite v2 conserva i dati M3 esistenti e distingue le vecchie osservazioni
dalle nuove mediante la versione del rilevatore. La cancellazione elimina
partite, evidenze, commenti, preferenze e conversazione corrente. Sono state
verificate deduplicazione, opt-in, cancellazione e assenza di residui sidecar
su database sintetici. Le misure pubblicate contengono solo metriche anonime
e posizioni sintetiche. La copia per la verifica offline non crea commit.

## Privacy M4

Le revisioni sono private, opt-in e prive di intestazioni PGN. Le tabelle
di checkpoint sono separate dalla profilazione M3. L'audit intercetta
intestazioni PGN di giocatore, sito o annotatore da rivedere e riporta
la categoria senza riscrivere i valori. I database e sidecar restano
nella cache privata. Le fixture pubblicabili sono sintetiche.

## Privacy M5

Eventi, preferenze e posizioni generate con consenso restano nel database
privato. La revoca interrompe la raccolta. La cancellazione didattica non
cancella partite, memoria del coach o revisioni. Il catalogo e le fixture
pubblicabili sono sintetici e senza intestazioni personali.

In M6 la procedura senza commit è `python scripts/m1/verify-sanitized.py --milestone m6`.
L'archivio preliminare proviene dalla copia verificata e include un manifest di
hash. Nessun database di utilizzo, file laterale SQLite o storico Git entra nel
pacchetto. Le prove HTTP e Gemma usano soltanto dati sintetici.
