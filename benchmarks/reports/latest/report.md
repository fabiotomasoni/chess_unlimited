# M0 — PASS

Report pubblico con sole versioni software e misure aggregate. Nessun identificativo del dispositivo.

## 1. Operazioni effettuate

| Operazione | Esito | Durata ms |
| --- | --- | --- |
| preflight-venv | PASS | 239.46 |
| portable-python-lock | PASS | 75.70 |
| python-tests | PASS | 295.22 |
| node-tests | PASS | 242.50 |
| assets | PASS | 234.46 |
| licenses | PASS | 77.59 |
| build | PASS | 1,385.59 |
| gemma-smoke | PASS | 6,459.28 |
| stockfish-smoke | PASS | 5,655.73 |
| stockfish | PASS | 354,988.56 |
| gemma | PASS | 145,872.87 |
| concurrency | PASS | 306,684.67 |

## 2. Componenti e versioni effettive

| Componente | Evidenza |
| --- | --- |
| fastapi | 0.128.0 |
| uvicorn | 0.40.0 |
| pydantic | 2.12.5 |
| httpx | 0.28.1 |
| chess | 1.11.2 |
| jsonschema | 4.26.0 |
| pytest | 9.0.2 |
| node | v24.24.0 |
| npm | 11.21.3 |
| git | 2.55.0 |
| ollama | 0.40.19 |
| python | 3.14.7 |
| SQLite | 3.53.4 |

Inventario del dispositivo, sistema operativo e dati della sessione esclusi dal report pubblico.

## 3. File e riproducibilità

Script: `scripts/m0/`; laboratorio: `apps/web/src/m0/`; test: `tests/m0/`; configurazione e corpus: `benchmarks/`.
Le ricevute effettive di dipendenze e asset sono in `third_party/`. Raw e runtime voluminosi sono esclusi da Git.

| Lock | SHA-256 |
| --- | --- |
| package-lock.json | `dbe9ff92fd9080207dfc4e84b0561d4ae1a1b193a8ab9b78e3d857055e24ff4c` |
| requirements.lock | `710ea871dfe22f73788a2dd0e4e6c2e5fd53fc02a41626020061c0397e92c2ca` |
| .node-version | `c4ade2e66069e99fbaf073fd79df2ce24302e5f5965423bcf5ed04e1022f91d4` |

File sorgente e documenti consegnati (nomi relativi al progetto, senza percorsi del dispositivo):

- `.gitignore`
- `.node-version`
- `.python-version`
- `LICENSE`
- `README.md`
- `apps/web/index.html`
- `apps/web/public/pieces/classic/bB.svg`
- `apps/web/public/pieces/classic/bK.svg`
- `apps/web/public/pieces/classic/bN.svg`
- `apps/web/public/pieces/classic/bP.svg`
- `apps/web/public/pieces/classic/bQ.svg`
- `apps/web/public/pieces/classic/bR.svg`
- `apps/web/public/pieces/classic/wB.svg`
- `apps/web/public/pieces/classic/wK.svg`
- `apps/web/public/pieces/classic/wN.svg`
- `apps/web/public/pieces/classic/wP.svg`
- `apps/web/public/pieces/classic/wQ.svg`
- `apps/web/public/pieces/classic/wR.svg`
- `apps/web/src/m0/fen.ts`
- `apps/web/src/m0/main.tsx`
- `apps/web/src/m0/style.css`
- `apps/web/src/m0/uci.ts`
- `benchmarks/config.json`
- `benchmarks/conformance.json`
- `benchmarks/positions.json`
- `benchmarks/reports/latest/report.md`
- `benchmarks/reports/latest/summary.json`
- `docs/00-environment.md`
- `docs/01-architecture.md`
- `docs/02-contracts.md`
- `docs/03-roadmap.md`
- `docs/04-sources.md`
- `docs/05-m0-guide.md`
- `package-lock.json`
- `package.json`
- `requirements.in`
- `requirements.lock`
- `scripts/m0/assets.mjs`
- `scripts/m0/backend_probe.py`
- `scripts/m0/bootstrap.py`
- `scripts/m0/browser.mjs`
- `scripts/m0/common.py`
- `scripts/m0/corpus.py`
- `scripts/m0/licenses.py`
- `scripts/m0/ollama_bench.py`
- `scripts/m0/preflight.py`
- `scripts/m0/privacy.py`
- `scripts/m0/report.py`
- `scripts/m0/run.py`
- `scripts/m0/svg_check.py`
- `tests/m0/conformance.test.ts`
- `tests/m0/test_dependencies.py`
- `tests/m0/test_privacy.py`
- `tests/m0/test_utils.py`
- `tests/m0/uci.test.ts`
- `third_party/licenses/chess.js-LICENSE`
- `third_party/licenses/lichess-org_chessground-LICENSE`
- `third_party/licenses/pieces-LICENSE.txt`
- `third_party/licenses/playwright_test-LICENSE`
- `third_party/licenses/python/Pygments/AUTHORS`
- `third_party/licenses/python/Pygments/LICENSE`
- `third_party/licenses/python/annotated-doc/LICENSE`
- `third_party/licenses/python/annotated-types/LICENSE`
- `third_party/licenses/python/anyio/LICENSE`
- `third_party/licenses/python/attrs/LICENSE`
- `third_party/licenses/python/certifi/LICENSE`
- `third_party/licenses/python/chess/LICENSE.txt`
- `third_party/licenses/python/click/LICENSE.txt`
- `third_party/licenses/python/fastapi/LICENSE`
- `third_party/licenses/python/h11/LICENSE.txt`
- `third_party/licenses/python/httpcore/LICENSE.md`
- `third_party/licenses/python/httpx/LICENSE.md`
- `third_party/licenses/python/idna/LICENSE.md`
- `third_party/licenses/python/iniconfig/LICENSE`
- `third_party/licenses/python/jsonschema/COPYING`
- `third_party/licenses/python/jsonschema-specifications/COPYING`
- `third_party/licenses/python/packaging/LICENSE`
- `third_party/licenses/python/packaging/LICENSE.APACHE`
- `third_party/licenses/python/packaging/LICENSE.BSD`
- `third_party/licenses/python/pluggy/LICENSE`
- `third_party/licenses/python/pydantic/LICENSE`
- `third_party/licenses/python/pydantic_core/LICENSE`
- `third_party/licenses/python/pytest/LICENSE`
- `third_party/licenses/python/referencing/COPYING`
- `third_party/licenses/python/rpds-py/LICENSE`
- `third_party/licenses/python/starlette/LICENSE.md`
- `third_party/licenses/python/typing-inspection/LICENSE`
- `third_party/licenses/python/typing_extensions/LICENSE`
- `third_party/licenses/python/uvicorn/LICENSE.md`
- `third_party/licenses/react-LICENSE`
- `third_party/licenses/react-dom-LICENSE`
- `third_party/licenses/stockfish-Copying.txt`
- `third_party/licenses/typescript-LICENSE.txt`
- `third_party/licenses/vite-LICENSE.md`
- `third_party/npm-dependencies.json`
- `third_party/pieces.json`
- `third_party/python-dependencies.json`
- `third_party/stockfish.json`
- `tsconfig.json`
- `vite.config.ts`

## 4. Risultati dei test

