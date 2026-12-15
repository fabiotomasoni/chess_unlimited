# Registro del debito tecnico

| ID | Stato | Conseguenza e criterio di chiusura |
| --- | --- | --- |
| E2E-01 | BLOCKED | Chromium CLI non avviabile nel contesto autorizzato, rifiuto IPC prima dei test; nessuna nuova elevazione. Eseguire integralmente i runner reali M1/M2 in ambiente consentito. |
| E2E-02 | BLOCKED | Touch attendibile ed emulazione mobile non dimostrati. La verifica del viewport stretto e gli eventi DOM non li sostituiscono. Richiesti input touch reali e tutte le asserzioni M1/M2. |
| E2E-03 | OPEN | Compatibilità di browser diversi da quello gestito non verificata. Provare isolamento, WASM e fallback su matrice dichiarata. |
| PERF-01 | OPEN | Memoria effettiva di Worker/WASM e rilascio risorse non profilati. Hash e cache sono limiti configurati, non misura RSS/heap complessiva. |
| PERF-03 | OPEN | Profiling completo dei long task UI non eseguito; i campioni rAF sintetici non sostituiscono una trace con attribuzione dei task. |
| PERF-02 | OPEN | Campione controllato di prediction limitato; non generalizzare il 50% di riuso a partite umane. Ampliare corpus locale senza telemetria. |
| AI-01 | OPEN | Possibile troncamento contesto Gemma: futuro budget esplicito, niente taglio silenzioso delle evidenze. |
| AI-02 | OPEN | Rilascio effettivo risorse GPU dopo cancellazione non dimostrato in M0. Nessuna nuova dichiarazione di risoluzione. |
| AI-03 | OPEN | Contesa Stockfish/Gemma misurata in M0; M2 non chiama il modello. Conservare priorità scacchiera e limiti prima di M3. |
| PRIV-01 | BLOCKED originale | Storico originale con metadati identificativi: preservato. Solo copia neutra verificata può essere candidata alla pubblicazione; nessun force push. |

E2E-01 ed E2E-02 sono obbligatori e bloccanti per la distribuzione definitiva.
M1/M1.1 non sono dichiarate retroattivamente PASS. L'implementazione M2 ha
approvazione esplicita nonostante questo debito; la validazione integrale resta
un giudizio separato. Nessuna CI predisposta vale come test eseguito.

## Stato M3

M3 conserva E2E-01/02/03, PERF-01/03 e AI-01/02/03. Il bind loopback di
Ollama è bloccato nella sessione di verifica. Restano aperte verifica del tag
installato, qualità reale delle spiegazioni, tokenizzazione, test caldo/freddo,
rilascio GPU e contesa Stockfish/Gemma.

### Verifiche M3.1

Il controllo dello stato Ollama è offline. Il probe di bind loopback è
negato e il preflight Chromium è bloccato dall'IPC. Rimangono aperti runner
Playwright, interfaccia nel browser, input touch attendibile, emulazione mobile,
compatibilità fra browser, profiling memoria e long task. Restano da misurare
inferenza reale, ritenzione del contesto, contesa e rilascio delle risorse del
modello. La verifica CLI di Stockfish non chiude nessuno di questi debiti.

## Debito M4

Persistono bind locale e IPC Chromium. Restano aperti Playwright effettivo,
coach e Game Review nel browser, touch attendibile, emulazione mobile,
compatibilità tra browser, memoria e long task. Restano inoltre aperti Gemma
reale, qualità, contesa, ritenzione del contesto e rilascio delle risorse.
La copertura delle tattiche avanzate e dei sacrifici è parziale.

## Debito M5

Mancano Gemma reale, qualità e contesa, bind locale, Playwright reale,
touch, emulazione mobile, compatibilità e profilazione browser. Restano
aperti stima finale delle risorse M4, Brillante e argomenti avanzati del
curriculum. La distribuzione definitiva resta bloccata.

## Registro consolidato M6

| Priorità | Voce aperta | Condizione di chiusura |
| --- | --- | --- |
| P0 | Storico originale identificativo, escluso dalla pubblicazione | Distribuire soltanto un nuovo storico autorizzato e verificato con il gate strict |
| P1 | E2E obbligatorio, touch e compatibilità browser | Matrice riproducibile superata. Chromium CLI resta bloccato da IPC |
| P1 | Qualità e copertura del modello in tutti i flussi | Rubrica, casi comparativi e prove con Gemma attraverso ogni modalità |
| P1 | Conformità del pacchetto destinato alla pubblicazione | Confermare disponibilità e sufficienza del sorgente corrispondente Stockfish/NNUE e rieseguire audit |
| P2 | Contesto reale, latenza percepita e rilascio risorse Gemma | Evidenze alle soglie del budget, test a freddo, profiling e contesa ripetibile |
| P2 | Accessibilità, profiling memoria e long task | Desktop, tablet, mobile, tecnologie assistive e stress prolungato |
| P2 | Migliore mossa globale, regola del quadrato, compensazione e finali di torre oltre l'attività | Obiettivi, alternative equivalenti e casi documentati |
| P2 | Supporto per la categoria Brillante | Criterio conservativo con casi positivi, negativi e ambigui |
| P3 | Confronto con Chess.com | Misure comparabili autorizzate |

### Aggiornamento M6.1

- **P1:** matrice Playwright tuttora bloccata dal preflight IPC. Le prove
  nel browser gestito comprendono studio, computer, allenamento, review,
  lezioni ed esercizi. Firefox, WebKit indipendente e touch attendibile
  richiedono una matrice eseguibile.
- **P1:** qualità del coach e limiti di latenza/contesto oltre il corpus
  sintetico. Le risposte verificate possono essere pertinenti a una sola
  parte della domanda o insufficienti per stabilire il piano tattico.
- **P1:** sorgente corrispondente e ridistribuzione. Quattro WASM hanno reti
  verificate nella memoria inizializzata. Restano ricompilazione indipendente,
  ASM.JS e perimetro completo del materiale redistribuibile.
- **P2:** la migliore mossa è disponibile in un insieme ristretto verificato.
  Una selezione più ampia richiederà ulteriori casi stabili. La categoria
  Brillante resta indisponibile per assenza di una validazione conservativa.
- **P2:** profilazione prolungata, ritenzione vicino al contesto massimo,
  avvio a freddo, isolamento di rete a livello browser e rilascio GPU aperti.

### Aggiornamento M6.2

- **P1 Browser** · IPC già documentato, matrice Playwright, Firefox, WebKit
  indipendente, touch, emulazione mobile completa, offline con Internet
  disabilitato e profiling prolungato ancora aperti.
- **P1 Qualità** · Il confronto a radice comune è stato verificato sul corpus
  indipendente. Le ragioni strategiche restano condizionate alla disponibilità
  di evidenze concrete. Da ampliare la verifica applicativa e pedagogica
  in tutte le modalità. L'obiettivo AI di un secondo resta aperto.
- **P1 Distribuzione** · Provenienza verificata e nove binari ASM.JS/JS/WASM
  ricompilati byte per byte; archivi locali disponibili. Conservare l'accesso equivalente alle fonti
  corrispondenti e completare la verifica prepubblicazione del pacchetto
  definitivo e dell'intera toolchain.
- **P2 Risorse** · Cancellazione logica e HTTP misurate. Misure del rilascio
  effettivo, Worker, listener e sessioni lunghe restano da completare.
- **P2 Brillante** · I tre casi a due profondità distinguono matto forzato,
  sacrificio sfavorevole e patta per materiale insufficiente. Mancano prove
  di un criterio generale affidabile.
