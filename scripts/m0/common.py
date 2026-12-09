"""Shared measurement utilities; raw failures are retained, never imputed."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import platform
import statistics
import subprocess
import threading
import time

ROOT = Path(__file__).resolve().parents[2]
MODEL = 'gemma4:12b'


def protect_private_data() -> None:
    for path in [ROOT / '.cache', ROOT / 'benchmarks/runs']:
        path.mkdir(parents=True, exist_ok=True, mode=0o700)
        path.chmod(0o700)


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + '\n')
    temporary.replace(path)


def append_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('a') as stream:
        stream.write(json.dumps(data, ensure_ascii=False, allow_nan=False) + '\n')
        stream.flush()


def distribution(values) -> dict:
    xs = sorted(float(x) for x in values if isinstance(x, (float, int)) and not isinstance(x, bool) and math.isfinite(x))
    if not xs:
        return {'n': 0, 'min': None, 'median': None, 'p95': None, 'max': None}
    point = (len(xs) - 1) * .95
    lo, hi = math.floor(point), math.ceil(point)
    return {'n': len(xs), 'min': xs[0], 'median': statistics.median(xs),
            'p95': xs[lo] + (xs[hi] - xs[lo]) * (point - lo), 'max': xs[-1]}


def command(args: list[str], timeout: float = 10) -> dict:
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
        return {'ok': result.returncode == 0, 'exit_code': result.returncode,
                'stdout': result.stdout.strip(), 'stderr': result.stderr.strip()[:1000]}
    except (OSError, subprocess.SubprocessError) as error:
        return {'ok': False, 'error': f'{type(error).__name__}: {error}'}


def hardware() -> dict:
    data = {'platform': platform.platform(), 'machine': platform.machine(),
            'logical_cpus': os.cpu_count(), 'python': platform.python_version()}
    for label, key in [('ram_bytes', 'hw.memsize'), ('cpu_model', 'machdep.cpu.brand_string')]:
        result = command(['sysctl', '-n', key])
        data[label] = result['stdout'] if result['ok'] else None
        if not result['ok']:
            data[label + '_unavailable'] = result.get('stderr') or result.get('error')
    return data


class ResourceSampler:
    """Host observations, not GPU attribution. Sampling itself has overhead.

    RSS can double-count shared pages. Browser totals include other matching
    Chromium processes; raw process lists/arguments are not persisted.
    """
    def __init__(self, path: Path, interval: float = 1.0):
        self.path, self.interval = path, interval
        self.stop_event = threading.Event()
        self.thread = threading.Thread(target=self._loop, daemon=True)

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *_):
        self.stop_event.set()
        self.thread.join(timeout=8)

    def _loop(self):
        while not self.stop_event.is_set():
            result = command(['ps', '-axo', 'rss=,pcpu=,comm='], timeout=3)
            groups = defaultdict(lambda: {'rss_kib': 0, 'cpu_percent': 0., 'processes': 0})
            if result['ok']:
                for line in result['stdout'].splitlines():
                    parts = line.strip().split(None, 2)
                    if len(parts) != 3:
                        continue
                    name = parts[2].lower()
                    group = 'ollama' if 'ollama' in name else 'chromium' if any(k in name for k in ['chromium', 'chrome-headless', 'chrome helper']) else None
                    if group:
                        try:
                            groups[group]['rss_kib'] += int(parts[0])
                            groups[group]['cpu_percent'] += float(parts[1])
                            groups[group]['processes'] += 1
                        except ValueError:
                            pass
            sample = {'timestamp': now(), 'wall_ms': time.time_ns() / 1e6,
                      'interval_s': self.interval, 'process_measurement_available': result['ok'],
                      'groups': dict(groups) if result['ok'] else None}
            if not result['ok']:
                sample['unavailable'] = result.get('stderr') or result.get('error')
            if platform.system() == 'Darwin':
                vm = command(['vm_stat'], timeout=3)
                swap = command(['sysctl', '-n', 'vm.swapusage'], timeout=3)
                sample['vm_stat'] = vm['stdout'] if vm['ok'] else None
                sample['swapusage'] = swap['stdout'] if swap['ok'] else None
            append_json(self.path, sample)
            self.stop_event.wait(self.interval)