Osservazioni fallite nei dataset motore/LLM: **0**. Se n=0, nessuna prova motore è stata eseguita.
I log delle singole operazioni e i dataset grezzi restano nella directory di esecuzione ignorata da Git.

## 5. Benchmark Gemma

Valori: mediana / p95 / minimo–massimo. Tempi in ms; throughput in token/s. Warmup esclusi dalle conclusioni.

| Fase | Copie evidenza | Tentativi / errori | TTFT | Load | Token/s | Totale | JSON validi |
| --- | --- | --- | --- | --- | --- | --- | --- |
| cold | 1 | 5 / 0 | 2,424.52 / 2,893.07 / 2,345.08–2,959.63 | 1,008.39 / 1,500.23 / 1,007.65–1,623.19 | 21.90 / 22.20 / 21.69–22.21 | 5,865.98 / 6,325.91 / 5,795.71–6,399.40 | 5 |
| warmup_excluded | 1 | 1 / 0 | 107.91 / 107.91 / 107.91–107.91 | 0.61 / 0.61 / 0.61–0.61 | 22.69 / 22.69 / 22.69–22.69 | 3,483.93 / 3,483.93 / 3,483.93–3,483.93 | 1 |
| warm | 1 | 5 / 0 | 104.93 / 107.08 / 103.71–107.36 | 0.25 / 0.26 / 0.23–0.26 | 23.51 / 24.31 / 22.88–24.50 | 3,361.43 / 3,437.37 / 3,185.45–3,454.03 | 5 |
| warmup_excluded | 16 | 1 / 0 | 5,111.49 / 5,111.49 / 5,111.49–5,111.49 | 0.27 / 0.27 / 0.27–0.27 | 21.87 / 21.87 / 21.87–21.87 | 9,862.08 / 9,862.08 / 9,862.08–9,862.08 | 1 |
| warm | 16 | 5 / 0 | 117.87 / 154.15 / 114.95–161.14 | 0.29 / 0.30 / 0.27–0.30 | 21.74 / 23.72 / 21.50–23.77 | 5,246.85 / 5,355.17 / 4,840.29–5,367.51 | 5 |
| warmup_excluded | 64 | 1 / 0 | 20,505.24 / 20,505.24 / 20,505.24–20,505.24 | 0.38 / 0.38 / 0.38–0.38 | 22.99 / 22.99 / 22.99–22.99 | 26,023.83 / 26,023.83 / 26,023.83–26,023.83 | 1 |
| warm | 64 | 5 / 0 | 158.33 / 164.36 / 157.04–165.36 | 0.40 / 0.61 / 0.37–0.66 | 24.52 / 24.79 / 24.47–24.85 | 5,409.70 / 5,421.39 / 5,340.42–5,422.26 | 5 |
| nonstream_schema | 1 | 1 / 0 | — / — / —–— | 0.22 / 0.22 / 0.22–0.22 | 24.68 / 24.68 / 24.68–24.68 | 3,218.86 / 3,218.86 / 3,218.86–3,218.86 | 1 |
| cancel_client | 1 | 1 / 0 | 103.49 / 103.49 / 103.49–103.49 | — / — / —–— | — / — / —–— | 103.52 / 103.52 / 103.52–103.52 | 0 |
| after_cancel | 1 | 1 / 0 | 105.38 / 105.38 / 105.38–105.38 | 0.25 / 0.25 / 0.25–0.25 | 24.91 / 24.91 / 24.91–24.91 | 3,132.76 / 3,132.76 / 3,132.76–3,132.76 | 1 |

Il primo token conta il primo contenuto, non i chunk di thinking. Il conteggio token e load_duration provengono dal server.
Il cold start richiede modello non residente osservato prima della richiesta; non implica cache disco/OS vuote.
Le richieste warm ripetono lo stesso prompt dopo un warmup: i tempi possono includere il riuso del prefisso e non rappresentano il primo invio di una posizione nuova.
Volumi di contesto: copie di evidenze verificabili; prompt_eval_count effettivo è nel JSON. Schema valido non prova la verità di prosa arbitraria.
In 6 osservazioni il conteggio prompt supera il contesto richiesto: massimo 9181 token, budget richiesto [8192]. Sono casi di stress; la ritenzione integrale non è verificata. Il coach dovrà imporre un budget di input.

## 6. Benchmark Stockfish

Valori: mediana / p95 / minimo–massimo. Inizializzazione separata dalla ricerca; cache browser non svuotata fra le inizializzazioni.

| Build | Init ms | n |
| --- | --- | --- |
| full-single | 409.52 / 414.19 / 408.18–415.19 | 5 |
| full-multi | 378.25 / 406.67 / 375.21–413.44 | 5 |

