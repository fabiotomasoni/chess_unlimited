"""Regression tests for publication boundaries; not benchmark observations."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts/m0'))
from report import generate
from privacy import report_keys
from svg_check import paints


def test_report_omits_device_inventory_and_private_error_details(tmp_path):
    fixture = {'hardware': {'platform': 'PRIVATE_SENTINEL', 'cpu_model': 'PRIVATE_SENTINEL'},
               'tools': {'node': {'path': 'PRIVATE_SENTINEL', 'version_check': {'stdout': 'v24.24.0'}}},
               'packages': {}, 'sqlite': {}}
    (tmp_path / 'preflight.json').write_text(json.dumps(fixture))
    (tmp_path / 'blocked.json').write_text(json.dumps({'error': 'PRIVATE_SENTINEL'}))
    result = generate(tmp_path)
    rendered = (tmp_path / 'report.md').read_text()
    assert 'PRIVATE_SENTINEL' not in rendered
    assert tmp_path.name not in rendered
    assert result['status'] == 'PARTIAL'
    assert 'Non eseguito' in rendered


def test_forbidden_report_fields_are_detected_recursively():
    assert report_keys({'safe': [{'user_agent': 'do not publish'}]}) == ['safe.user_agent']
    assert not report_keys({'status': 'PARTIAL', 'samples': 0, 'metric': {'median': None}})


def test_interrupted_run_is_explicitly_partial(tmp_path):
    (tmp_path / 'interrupted.json').write_text('{"reason":"manual_interrupt"}')
    result = generate(tmp_path)
    assert result['status'] == 'PARTIAL'
    assert result['interrupted'] is True
    assert 'interrotta manualmente' in (tmp_path / 'report.md').read_text()


def test_svg_implicit_black_is_a_solid_fill():
    svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0 L10 0 L10 10 Z"/></svg>'
    assert paints(svg)[0]['fill'] == 'black'


def test_svg_group_none_is_inherited_but_overridable():
    svg = '<svg xmlns="http://www.w3.org/2000/svg"><g fill="none"><path d="M0 0 L1 1"/><circle fill="#fff" stroke="#000" r="1"/></g></svg>'
    result = paints(svg)
    assert len(result) == 1 and result[0]['fill'] == '#fff'
