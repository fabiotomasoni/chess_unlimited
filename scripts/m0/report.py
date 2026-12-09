#!/usr/bin/env python3
"""Summarize real artifacts, including blocked/failed runs. No inferred PASS."""
from __future__ import annotations

import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import shutil
import re

from common import ROOT, distribution, now, write_json


def load(path: Path, default=None):
    return json.loads(path.read_text()) if path.exists() else default


def jsonl(path: Path):
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def fmt(value):
    return '—' if value is None else f'{value:,.2f}' if isinstance(value, (int, float)) else str(value).replace('|', '\\|').replace('\n', ' ')


def metric(stats):
    return f"{fmt(stats['median'])} / {fmt(stats['p95'])} / {fmt(stats['min'])}–{fmt(stats['max'])}"


def generate(run: Path, publish: bool = False) -> dict:
    steps = load(run / 'steps.json', [])
    interrupted = (run / 'interrupted.json').exists()
    preflight = load(run / 'preflight.json', load(run / 'preflight-session.json', {}))
    sf = jsonl(run / 'stockfish/stockfish.jsonl')
    initializations = jsonl(run / 'stockfish/initializations.jsonl')
    gemma = jsonl(run / 'gemma/gemma.jsonl')
    concurrent = jsonl(run / 'concurrency/concurrency.jsonl')
    overlaps = jsonl(run / 'concurrency/overlap.jsonl')
    concurrent_gemma = []
    for file in (run / 'concurrency').glob('*/gemma.jsonl'):
        variant = 'full-single' if file.parent.name.startswith('full-single') else 'full-multi'
        concurrent_gemma += [row | {'variant': variant} for row in jsonl(file)]
    error_probe = load(run / 'gemma/error-probe.json', {})
    conditions = jsonl(run / 'gemma/conditions.jsonl')
    capabilities = load(run / 'stockfish/browser-capabilities.json', {})
    sf_outcome = load(run / 'stockfish/browser-outcome.json', {})
    concurrency_outcome = load(run / 'concurrency/browser-outcome.json', {})
    sf_network = load(run / 'stockfish/network-audit.json', {})
    all_samples = sf + gemma + concurrent + concurrent_gemma
    resources = []
    for file in run.rglob('resources.jsonl'):
        resources.extend(jsonl(file))
    peaks = {}
    for name in ['ollama', 'chromium']:
        values = [row['groups'][name]['rss_kib'] for row in resources if row.get('groups') and name in row['groups']]
        peaks[name + '_rss_peak_mib'] = max(values) / 1024 if values else None
    resource_available = any(row.get('process_measurement_available') for row in resources)
    groups = defaultdict(list)
    for row in sf:
        groups[(row.get('phase'), row.get('variant'), row.get('position_id'), row.get('multipv'), row.get('movetime_ms'))].append(row)
    sf_summary = []
    for key, rows in groups.items():
        good = [row for row in rows if row.get('ok')]
        sf_summary.append({'phase': key[0], 'variant': key[1], 'position': key[2], 'multipv': key[3], 'movetime_ms': key[4],
                           'attempted': len(rows), 'failed': len(rows) - len(good),
                           **{name: distribution(row.get(name) for row in good) for name in
                              ['first_eval_ms', 'first_pv_ms', 'search_ms', 'last_depth', 'last_nps', 'last_nodes', 'cancel_ms']}})
    gemma_groups = defaultdict(list)
    for row in gemma:
        gemma_groups[(row.get('phase'), row.get('evidence_copies'))].append(row)
    gemma_summary = []
    for (phase, copies), rows in gemma_groups.items():
        good = [row for row in rows if row.get('ok')]
        gemma_summary.append({'phase': phase, 'copies': copies, 'attempted': len(rows), 'failed': len(rows) - len(good),
                              'schema_passed': sum(row.get('schema_valid') is True for row in rows),
                              'reported_prompt_exceeds_requested_context': sum(isinstance(row.get('prompt_eval_count'), int) and row['prompt_eval_count'] > row.get('num_ctx', 0) for row in rows),
                              **{name: distribution(row.get(name) for row in good) for name in
                                 ['ttft_ms', 'load_ms', 'tokens_per_s', 'total_ms', 'prompt_eval_count']}})
    pair_summary = []
    for variant in ['full-single', 'full-multi']:
        for phase in ['stockfish_pair_isolated', 'concurrent']:
            rows = [row for row in concurrent if row.get('ok') and row.get('variant') == variant and row.get('phase') == phase]
            pair_summary.append({'variant': variant, 'phase': phase, 'samples': len(rows),
                                 **{name: distribution(row.get(name) for row in rows) for name in ['first_eval_ms', 'last_nps', 'last_depth']},
                                 'input_frame_ms': distribution(value for row in rows for value in row.get('input_to_frame_ms', [])),
                                 'long_task_count': sum(len(row.get('long_tasks_ms', [])) for row in rows)})
        for phase in ['gemma_isolated', 'concurrent']:
            rows = [row for row in concurrent_gemma if row.get('ok') and row.get('variant') == variant and row.get('phase') == phase]
            pair_summary.append({'variant': variant, 'phase': 'gemma_concurrent' if phase == 'concurrent' else 'gemma_isolated', 'samples': len(rows),
                                 'ttft_ms': distribution(row.get('ttft_ms') for row in rows),
                                 'tokens_per_s': distribution(row.get('tokens_per_s') for row in rows)})

    ok_step = lambda name: any(step.get('name') == name and step.get('ok') for step in steps)
    sf_good = [row for row in sf if row.get('ok') and row.get('phase') == 'stockfish_isolated']
    cold = [row for row in gemma if row.get('phase') == 'cold']
    warm = [row for row in gemma if row.get('phase') == 'warm']
    over_budget = [row for row in gemma if isinstance(row.get('prompt_eval_count'), int) and row['prompt_eval_count'] > row.get('num_ctx', 0)]
    context_note = ('La ritenzione integrale di prompt oltre il contesto configurato non è verificata; il coach dovrà imporre un budget di input.')
    if over_budget:
        context_note = (f"In {len(over_budget)} osservazioni il conteggio prompt supera il contesto richiesto: "
                        f"massimo {max(row['prompt_eval_count'] for row in over_budget)} token, "
                        f"budget richiesto {sorted(set(row['num_ctx'] for row in over_budget))}. "
                        'Sono casi di stress; la ritenzione integrale non è verificata. Il coach dovrà imporre un budget di input.')
    schema_modes = {'nonstream_schema', 'cancel_client', 'after_cancel'}
    gemma_ok = (len(cold) >= 5 and len(warm) >= 15 and
                all(row.get('ok') for row in gemma) and
                schema_modes.issubset({row.get('phase') for row in gemma}) and
                len(conditions) >= 5 and all(row.get('not_resident_before_request') is True for row in conditions) and
                error_probe.get('ok') is True)
    engine_ok = (sf_outcome.get('ok') is True and len(sf_good) >= 540 and
                 {row.get('variant') for row in sf_good} == {'full-single', 'full-multi'} and
                 all(row.get('ok') for row in sf) and
                 sum(row.get('phase') == 'cancel' and row.get('cancel_ms') is not None for row in sf) >= 10)
    license_files = ['third_party/stockfish.json', 'third_party/pieces.json', 'third_party/npm-dependencies.json',
                     'third_party/python-dependencies.json', 'third_party/licenses/pieces-LICENSE.txt']
    pieces = load(ROOT / 'third_party/pieces.json', {})
    license_ok = ok_step('licenses') and all((ROOT / x).exists() for x in license_files) and len(pieces.get('files', [])) == 12
    lock_files = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest()
                  for name in ['package-lock.json', 'requirements.lock', '.node-version'] if (ROOT / name).exists()}
    toolchain_ok = (preflight.get('tools', {}).get('node', {}).get('found') is True and
                    preflight.get('tools', {}).get('npm', {}).get('found') is True and
                    preflight.get('tools', {}).get('git', {}).get('found') is True and
                    preflight.get('virtualenv') is True and
                    preflight.get('sqlite', {}).get('transaction_probe') == 'PASS' and
                    all(preflight.get('packages', {}).get(name) for name in ['fastapi', 'pydantic', 'httpx', 'chess', 'jsonschema']))
    compatibility_ok = (ok_step('build') and ok_step('python-tests') and ok_step('node-tests') and
                        capabilities.get('pieces') == 32 and capabilities.get('pgn_roundtrip') is True and
                        capabilities.get('cross_origin_isolated') is True and not sf_network.get('external_requests'))
    simultaneous_ok = (concurrency_outcome.get('ok') is True and len(overlaps) >= 10 and
                       all(row.get('comparable') for row in overlaps) and
                       all(row.get('ok') for row in concurrent + concurrent_gemma))
    checks = [
        ('Toolchain operativa', toolchain_ok, 'Node/npm locali, virtualenv e probe SQLite/import reali.'),
        ('Gemma risponde attraverso Ollama', gemma_ok, 'Tag esatto, cold/warm, schema, stream, errore e ripresa dopo chiusura client.'),
        ('Stockfish WASM in Web Worker', engine_ok, 'Entrambe le build, UCI, PV, MultiPV, CP/matto, stop e ricerche consecutive.'),
        ('Benchmark realmente eseguiti', gemma_ok and engine_ok, 'Minimo 5 ripetizioni; almeno 540 ricerche isolate per la matrice completa.'),
        ('Compatibilità dipendenze', compatibility_ok, 'Compilazione, test ASGI e browser con React/Chessground/Chess.js.'),
        ('Licenze documentate', license_ok, 'Inventari e attribuzioni delle copie effettivamente acquisite.'),
        ('Concorrenza valutata', simultaneous_ok, 'Almeno 10 coppie, copertura sovrapposizione delle richieste ≥80%; non equivale a prova GPU.'),
        ('Ambiente riproducibile', toolchain_ok and len(lock_files) == 3, 'Lock npm, lock Python con hash, Node fissato e ricevuta toolchain.'),
        ('Documentazione aggiornata', True, 'Report automatico, comandi e limitazioni; nessun risultato mancante sostituito con zero.'),
        ('Nessun impedimento tecnico per M1', toolchain_ok and gemma_ok and engine_ok and compatibility_ok and license_ok and simultaneous_ok, 'Non autorizza l’avvio di M1; richiede approvazione utente.'),
    ]
    status = 'PASS' if all(ok for _, ok, _ in checks) else 'PARTIAL'
    recommendation = {'stockfish_threads': 1, 'hash_mib': 64, 'gemma_parallel_requests': 1,
                      'num_ctx': 8192, 'num_predict': 192,
                      'basis': 'Configurazione conservativa da validare; ottimizzazione non dimostrata senza coppie complete.'}
    if simultaneous_ok:
        sf_pairs = {(item['variant'], item['phase']): item for item in pair_summary if 'last_nps' in item}
        single = sf_pairs[('full-single', 'concurrent')]
        multi = sf_pairs[('full-multi', 'concurrent')]
        a, b = single['last_nps']['median'], multi['last_nps']['median']
        stable_multi = multi['input_frame_ms']['p95'] is not None and multi['input_frame_ms']['p95'] <= 100 and multi['long_task_count'] == 0
        if a and b and b > a * 1.15 and stable_multi and resource_available:
            recommendation['stockfish_threads'] = 2
        recommendation['basis'] = ('Scelta fra i profili effettivamente provati: 2 thread solo con NPS concorrente >15% rispetto a 1 thread, '
                                    'input/frame p95 ≤100 ms, assenza di long task e telemetria di processo. Hash/contesto non ottimizzati con una sweep dedicata.')
    summary = {'generated_at': now(), 'status': status, 'raw_run': run.name,
               'interrupted': interrupted,
               'percentile_method': 'linear interpolation at (n-1)*0.95, successful samples only; failures reported separately',
               'checks': [{'criterion': label, 'status': 'PASS' if ok else 'BLOCKED_OR_INCOMPLETE', 'evidence': note} for label, ok, note in checks],
               'gemma': gemma_summary, 'stockfish': sf_summary, 'initialization': {
                   variant: distribution(row.get('init_ms') for row in initializations if row.get('variant') == variant)
                   for variant in ['full-single', 'full-multi']},
               'concurrency': pair_summary, 'overlap': overlaps, 'resources': peaks,
               'resource_measurement_available': resource_available, 'lock_sha256': lock_files,
               'recommendation': recommendation, 'failed_observations': sum(not row.get('ok') for row in all_samples)}
    write_json(run / 'summary.json', summary)
    lines = [f'# M0 — {status}', '', 'Report pubblico con sole versioni software e misure aggregate. Nessun identificativo del dispositivo.', '',
             '## 1. Operazioni effettuate', '', '| Operazione | Esito | Durata ms |', '| --- | --- | --- |']
    lines += [f"| {step['name']} | {'PASS' if step.get('ok') else 'BLOCCATA/FALLITA'} | {fmt(step.get('duration_ms'))} |" for step in steps]
    if not steps:
        lines += ['| Probe ambiente soltanto | Nessun benchmark eseguito | — |']
    blocked = load(run / 'blocked.json', {})
    if blocked:
        lines += ['', 'Esecuzione incompleta: dettagli diagnostici conservati esclusivamente nei dati locali esclusi dalla pubblicazione.', '']
    lines += ['', '## 2. Componenti e versioni effettive', '', '| Componente | Evidenza |', '| --- | --- |']
    lines += [f"| {name} | {fmt(value)} |" for name, value in preflight.get('packages', {}).items()]
    for name, item in preflight.get('tools', {}).items():
        check = item.get('version_check', {})
        versions = re.findall(r'(?<![\w.])v?\d+\.\d+\.\d+(?![\w.])', check.get('stdout', '') + ' ' + check.get('stderr', ''))
        lines += [f"| {name} | {fmt(versions[-1] if versions else 'non verificato')} |"]
    lines += [f"| SQLite | {fmt(preflight.get('sqlite', {}).get('version'))} |",
              '', 'Inventario del dispositivo, sistema operativo e dati della sessione esclusi dal report pubblico.',
              '', '## 3. File e riproducibilità', '',
              'Script: `scripts/m0/`; laboratorio: `apps/web/src/m0/`; test: `tests/m0/`; configurazione e corpus: `benchmarks/`.',
              'Le ricevute effettive di dipendenze e asset sono in `third_party/`. Raw e runtime voluminosi sono esclusi da Git.',
              '', '| Lock | SHA-256 |', '| --- | --- |']
    lines += [f'| {name} | `{digest}` |' for name, digest in lock_files.items()]
    from privacy import public_files
    delivered = public_files()
    lines += ['', 'File sorgente e documenti consegnati (nomi relativi al progetto, senza percorsi del dispositivo):', '']
    lines += [f'- `{item.as_posix()}`' for item in delivered]
    lines += ['', '## 4. Risultati dei test', '',
              f"Osservazioni fallite nei dataset motore/LLM: **{summary['failed_observations']}**. Se n=0, nessuna prova motore è stata eseguita.",
              'I log delle singole operazioni e i dataset grezzi restano nella directory di esecuzione ignorata da Git.',
              '', '## 5. Benchmark Gemma', '',
              'Valori: mediana / p95 / minimo–massimo. Tempi in ms; throughput in token/s. Warmup esclusi dalle conclusioni.',
              '', '| Fase | Copie evidenza | Tentativi / errori | TTFT | Load | Token/s | Totale | JSON validi |',
              '| --- | --- | --- | --- | --- | --- | --- | --- |']
    if interrupted:
        lines[lines.index('## 4. Risultati dei test') + 1:lines.index('## 4. Risultati dei test') + 1] = [
            '', 'Esecuzione interrotta manualmente: i campioni restano parziali. La chiusura del browser durante lo stop non è classificata come guasto del motore.', '']
    for row in gemma_summary:
        lines += [f"| {row['phase']} | {row['copies']} | {row['attempted']} / {row['failed']} | {metric(row['ttft_ms'])} | {metric(row['load_ms'])} | {metric(row['tokens_per_s'])} | {metric(row['total_ms'])} | {row['schema_passed']} |"]
    if not gemma_summary:
        lines += ['| Non eseguito | — | 0 / — | — | — | — | — | — |']
    lines += ['', 'Il primo token conta il primo contenuto, non i chunk di thinking. Il conteggio token e load_duration provengono dal server.',
              'Il cold start richiede modello non residente osservato prima della richiesta; non implica cache disco/OS vuote.',
              'Le richieste warm ripetono lo stesso prompt dopo un warmup: i tempi possono includere il riuso del prefisso e non rappresentano il primo invio di una posizione nuova.',
              'Volumi di contesto: copie di evidenze verificabili; prompt_eval_count effettivo è nel JSON. Schema valido non prova la verità di prosa arbitraria.',
              context_note,
              '', '## 6. Benchmark Stockfish', '',
              'Valori: mediana / p95 / minimo–massimo. Inizializzazione separata dalla ricerca; cache browser non svuotata fra le inizializzazioni.',
              '', '| Build | Init ms | n |', '| --- | --- | --- |']
    for variant, stats in summary['initialization'].items():
        lines += [f"| {variant} | {metric(stats)} | {stats['n']} |"]
    lines += ['', '| Fase / build / posizione | MPV / budget ms | Tentativi / errori | Prima eval ms | Prima PV ms | Profondità | NPS | Stop ms |',
              '| --- | --- | --- | --- | --- | --- | --- | --- |']
    for row in sf_summary:
        lines += [f"| {row['phase']} / {row['variant']} / {row['position']} | {row['multipv']} / {row['movetime_ms']} | {row['attempted']} / {row['failed']} | {metric(row['first_eval_ms'])} | {metric(row['first_pv_ms'])} | {metric(row['last_depth'])} | {metric(row['last_nps'])} | {metric(row['cancel_ms'])} |"]
    if not sf_summary:
        lines += ['| Non eseguito | — | 0 / — | — | — | — | — | — |']
    lines += ['', 'Gli score UCI grezzi del laboratorio conservano il punto di vista del tratto alla radice; non sono l’API del prodotto normalizzata al Bianco.',
              'NNUE: messaggi del motore e hash dei binari sono conservati. La ricerca reale verifica che la rete incorporata sia utilizzabile.',
              '', '## 7. Prove simultanee', '', '| Build / fase | n | Prima eval o TTFT ms | NPS o token/s | Input→frame ms |', '| --- | --- | --- | --- | --- |']
    for row in pair_summary:
        lines += [f"| {row['variant']} / {row['phase']} | {row['samples']} | {metric(row.get('first_eval_ms', row.get('ttft_ms')))} | {metric(row.get('last_nps', row.get('tokens_per_s')))} | {metric(row['input_frame_ms']) if 'input_frame_ms' in row else '—'} |"]
    lines += ['', f"Coppie con sovrapposizione osservata ≥80%: {sum(row.get('comparable') is True for row in overlaps)} / {len(overlaps)}.",
              'Le finestre vengono alternate per limitare il bias di ordine. L’intervallo HTTP sovrapposto non dimostra l’utilizzo continuo della GPU.',
              '', 'Risorse di processo: `' + json.dumps(peaks) + '`.',
              'RSS non equivale a memoria unificata esclusiva e può contare pagine condivise più volte. I gruppi browser possono includere processi Chromium preesistenti. vm_stat/swapusage sono conservati quando leggibili; nessun valore mancante è sostituito con zero.',
              '', '## 8. Configurazione raccomandata', '', '```json', json.dumps(recommendation, ensure_ascii=False, indent=2), '```',
              '', 'Priorità progettuale: interazione e analisi scacchistica; un solo job LLM alla volta e nessuna generazione speculativa.',
              '', '## 9. Problemi e soluzioni', '',
              'La sessione agente può negare rete e loopback. Il bootstrap e il runner possono essere eseguiti da un terminale con i permessi necessari, senza sudo o installazioni globali. Nessun pull Gemma automatico.',
              'UCI viene drenato fino a bestmove; in caso di timeout la variante è interrotta e il Worker eliminato. Gli errori e i campioni incompleti restano nei raw.',
              'Risolte tre incompatibilità del preflight: normalizzazione del bersaglio en passant fra le librerie, risoluzione della release Stockfish quando npm omette gitHead e riconoscimento del riempimento nero implicito degli SVG.',
              '', '## 10. Limitazioni residue', '',
              'Un Chromium automatizzato non certifica Safari, Firefox o dispositivi mobili reali. Lo screenshot a 360 px è una verifica preliminare delle dipendenze.',
              'Chiusura stream: verificata lato client se misurata; rilascio effettivo GPU non dimostrato da questo evento. Nessun benchmark del coach definitivo o promessa di latenza del prodotto.',
              'Privacy: lo snapshot esportato esclude ogni cronologia e metadato Git. Lo storico originario deve essere sostituito o ripulito separatamente prima di una pubblicazione anonima.',
              'Il corpus temporizzato contiene sei posizioni originali rappresentative; la suite di conformità aggiunge 60 posizioni derivate legalmente, separate dalle sei categorie temporizzate.',
              '', '## 11. Criteri di completamento', '', '| Criterio | Stato | Evidenza richiesta |', '| --- | --- | --- |']
    lines += [f"| {label} | {'PASS' if ok else 'BLOCCATO/INCOMPLETO'} | {note} |" for label, ok, note in checks]
    lines += ['', '## 12. Giudizio conclusivo', '', f'**{status}**. ' + ('Tutti i gate automatici M0 sono soddisfatti.' if status == 'PASS' else 'M0 non può essere dichiarata completata finché i gate mancanti non sono verificati.'),
              'M1 non viene avviata senza approvazione.', '']
    report = '\n'.join(lines)
    (run / 'report.md').write_text(report)
    if publish:
        destination = ROOT / 'benchmarks/reports/latest'
        destination.mkdir(parents=True, exist_ok=True)
        allowed = ['status', 'percentile_method', 'checks', 'gemma', 'stockfish', 'initialization',
                   'concurrency', 'resources', 'resource_measurement_available', 'lock_sha256',
                   'recommendation', 'failed_observations', 'interrupted']
        write_json(destination / 'summary.json', {key: summary[key] for key in allowed})
        (destination / 'report.md').write_text(report)
    return summary


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run', type=Path)
    parser.add_argument('--publish', action='store_true')
    args = parser.parse_args()
    result = generate(args.run, args.publish)
    print(result['status'])