| Fase / build / posizione | MPV / budget ms | Tentativi / errori | Prima eval ms | Prima PV ms | Profondità | NPS | Stop ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| stockfish_isolated / full-single / opening | 1 / 150 | 5 / 0 | 0.23 / 2.46 / 0.21–3.00 | 0.23 / 2.46 / 0.21–3.00 | 19.00 / 19.00 / 19.00–19.00 | 804,986.00 / 813,117.00 / 783,293.00–814,013.00 | — / — / —–— |
| stockfish_isolated / full-single / opening | 1 / 500 | 5 / 0 | 0.19 / 0.21 / 0.19–0.22 | 0.19 / 0.21 / 0.19–0.22 | 20.00 / 20.00 / 20.00–20.00 | 776,237.00 / 777,217.80 / 766,129.00–777,463.00 | — / — / —–— |
| stockfish_isolated / full-single / opening | 1 / 1500 | 5 / 0 | 0.21 / 0.27 / 0.19–0.27 | 0.21 / 0.27 / 0.20–0.27 | 22.00 / 22.00 / 22.00–22.00 | 700,902.00 / 706,953.00 / 690,561.00–707,300.00 | — / — / —–— |
| stockfish_isolated / full-single / opening | 3 / 150 | 5 / 0 | 0.24 / 0.25 / 0.22–0.25 | 0.25 / 0.25 / 0.22–0.25 | 14.00 / 14.00 / 14.00–14.00 | 897,146.00 / 905,823.40 / 883,580.00–906,826.00 | — / — / —–— |
| stockfish_isolated / full-single / opening | 3 / 500 | 5 / 0 | 0.22 / 0.30 / 0.19–0.31 | 0.22 / 0.30 / 0.19–0.31 | 16.00 / 16.00 / 16.00–16.00 | 826,666.00 / 833,079.00 / 811,209.00–833,814.00 | — / — / —–— |
| stockfish_isolated / full-single / opening | 3 / 1500 | 5 / 0 | 0.21 / 0.22 / 0.20–0.22 | 0.21 / 0.22 / 0.20–0.22 | 20.00 / 20.00 / 20.00–20.00 | 759,556.00 / 761,810.20 / 758,667.00–762,064.00 | — / — / —–— |
| stockfish_isolated / full-single / opening | 5 / 150 | 5 / 0 | 0.22 / 0.24 / 0.22–0.25 | 0.22 / 0.24 / 0.22–0.25 | 12.00 / 12.00 / 12.00–12.00 | 933,106.00 / 936,642.00 / 924,266.00–937,526.00 | — / — / —–— |
| stockfish_isolated / full-single / opening | 5 / 500 | 5 / 0 | 0.29 / 0.33 / 0.19–0.33 | 0.29 / 0.33 / 0.19–0.33 | 15.00 / 15.00 / 15.00–15.00 | 840,548.00 / 854,652.80 / 834,221.00–855,575.00 | — / — / —–— |
| stockfish_isolated / full-single / opening | 5 / 1500 | 5 / 0 | 0.23 / 0.25 / 0.21–0.25 | 0.23 / 0.25 / 0.21–0.25 | 18.00 / 18.80 / 18.00–19.00 | 789,371.00 / 794,720.60 / 732,884.00–795,340.00 | — / — / —–— |
| stockfish_isolated / full-single / middlegame | 1 / 150 | 5 / 0 | 0.30 / 0.38 / 0.27–0.39 | 0.30 / 0.38 / 0.27–0.39 | 15.00 / 15.00 / 15.00–15.00 | 808,633.00 / 847,206.00 / 767,333.00–847,206.00 | — / — / —–— |
| stockfish_isolated / full-single / middlegame | 1 / 500 | 5 / 0 | 0.25 / 0.34 / 0.22–0.36 | 0.25 / 0.34 / 0.22–0.36 | 19.00 / 19.00 / 19.00–19.00 | 761,229.00 / 786,512.20 / 710,536.00–786,792.00 | — / — / —–— |
| stockfish_isolated / full-single / middlegame | 1 / 1500 | 5 / 0 | 0.25 / 0.27 / 0.22–0.27 | 0.25 / 0.27 / 0.22–0.27 | 23.00 / 23.00 / 22.00–23.00 | 759,144.00 / 761,237.40 / 736,458.00–761,326.00 | — / — / —–— |
| stockfish_isolated / full-single / middlegame | 3 / 150 | 5 / 0 | 0.30 / 0.31 / 0.27–0.31 | 0.30 / 0.31 / 0.27–0.31 | 12.00 / 12.00 / 12.00–12.00 | 895,220.00 / 898,520.80 / 842,713.00–899,346.00 | — / — / —–— |
| stockfish_isolated / full-single / middlegame | 3 / 500 | 5 / 0 | 0.29 / 0.58 / 0.23–0.64 | 0.29 / 0.58 / 0.24–0.64 | 16.00 / 16.80 / 16.00–17.00 | 782,678.00 / 804,578.40 / 686,089.00–807,085.00 | — / — / —–— |
| stockfish_isolated / full-single / middlegame | 3 / 1500 | 5 / 0 | 0.26 / 0.38 / 0.25–0.40 | 0.26 / 0.38 / 0.25–0.40 | 20.00 / 20.80 / 20.00–21.00 | 707,901.00 / 731,088.00 / 660,855.00–731,861.00 | — / — / —–— |
| stockfish_isolated / full-single / middlegame | 5 / 150 | 5 / 0 | 0.31 / 0.32 / 0.31–0.32 | 0.31 / 0.32 / 0.31–0.32 | 11.00 / 11.00 / 11.00–11.00 | 969,213.00 / 977,065.00 / 964,373.00–977,973.00 | — / — / —–— |
| stockfish_isolated / full-single / middlegame | 5 / 500 | 5 / 0 | 0.34 / 0.41 / 0.27–0.42 | 0.34 / 0.41 / 0.27–0.42 | 16.00 / 16.00 / 14.00–16.00 | 834,000.00 / 841,097.40 / 825,417.00–841,604.00 | — / — / —–— |
| stockfish_isolated / full-single / middlegame | 5 / 1500 | 5 / 0 | 0.32 / 0.42 / 0.29–0.44 | 0.32 / 0.42 / 0.29–0.44 | 18.00 / 18.00 / 18.00–18.00 | 765,072.00 / 771,967.00 / 748,427.00–772,664.00 | — / — / —–— |
| stockfish_isolated / full-single / tactic | 1 / 150 | 5 / 0 | 0.48 / 0.50 / 0.32–0.50 | 0.48 / 0.50 / 0.32–0.50 | 245.00 / 245.00 / 245.00–245.00 | 2,107,800.00 / 3,337,350.00 / 1,756,500.00–3,513,000.00 | — / — / —–— |
| stockfish_isolated / full-single / tactic | 1 / 500 | 5 / 0 | 0.50 / 0.55 / 0.36–0.56 | 0.50 / 0.55 / 0.37–0.56 | 245.00 / 245.00 / 245.00–245.00 | 2,107,800.00 / 2,529,360.00 / 1,756,500.00–2,634,750.00 | — / — / —–— |
| stockfish_isolated / full-single / tactic | 1 / 1500 | 5 / 0 | 0.50 / 0.60 / 0.39–0.62 | 0.50 / 0.60 / 0.39–0.62 | 245.00 / 245.00 / 245.00–245.00 | 2,107,800.00 / 2,529,360.00 / 1,756,500.00–2,634,750.00 | — / — / —–— |
| stockfish_isolated / full-single / tactic | 3 / 150 | 5 / 0 | 0.35 / 0.47 / 0.31–0.48 | 0.35 / 0.47 / 0.31–0.48 | 15.00 / 15.00 / 14.00–15.00 | 720,820.00 / 724,853.00 / 681,866.00–724,853.00 | — / — / —–— |
| stockfish_isolated / full-single / tactic | 3 / 500 | 5 / 0 | 0.38 / 0.44 / 0.29–0.44 | 0.38 / 0.44 / 0.29–0.44 | 19.00 / 19.80 / 19.00–20.00 | 704,335.00 / 719,856.40 / 688,375.00–723,720.00 | — / — / —–— |
| stockfish_isolated / full-single / tactic | 3 / 1500 | 5 / 0 | 0.31 / 0.39 / 0.28–0.41 | 0.31 / 0.39 / 0.28–0.41 | 23.00 / 23.00 / 23.00–23.00 | 676,703.00 / 678,405.40 / 671,839.00–678,492.00 | — / — / —–— |
| stockfish_isolated / full-single / tactic | 5 / 150 | 5 / 0 | 0.39 / 0.41 / 0.36–0.41 | 0.39 / 0.41 / 0.36–0.41 | 13.00 / 13.00 / 13.00–13.00 | 747,720.00 / 755,813.00 / 718,040.00–755,813.00 | — / — / —–— |
| stockfish_isolated / full-single / tactic | 5 / 500 | 5 / 0 | 0.50 / 0.52 / 0.42–0.53 | 0.50 / 0.53 / 0.42–0.53 | 14.00 / 14.00 / 14.00–14.00 | 687,324.00 / 696,878.40 / 684,432.00–698,217.00 | — / — / —–— |
| stockfish_isolated / full-single / tactic | 5 / 1500 | 5 / 0 | 0.38 / 0.48 / 0.35–0.50 | 0.38 / 0.48 / 0.35–0.50 | 17.00 / 17.00 / 16.00–17.00 | 661,293.00 / 662,585.20 / 656,582.00–662,813.00 | — / — / —–— |
| stockfish_isolated / full-single / strategy | 1 / 150 | 5 / 0 | 0.30 / 0.32 / 0.28–0.32 | 0.30 / 0.32 / 0.28–0.32 | 15.00 / 15.00 / 15.00–15.00 | 741,980.00 / 753,400.00 / 732,760.00–755,180.00 | — / — / —–— |
| stockfish_isolated / full-single / strategy | 1 / 500 | 5 / 0 | 0.33 / 0.40 / 0.31–0.40 | 0.33 / 0.40 / 0.31–0.40 | 18.00 / 18.00 / 18.00–18.00 | 714,866.00 / 723,539.60 / 710,834.00–723,828.00 | — / — / —–— |
| stockfish_isolated / full-single / strategy | 1 / 1500 | 5 / 0 | 0.32 / 0.47 / 0.28–0.50 | 0.32 / 0.47 / 0.28–0.50 | 24.00 / 24.00 / 23.00–24.00 | 672,766.00 / 678,874.80 / 638,714.00–679,778.00 | — / — / —–— |
| stockfish_isolated / full-single / strategy | 3 / 150 | 5 / 0 | 0.32 / 0.34 / 0.32–0.34 | 0.32 / 0.34 / 0.32–0.35 | 13.00 / 13.00 / 13.00–13.00 | 809,773.00 / 817,410.60 / 801,066.00–819,320.00 | — / — / —–— |
| stockfish_isolated / full-single / strategy | 3 / 500 | 5 / 0 | 0.35 / 0.43 / 0.26–0.45 | 0.35 / 0.43 / 0.26–0.45 | 15.00 / 15.00 / 15.00–15.00 | 770,225.00 / 776,603.00 / 757,960.00–777,201.00 | — / — / —–— |
| stockfish_isolated / full-single / strategy | 3 / 1500 | 5 / 0 | 0.31 / 0.36 / 0.30–0.38 | 0.31 / 0.36 / 0.30–0.38 | 20.00 / 20.00 / 19.00–20.00 | 722,685.00 / 724,315.20 / 713,935.00–724,428.00 | — / — / —–— |
| stockfish_isolated / full-single / strategy | 5 / 150 | 5 / 0 | 0.38 / 0.41 / 0.36–0.41 | 0.38 / 0.41 / 0.36–0.42 | 11.00 / 11.00 / 11.00–11.00 | 816,226.00 / 816,226.00 / 806,066.00–816,226.00 | — / — / —–— |
| stockfish_isolated / full-single / strategy | 5 / 500 | 5 / 0 | 0.46 / 0.51 / 0.37–0.51 | 0.46 / 0.51 / 0.37–0.51 | 14.00 / 14.00 / 14.00–14.00 | 748,617.00 / 755,768.60 / 747,069.00–757,183.00 | — / — / —–— |
| stockfish_isolated / full-single / strategy | 5 / 1500 | 5 / 0 | 0.39 / 0.45 / 0.35–0.46 | 0.39 / 0.45 / 0.35–0.46 | 17.00 / 17.00 / 17.00–17.00 | 721,166.00 / 722,378.60 / 717,022.00–722,548.00 | — / — / —–— |
| stockfish_isolated / full-single / endgame | 1 / 150 | 5 / 0 | 0.17 / 0.18 / 0.16–0.18 | 0.17 / 0.18 / 0.16–0.18 | 18.00 / 18.00 / 18.00–18.00 | 1,717,493.00 / 1,734,473.00 / 1,691,720.00–1,734,473.00 | — / — / —–— |
| stockfish_isolated / full-single / endgame | 1 / 500 | 5 / 0 | 0.23 / 0.28 / 0.17–0.28 | 0.23 / 0.28 / 0.17–0.28 | 24.00 / 24.00 / 24.00–24.00 | 1,742,274.00 / 1,764,658.00 / 1,729,230.00–1,769,892.00 | — / — / —–— |
| stockfish_isolated / full-single / endgame | 1 / 1500 | 5 / 0 | 0.17 / 0.23 / 0.15–0.25 | 0.17 / 0.23 / 0.15–0.25 | 31.00 / 31.00 / 31.00–31.00 | 1,753,854.00 / 1,757,526.80 / 1,737,396.00–1,757,832.00 | — / — / —–— |
| stockfish_isolated / full-single / endgame | 3 / 150 | 5 / 0 | 0.18 / 0.19 / 0.15–0.19 | 0.18 / 0.19 / 0.15–0.19 | 11.00 / 11.00 / 11.00–11.00 | 3,014,853.00 / 3,039,156.00 / 2,945,013.00–3,040,460.00 | — / — / —–— |
| stockfish_isolated / full-single / endgame | 3 / 500 | 5 / 0 | 0.19 / 0.22 / 0.17–0.22 | 0.19 / 0.22 / 0.17–0.22 | 23.00 / 23.00 / 23.00–23.00 | 2,999,100.00 / 3,008,926.80 / 2,980,682.00–3,010,652.00 | — / — / —–— |
| stockfish_isolated / full-single / endgame | 3 / 1500 | 5 / 0 | 0.18 / 0.29 / 0.15–0.31 | 0.18 / 0.29 / 0.15–0.31 | 29.00 / 29.00 / 29.00–29.00 | 2,675,842.00 / 2,678,207.20 / 2,671,115.00–2,678,583.00 | — / — / —–— |
| stockfish_isolated / full-single / endgame | 5 / 150 | 5 / 0 | 0.18 / 0.19 / 0.16–0.19 | 0.18 / 0.19 / 0.16–0.19 | 12.00 / 12.00 / 12.00–12.00 | 3,007,480.00 / 3,056,866.00 / 2,922,173.00–3,056,866.00 | — / — / —–— |
| stockfish_isolated / full-single / endgame | 5 / 500 | 5 / 0 | 0.23 / 0.26 / 0.17–0.27 | 0.23 / 0.26 / 0.17–0.27 | 20.00 / 20.00 / 20.00–20.00 | 3,376,522.00 / 3,412,051.60 / 3,369,782.00–3,418,168.00 | — / — / —–— |
| stockfish_isolated / full-single / endgame | 5 / 1500 | 5 / 0 | 0.18 / 0.23 / 0.18–0.25 | 0.18 / 0.23 / 0.18–0.25 | 24.00 / 24.00 / 24.00–24.00 | 2,921,088.00 / 2,922,580.80 / 2,866,747.00–2,922,954.00 | — / — / —–— |
| stockfish_isolated / full-single / mate | 1 / 150 | 5 / 0 | 0.22 / 0.37 / 0.19–0.39 | 0.22 / 0.37 / 0.19–0.39 | 245.00 / 245.00 / 245.00–245.00 | 1,880,000.00 / 5,076,000.00 / 1,128,000.00–5,640,000.00 | — / — / —–— |
| stockfish_isolated / full-single / mate | 1 / 500 | 5 / 0 | 0.38 / 0.39 / 0.19–0.39 | 0.38 / 0.39 / 0.19–0.39 | 245.00 / 245.00 / 245.00–245.00 | 1,128,000.00 / 2,820,000.00 / 1,128,000.00–2,820,000.00 | — / — / —–— |
| stockfish_isolated / full-single / mate | 1 / 1500 | 5 / 0 | 0.40 / 0.49 / 0.39–0.51 | 0.40 / 0.49 / 0.39–0.51 | 245.00 / 245.00 / 245.00–245.00 | 1,128,000.00 / 1,128,000.00 / 1,128,000.00–1,128,000.00 | — / — / —–— |
| stockfish_isolated / full-single / mate | 3 / 150 | 5 / 0 | 0.21 / 0.39 / 0.19–0.44 | 0.21 / 0.39 / 0.19–0.44 | 245.00 / 245.00 / 245.00–245.00 | 3,404,833.00 / 3,404,833.00 / 1,857,181.00–3,404,833.00 | — / — / —–— |
| stockfish_isolated / full-single / mate | 3 / 500 | 5 / 0 | 0.25 / 0.27 / 0.25–0.27 | 0.25 / 0.27 / 0.25–0.27 | 245.00 / 245.00 / 245.00–245.00 | 2,553,625.00 / 3,307,552.00 / 2,269,888.00–3,404,833.00 | — / — / —–— |
| stockfish_isolated / full-single / mate | 3 / 1500 | 5 / 0 | 0.24 / 0.37 / 0.21–0.40 | 0.24 / 0.37 / 0.21–0.40 | 245.00 / 245.00 / 245.00–245.00 | 2,553,625.00 / 2,918,428.00 / 2,553,625.00–2,918,428.00 | — / — / —–— |
| stockfish_isolated / full-single / mate | 5 / 150 | 5 / 0 | 0.23 / 0.26 / 0.22–0.26 | 0.23 / 0.26 / 0.22–0.26 | 245.00 / 245.00 / 245.00–245.00 | 2,873,636.00 / 3,161,000.00 / 2,634,166.00–3,161,000.00 | — / — / —–— |
| stockfish_isolated / full-single / mate | 5 / 500 | 5 / 0 | 0.22 / 0.24 / 0.21–0.25 | 0.22 / 0.24 / 0.21–0.25 | 245.00 / 245.00 / 245.00–245.00 | 3,161,000.00 / 3,441,977.60 / 2,873,636.00–3,512,222.00 | — / — / —–— |
| stockfish_isolated / full-single / mate | 5 / 1500 | 5 / 0 | 0.23 / 0.23 / 0.22–0.23 | 0.23 / 0.23 / 0.22–0.23 | 245.00 / 245.00 / 245.00–245.00 | 2,873,636.00 / 3,103,527.20 / 2,873,636.00–3,161,000.00 | — / — / —–— |
| cancel / full-single / middlegame | 3 / 10000 | 5 / 0 | 0.28 / 0.32 / 0.26–0.33 | 0.28 / 0.32 / 0.26–0.33 | 13.00 / 13.00 / 13.00–13.00 | 889,177.00 / 889,177.00 / 879,577.00–889,177.00 | 35.09 / 35.46 / 33.91–35.50 |
| after_cancel / full-single / opening | 1 / 150 | 5 / 0 | 0.22 / 0.25 / 0.20–0.25 | 0.22 / 0.25 / 0.20–0.25 | 19.00 / 19.00 / 19.00–19.00 | 791,566.00 / 795,706.00 / 787,353.00–795,706.00 | — / — / —–— |
| stockfish_isolated / full-multi / opening | 1 / 150 | 5 / 0 | 0.29 / 2.29 / 0.26–2.79 | 0.29 / 2.29 / 0.26–2.79 | 17.00 / 18.60 / 16.00–19.00 | 1,685,300.00 / 1,731,679.60 / 1,608,033.00–1,738,773.00 | — / — / —–— |
| stockfish_isolated / full-multi / opening | 1 / 500 | 5 / 0 | 0.28 / 0.29 / 0.27–0.30 | 0.28 / 0.29 / 0.27–0.30 | 20.00 / 21.00 / 19.00–21.00 | 1,638,160.00 / 1,679,288.40 / 1,603,808.00–1,687,032.00 | — / — / —–— |
| stockfish_isolated / full-multi / opening | 1 / 1500 | 5 / 0 | 0.26 / 0.28 / 0.25–0.28 | 0.26 / 0.28 / 0.25–0.28 | 25.00 / 25.80 / 24.00–26.00 | 1,709,758.00 / 1,722,792.60 / 1,648,969.00–1,724,726.00 | — / — / —–— |
| stockfish_isolated / full-multi / opening | 3 / 150 | 5 / 0 | 0.27 / 0.30 / 0.26–0.30 | 0.27 / 0.30 / 0.26–0.30 | 14.00 / 15.00 / 13.00–15.00 | 1,789,386.00 / 1,850,327.60 / 1,758,000.00–1,851,813.00 | — / — / —–— |
| stockfish_isolated / full-multi / opening | 3 / 500 | 5 / 0 | 0.26 / 0.27 / 0.25–0.27 | 0.26 / 0.27 / 0.25–0.27 | 17.00 / 18.80 / 17.00–19.00 | 1,760,682.00 / 1,772,367.20 / 1,738,950.00–1,774,142.00 | — / — / —–— |
| stockfish_isolated / full-multi / opening | 3 / 1500 | 5 / 0 | 0.26 / 0.27 / 0.25–0.28 | 0.26 / 0.27 / 0.25–0.28 | 20.00 / 21.00 / 20.00–21.00 | 1,695,348.00 / 1,701,835.60 / 1,681,662.00–1,702,784.00 | — / — / —–— |
| stockfish_isolated / full-multi / opening | 5 / 150 | 5 / 0 | 0.27 / 0.29 / 0.26–0.29 | 0.27 / 0.29 / 0.26–0.29 | 13.00 / 13.00 / 13.00–13.00 | 1,902,220.00 / 1,933,714.60 / 1,874,053.00–1,935,220.00 | — / — / —–— |
| stockfish_isolated / full-multi / opening | 5 / 500 | 5 / 0 | 0.27 / 0.30 / 0.25–0.31 | 0.27 / 0.30 / 0.25–0.31 | 16.00 / 16.80 / 15.00–17.00 | 1,798,382.00 / 1,810,010.40 / 1,772,204.00–1,810,280.00 | — / — / —–— |
| stockfish_isolated / full-multi / opening | 5 / 1500 | 5 / 0 | 0.28 / 0.29 / 0.25–0.30 | 0.28 / 0.29 / 0.25–0.30 | 19.00 / 19.80 / 18.00–20.00 | 1,745,546.00 / 1,755,467.80 / 1,730,768.00–1,755,632.00 | — / — / —–— |
| stockfish_isolated / full-multi / middlegame | 1 / 150 | 5 / 0 | 0.31 / 0.35 / 0.29–0.36 | 0.31 / 0.35 / 0.29–0.36 | 18.00 / 18.80 / 17.00–19.00 | 1,751,420.00 / 1,840,536.00 / 1,735,760.00–1,850,660.00 | — / — / —–— |
| stockfish_isolated / full-multi / middlegame | 1 / 500 | 5 / 0 | 0.31 / 0.33 / 0.29–0.33 | 0.31 / 0.33 / 0.29–0.33 | 21.00 / 22.00 / 21.00–22.00 | 1,718,002.00 / 1,742,136.80 / 1,696,054.00–1,746,876.00 | — / — / —–— |
| stockfish_isolated / full-multi / middlegame | 1 / 1500 | 5 / 0 | 0.32 / 0.33 / 0.31–0.34 | 0.32 / 0.34 / 0.31–0.34 | 24.00 / 25.00 / 23.00–25.00 | 1,683,502.00 / 1,694,335.60 / 1,621,278.00–1,696,388.00 | — / — / —–— |
| stockfish_isolated / full-multi / middlegame | 3 / 150 | 5 / 0 | 0.31 / 0.57 / 0.30–0.62 | 0.31 / 0.57 / 0.30–0.62 | 13.00 / 13.80 / 13.00–14.00 | 1,821,880.00 / 1,920,898.00 / 1,793,953.00–1,927,866.00 | — / — / —–— |
| stockfish_isolated / full-multi / middlegame | 3 / 500 | 5 / 0 | 0.32 / 0.34 / 0.30–0.34 | 0.32 / 0.34 / 0.30–0.34 | 17.00 / 18.00 / 16.00–18.00 | 1,744,396.00 / 1,757,791.20 / 1,732,350.00–1,759,528.00 | — / — / —–— |
| stockfish_isolated / full-multi / middlegame | 3 / 1500 | 5 / 0 | 0.34 / 0.42 / 0.33–0.44 | 0.34 / 0.42 / 0.33–0.44 | 20.00 / 20.00 / 19.00–20.00 | 1,631,496.00 / 1,681,672.80 / 1,595,567.00–1,687,271.00 | — / — / —–— |
| stockfish_isolated / full-multi / middlegame | 5 / 150 | 5 / 0 | 0.35 / 0.36 / 0.34–0.37 | 0.35 / 0.36 / 0.34–0.37 | 12.00 / 13.00 / 12.00–13.00 | 1,870,633.00 / 1,937,846.40 / 1,788,346.00–1,940,313.00 | — / — / —–— |
| stockfish_isolated / full-multi / middlegame | 5 / 500 | 5 / 0 | 0.35 / 0.46 / 0.34–0.49 | 0.35 / 0.47 / 0.34–0.49 | 15.00 / 16.80 / 15.00–17.00 | 1,782,536.00 / 1,793,726.40 / 1,702,178.00–1,795,158.00 | — / — / —–— |
| stockfish_isolated / full-multi / middlegame | 5 / 1500 | 5 / 0 | 0.37 / 0.38 / 0.34–0.38 | 0.37 / 0.38 / 0.34–0.38 | 19.00 / 19.80 / 18.00–20.00 | 1,724,897.00 / 1,749,044.80 / 1,628,634.00–1,753,191.00 | — / — / —–— |
| stockfish_isolated / full-multi / tactic | 1 / 150 | 5 / 0 | 0.31 / 0.51 / 0.30–0.56 | 0.31 / 0.51 / 0.30–0.56 | 245.00 / 245.00 / 245.00–245.00 | 3,513,000.00 / 4,075,080.00 / 3,513,000.00–4,215,600.00 | — / — / —–— |
| stockfish_isolated / full-multi / tactic | 1 / 500 | 5 / 0 | 0.32 / 0.32 / 0.30–0.32 | 0.32 / 0.32 / 0.30–0.32 | 245.00 / 245.00 / 245.00–245.00 | 4,215,600.00 / 4,215,600.00 / 3,513,000.00–4,215,600.00 | — / — / —–— |
| stockfish_isolated / full-multi / tactic | 1 / 1500 | 5 / 0 | 0.31 / 0.32 / 0.31–0.32 | 0.31 / 0.32 / 0.31–0.32 | 245.00 / 245.00 / 245.00–245.00 | 3,513,000.00 / 4,075,080.00 / 3,513,000.00–4,215,600.00 | — / — / —–— |
| stockfish_isolated / full-multi / tactic | 3 / 150 | 5 / 0 | 0.33 / 0.35 / 0.32–0.36 | 0.33 / 0.35 / 0.32–0.36 | 14.00 / 15.00 / 13.00–15.00 | 1,478,293.00 / 1,518,036.00 / 1,447,152.00–1,519,280.00 | — / — / —–— |
| stockfish_isolated / full-multi / tactic | 3 / 500 | 5 / 0 | 0.35 / 0.36 / 0.33–0.36 | 0.35 / 0.36 / 0.33–0.36 | 19.00 / 19.00 / 19.00–19.00 | 1,587,844.00 / 1,601,116.00 / 1,532,088.00–1,602,696.00 | — / — / —–— |
| stockfish_isolated / full-multi / tactic | 3 / 1500 | 5 / 0 | 0.36 / 0.37 / 0.33–0.37 | 0.36 / 0.37 / 0.33–0.37 | 24.00 / 24.00 / 22.00–24.00 | 1,567,625.00 / 1,570,506.80 / 1,504,292.00–1,570,584.00 | — / — / —–— |
| stockfish_isolated / full-multi / tactic | 5 / 150 | 5 / 0 | 0.40 / 0.42 / 0.39–0.43 | 0.40 / 0.42 / 0.39–0.43 | 12.00 / 13.80 / 11.00–14.00 | 1,501,373.00 / 1,622,020.80 / 1,347,540.00–1,631,986.00 | — / — / —–— |
| stockfish_isolated / full-multi / tactic | 5 / 500 | 5 / 0 | 0.41 / 0.43 / 0.39–0.44 | 0.41 / 0.43 / 0.39–0.44 | 14.00 / 14.00 / 13.00–14.00 | 1,479,500.00 / 1,519,063.20 / 1,392,692.00–1,524,318.00 | — / — / —–— |
| stockfish_isolated / full-multi / tactic | 5 / 1500 | 5 / 0 | 0.41 / 0.44 / 0.39–0.44 | 0.41 / 0.44 / 0.39–0.44 | 17.00 / 19.80 / 14.00–20.00 | 1,537,304.00 / 1,568,088.40 / 1,475,818.00–1,570,748.00 | — / — / —–— |
| stockfish_isolated / full-multi / strategy | 1 / 150 | 5 / 0 | 0.35 / 0.38 / 0.33–0.38 | 0.35 / 0.38 / 0.33–0.38 | 16.00 / 17.00 / 15.00–17.00 | 1,573,966.00 / 1,610,982.00 / 1,510,039.00–1,615,586.00 | — / — / —–— |
| stockfish_isolated / full-multi / strategy | 1 / 500 | 5 / 0 | 0.34 / 0.36 / 0.33–0.36 | 0.34 / 0.36 / 0.33–0.36 | 20.00 / 21.80 / 20.00–22.00 | 1,596,426.00 / 1,633,334.00 / 1,565,738.00–1,639,406.00 | — / — / —–— |
| stockfish_isolated / full-multi / strategy | 1 / 1500 | 5 / 0 | 0.37 / 0.37 / 0.36–0.38 | 0.37 / 0.38 / 0.36–0.38 | 23.00 / 25.40 / 22.00–26.00 | 1,569,366.00 / 1,587,585.80 / 1,560,214.00–1,588,140.00 | — / — / —–— |
| stockfish_isolated / full-multi / strategy | 3 / 150 | 5 / 0 | 0.35 / 0.39 / 0.35–0.39 | 0.35 / 0.39 / 0.35–0.39 | 12.00 / 12.80 / 11.00–13.00 | 1,718,193.00 / 1,769,628.80 / 1,657,346.00–1,773,946.00 | — / — / —–— |
| stockfish_isolated / full-multi / strategy | 3 / 500 | 5 / 0 | 0.38 / 0.40 / 0.35–0.40 | 0.38 / 0.40 / 0.35–0.40 | 16.00 / 17.00 / 16.00–17.00 | 1,620,150.00 / 1,675,011.20 / 1,557,700.00–1,688,260.00 | — / — / —–— |
| stockfish_isolated / full-multi / strategy | 3 / 1500 | 5 / 0 | 0.38 / 0.39 / 0.36–0.39 | 0.38 / 0.39 / 0.36–0.39 | 19.00 / 20.00 / 19.00–20.00 | 1,616,410.00 / 1,623,762.00 / 1,594,102.00–1,624,558.00 | — / — / —–— |
| stockfish_isolated / full-multi / strategy | 5 / 150 | 5 / 0 | 0.40 / 0.42 / 0.38–0.42 | 0.40 / 0.42 / 0.38–0.42 | 11.00 / 11.80 / 11.00–12.00 | 1,788,226.00 / 1,826,094.00 / 1,655,582.00–1,833,466.00 | — / — / —–— |
| stockfish_isolated / full-multi / strategy | 5 / 500 | 5 / 0 | 0.40 / 0.41 / 0.39–0.41 | 0.40 / 0.41 / 0.39–0.41 | 15.00 / 16.60 / 14.00–17.00 | 1,715,368.00 / 1,739,240.80 / 1,694,368.00–1,739,778.00 | — / — / —–— |
| stockfish_isolated / full-multi / strategy | 5 / 1500 | 5 / 0 | 0.41 / 0.42 / 0.40–0.42 | 0.41 / 0.42 / 0.40–0.42 | 18.00 / 18.00 / 18.00–18.00 | 1,652,662.00 / 1,665,587.20 / 1,620,571.00–1,666,072.00 | — / — / —–— |
| stockfish_isolated / full-multi / endgame | 1 / 150 | 5 / 0 | 0.20 / 0.22 / 0.19–0.22 | 0.20 / 0.22 / 0.19–0.22 | 22.00 / 22.80 / 21.00–23.00 | 3,950,680.00 / 4,172,722.00 / 3,754,046.00–4,218,046.00 | — / — / —–— |
| stockfish_isolated / full-multi / endgame | 1 / 500 | 5 / 0 | 0.21 / 0.21 / 0.20–0.22 | 0.21 / 0.21 / 0.20–0.22 | 27.00 / 33.40 / 26.00–34.00 | 4,215,894.00 / 4,603,335.60 / 3,935,354.00–4,609,396.00 | — / — / —–— |
| stockfish_isolated / full-multi / endgame | 1 / 1500 | 5 / 0 | 0.21 / 0.21 / 0.19–0.21 | 0.21 / 0.21 / 0.19–0.21 | 34.00 / 38.20 / 31.00–39.00 | 4,340,052.00 / 4,779,192.40 / 4,084,812.00–4,866,882.00 | — / — / —–— |
| stockfish_isolated / full-multi / endgame | 3 / 150 | 5 / 0 | 0.20 / 0.21 / 0.19–0.22 | 0.20 / 0.21 / 0.19–0.22 | 14.00 / 17.40 / 13.00–18.00 | 6,683,406.00 / 7,361,458.60 / 6,006,946.00–7,481,700.00 | — / — / —–— |
| stockfish_isolated / full-multi / endgame | 3 / 500 | 5 / 0 | 0.19 / 0.20 / 0.18–0.20 | 0.19 / 0.20 / 0.18–0.20 | 23.00 / 24.80 / 21.00–25.00 | 6,466,812.00 / 6,743,533.60 / 6,028,184.00–6,802,072.00 | — / — / —–— |
| stockfish_isolated / full-multi / endgame | 3 / 1500 | 5 / 0 | 0.22 / 0.22 / 0.21–0.22 | 0.22 / 0.22 / 0.21–0.22 | 30.00 / 31.80 / 21.00–32.00 | 7,964,576.00 / 8,679,532.40 / 6,430,835.00–8,784,507.00 | — / — / —–— |
| stockfish_isolated / full-multi / endgame | 5 / 150 | 5 / 0 | 0.21 / 0.21 / 0.19–0.21 | 0.21 / 0.21 / 0.19–0.21 | 13.00 / 13.00 / 12.00–13.00 | 7,118,000.00 / 7,450,307.60 / 6,642,600.00–7,520,733.00 | — / — / —–— |
| stockfish_isolated / full-multi / endgame | 5 / 500 | 5 / 0 | 0.20 / 0.21 / 0.19–0.21 | 0.20 / 0.21 / 0.19–0.21 | 21.00 / 22.00 / 19.00–22.00 | 6,972,696.00 / 7,798,775.20 / 6,333,648.00–7,997,132.00 | — / — / —–— |
| stockfish_isolated / full-multi / endgame | 5 / 1500 | 5 / 0 | 0.22 / 0.22 / 0.21–0.22 | 0.22 / 0.22 / 0.21–0.22 | 27.00 / 28.80 / 26.00–29.00 | 7,674,440.00 / 8,765,288.40 / 6,372,752.00–8,886,214.00 | — / — / —–— |
| stockfish_isolated / full-multi / mate | 1 / 150 | 5 / 0 | 0.22 / 0.24 / 0.21–0.25 | 0.22 / 0.24 / 0.21–0.25 | 245.00 / 245.00 / 245.00–245.00 | 2,256,000.00 / 2,820,000.00 / 2,256,000.00–2,820,000.00 | — / — / —–— |
| stockfish_isolated / full-multi / mate | 1 / 500 | 5 / 0 | 0.20 / 0.22 / 0.19–0.22 | 0.20 / 0.22 / 0.19–0.22 | 245.00 / 245.00 / 245.00–245.00 | 2,256,000.00 / 2,707,200.00 / 2,256,000.00–2,820,000.00 | — / — / —–— |
| stockfish_isolated / full-multi / mate | 1 / 1500 | 5 / 0 | 0.22 / 0.22 / 0.20–0.22 | 0.22 / 0.22 / 0.20–0.22 | 245.00 / 245.00 / 245.00–245.00 | 2,820,000.00 / 2,820,000.00 / 2,256,000.00–2,820,000.00 | — / — / —–— |
| stockfish_isolated / full-multi / mate | 3 / 150 | 5 / 0 | 0.23 / 0.38 / 0.22–0.42 | 0.23 / 0.38 / 0.22–0.42 | 245.00 / 245.00 / 245.00–245.00 | 2,528,533.00 / 2,675,557.80 / 2,221,647.00–2,712,214.00 | — / — / —–— |
| stockfish_isolated / full-multi / mate | 3 / 500 | 5 / 0 | 0.22 / 0.23 / 0.22–0.23 | 0.22 / 0.23 / 0.22–0.23 | 245.00 / 245.00 / 245.00–245.00 | 2,370,625.00 / 2,527,879.60 / 2,359,562.00–2,527,933.00 | — / — / —–— |
| stockfish_isolated / full-multi / mate | 3 / 1500 | 5 / 0 | 0.23 / 0.24 / 0.22–0.24 | 0.23 / 0.24 / 0.22–0.24 | 245.00 / 245.00 / 245.00–245.00 | 2,517,200.00 / 2,526,293.20 / 2,368,312.00–2,528,400.00 | — / — / —–— |
| stockfish_isolated / full-multi / mate | 5 / 150 | 5 / 0 | 0.23 / 0.25 / 0.23–0.25 | 0.23 / 0.25 / 0.23–0.25 | 245.00 / 245.00 / 245.00–245.00 | 2,413,120.00 / 2,422,192.00 / 2,325,115.00–2,423,120.00 | — / — / —–— |
| stockfish_isolated / full-multi / mate | 5 / 500 | 5 / 0 | 0.25 / 0.25 / 0.23–0.25 | 0.25 / 0.25 / 0.23–0.25 | 245.00 / 245.00 / 245.00–245.00 | 2,417,880.00 / 2,521,674.60 / 2,327,346.00–2,521,833.00 | — / — / —–— |
| stockfish_isolated / full-multi / mate | 5 / 1500 | 5 / 0 | 0.24 / 0.25 / 0.24–0.25 | 0.24 / 0.25 / 0.24–0.25 | 245.00 / 245.00 / 245.00–245.00 | 2,326,115.00 / 2,417,112.00 / 2,322,346.00–2,418,080.00 | — / — / —–— |
| cancel / full-multi / middlegame | 3 / 10000 | 5 / 0 | 0.30 / 0.31 / 0.29–0.31 | 0.30 / 0.31 / 0.29–0.31 | 13.00 / 13.80 / 12.00–14.00 | 1,917,534.00 / 1,966,734.20 / 1,844,637.00–1,969,257.00 | 0.15 / 0.18 / 0.12–0.18 |
| after_cancel / full-multi / opening | 1 / 150 | 5 / 0 | 0.25 / 0.25 / 0.24–0.25 | 0.25 / 0.25 / 0.24–0.25 | 17.00 / 18.00 / 17.00–18.00 | 1,672,513.00 / 1,709,308.00 / 1,653,420.00–1,717,580.00 | — / — / —–— |

