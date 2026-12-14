"""Check public Python package coordinates against PyPI's advisory metadata."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
from urllib.error import URLError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]


def check(pair):
    name, version = pair
    try:
        with urlopen(f'https://pypi.org/pypi/{name}/{version}/json', timeout=6) as response:
            issues = json.load(response)['vulnerabilities']
    except (URLError, TimeoutError, KeyError, ValueError):
        return {'name': name, 'version': version, 'status': 'BLOCKED'}
    return {'name': name, 'version': version, 'status': 'ADVISORY' if issues else 'CLEAR',
            'ids': sorted({issue['id'] for issue in issues if not issue.get('withdrawn')})}


if __name__ == '__main__':
    coordinates = re.findall(r'^([\w.-]+)==([\w.+-]+)\s', (ROOT / 'requirements.lock').read_text(), re.MULTILINE)
    if not coordinates:
        raise SystemExit('NO_LOCK_COORDINATES')
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(check, coordinates))
    print(json.dumps(results, indent=2))
    raise SystemExit(1 if any(row.get('ids') for row in results) else 2 if any(
        row['status'] == 'BLOCKED' for row in results) else 0)
