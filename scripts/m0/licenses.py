#!/usr/bin/env python3
"""Inventory actual installed Python packages, preserving their notices."""
import importlib.metadata
from pathlib import Path
import re

from common import ROOT, write_json


def collect():
    rows = []
    for package in importlib.metadata.distributions():
        name, version = package.metadata['Name'], package.version
        if name.lower() == 'pip':
            continue
        target = ROOT / 'third_party/licenses/python' / re.sub(r'[^A-Za-z0-9._-]', '_', name)
        notices = []
        for file in package.files or []:
            label = str(file).lower()
            if ('dist-info/licenses/' in label or
                ('dist-info/' in label and re.search(r'/(license|copying|notice)(\.[^/]*)?$', label))):
                source = Path(package.locate_file(file))
                if source.is_file():
                    target.mkdir(parents=True, exist_ok=True)
                    dest = target / source.name
                    dest.write_bytes(source.read_bytes())
                    notices.append(str(dest.relative_to(ROOT)))
        rows.append({'name': name, 'version': version,
                     'license_expression': package.metadata.get('License-Expression'),
                     'license': package.metadata.get('License'),
                     'classifiers': [x for x in package.metadata.get_all('Classifier', []) if x.startswith('License')],
                     'project_urls': package.metadata.get_all('Project-URL', []), 'notices': notices})
    write_json(ROOT / 'third_party/python-dependencies.json', sorted(rows, key=lambda x: x['name'].lower()))
    return rows


if __name__ == '__main__':
    print('Python licenses inventoried:', len(collect()))