Gli score UCI grezzi del laboratorio conservano il punto di vista del tratto alla radice; non sono l’API del prodotto normalizzata al Bianco.
NNUE: messaggi del motore e hash dei binari sono conservati. La ricerca reale verifica che la rete incorporata sia utilizzabile.

## 7. Prove simultanee

| Build / fase | n | Prima eval o TTFT ms | NPS o token/s | Input→frame ms |
| --- | --- | --- | --- | --- |
| full-single / stockfish_pair_isolated | 5 | 0.48 / 4.73 / 0.46–5.80 | 677,376.00 / 693,439.40 / 667,180.00–694,097.00 | 3.78 / 7.15 / 0.06–12.48 |
| full-single / concurrent | 5 | 0.39 / 0.42 / 0.33–0.43 | 629,133.00 / 642,990.60 / 590,819.00–644,836.00 | 3.72 / 7.34 / 0.07–8.81 |
| full-single / gemma_isolated | 10 | 122.05 / 131.18 / 111.78–131.31 | 24.23 / 24.52 / 24.03–24.52 | — |
| full-single / gemma_concurrent | 10 | 124.78 / 135.94 / 113.96–137.18 | 23.72 / 24.33 / 22.00–24.40 | — |
| full-multi / stockfish_pair_isolated | 5 | 0.42 / 2.99 / 0.37–3.63 | 1,531,311.00 / 1,555,186.80 / 1,487,816.00–1,557,127.00 | 3.79 / 7.65 / 0.05–8.49 |
| full-multi / concurrent | 5 | 0.44 / 0.86 / 0.43–0.96 | 1,358,996.00 / 1,413,866.00 / 1,303,869.00–1,415,190.00 | 3.75 / 7.66 / 0.08–8.12 |
| full-multi / gemma_isolated | 10 | 122.26 / 132.38 / 111.39–133.35 | 24.42 / 24.67 / 24.19–24.77 | — |
| full-multi / gemma_concurrent | 10 | 129.65 / 137.39 / 116.54–138.01 | 23.75 / 24.35 / 23.00–24.45 | — |

Coppie con sovrapposizione osservata ≥80%: 10 / 10.
Le finestre vengono alternate per limitare il bias di ordine. L’intervallo HTTP sovrapposto non dimostra l’utilizzo continuo della GPU.

Risorse di processo: `{"ollama_rss_peak_mib": 7742.984375, "chromium_rss_peak_mib": 2443.859375}`.
RSS non equivale a memoria unificata esclusiva e può contare pagine condivise più volte. I gruppi browser possono includere processi Chromium preesistenti. vm_stat/swapusage sono conservati quando leggibili; nessun valore mancante è sostituito con zero.

## 8. Configurazione raccomandata

```json
{
  "stockfish_threads": 2,
  "hash_mib": 64,
  "gemma_parallel_requests": 1,
  "num_ctx": 8192,
  "num_predict": 192,
  "basis": "Scelta fra i profili effettivamente provati: 2 thread solo con NPS concorrente >15% rispetto a 1 thread, input/frame p95 ≤100 ms, assenza di long task e telemetria di processo. Hash/contesto non ottimizzati con una sweep dedicata."
}
```

Priorità progettuale: interazione e analisi scacchistica; un solo job LLM alla volta e nessuna generazione speculativa.

## 9. Problemi e soluzioni

La sessione agente può negare rete e loopback. Il bootstrap e il runner possono essere eseguiti da un terminale con i permessi necessari, senza sudo o installazioni globali. Nessun pull Gemma automatico.
UCI viene drenato fino a bestmove; in caso di timeout la variante è interrotta e il Worker eliminato. Gli errori e i campioni incompleti restano nei raw.
Risolte tre incompatibilità del preflight: normalizzazione del bersaglio en passant fra le librerie, risoluzione della release Stockfish quando npm omette gitHead e riconoscimento del riempimento nero implicito degli SVG.

## 10. Limitazioni residue

Un Chromium automatizzato non certifica Safari, Firefox o dispositivi mobili reali. Lo screenshot a 360 px è una verifica preliminare delle dipendenze.
Chiusura stream: verificata lato client se misurata; rilascio effettivo GPU non dimostrato da questo evento. Nessun benchmark del coach definitivo o promessa di latenza del prodotto.
Privacy: lo snapshot esportato esclude ogni cronologia e metadato Git. Lo storico originario deve essere sostituito o ripulito separatamente prima di una pubblicazione anonima.
Il corpus temporizzato contiene sei posizioni originali rappresentative; la suite di conformità aggiunge 60 posizioni derivate legalmente, separate dalle sei categorie temporizzate.

## 11. Criteri di completamento

| Criterio | Stato | Evidenza richiesta |
| --- | --- | --- |
| Toolchain operativa | PASS | Node/npm locali, virtualenv e probe SQLite/import reali. |
| Gemma risponde attraverso Ollama | PASS | Tag esatto, cold/warm, schema, stream, errore e ripresa dopo chiusura client. |
| Stockfish WASM in Web Worker | PASS | Entrambe le build, UCI, PV, MultiPV, CP/matto, stop e ricerche consecutive. |
| Benchmark realmente eseguiti | PASS | Minimo 5 ripetizioni; almeno 540 ricerche isolate per la matrice completa. |
| Compatibilità dipendenze | PASS | Compilazione, test ASGI e browser con React/Chessground/Chess.js. |
| Licenze documentate | PASS | Inventari e attribuzioni delle copie effettivamente acquisite. |
| Concorrenza valutata | PASS | Almeno 10 coppie, copertura sovrapposizione delle richieste ≥80%; non equivale a prova GPU. |
| Ambiente riproducibile | PASS | Lock npm, lock Python con hash, Node fissato e ricevuta toolchain. |
| Documentazione aggiornata | PASS | Report automatico, comandi e limitazioni; nessun risultato mancante sostituito con zero. |
| Nessun impedimento tecnico per M1 | PASS | Non autorizza l’avvio di M1; richiede approvazione utente. |

## 12. Giudizio conclusivo

**PASS**. Tutti i gate automatici M0 sono soddisfatti.
M1 non viene avviata senza approvazione.
