#!/usr/bin/env python3
"""Check SVG paint inheritance, including SVG's implicit black fill."""
from __future__ import annotations

import json
from pathlib import Path
import xml.etree.ElementTree as ET

from common import ROOT


def paints(svg: str) -> list[dict]:
    if '<!ENTITY' in svg or '<script' in svg.lower():
        raise ValueError('Active SVG content not allowed')
    root = ET.fromstring(svg)
    result = []

    def visit(element, inherited):
        style = dict(inherited)
        for key in ['fill', 'stroke', 'opacity', 'fill-opacity']:
            if key in element.attrib:
                style[key] = element.attrib[key]
        for item in element.attrib.get('style', '').split(';'):
            key, separator, value = item.partition(':')
            if separator:
                style[key.strip()] = value.strip()
        tag = element.tag.rsplit('}', 1)[-1]
        if tag in {'path', 'circle', 'ellipse', 'rect', 'polygon'}:
            if style.get('fill', 'black').lower() != 'none' and float(style.get('opacity', '1')) > 0 and float(style.get('fill-opacity', '1')) > 0:
                result.append({'shape': tag, 'fill': style.get('fill', 'black').lower(), 'stroke': style.get('stroke', 'none').lower()})
        for child in element:
            visit(child, style)
    visit(root, {'fill': 'black', 'stroke': 'none'})
    return result


def check():
    directory = ROOT / 'apps/web/public/pieces/classic'
    rows = []
    for side in ['w', 'b']:
        for role in ['K', 'Q', 'R', 'B', 'N', 'P']:
            name = side + role + '.svg'
            items = paints((directory / name).read_text())
            expected = {'white', '#fff', '#ffffff'} if side == 'w' else {'black', '#000', '#000000'}
            assert any(item['fill'] in expected for item in items), name
            if side == 'w':
                assert any(item['stroke'] in {'black', '#000', '#000000'} for item in items), name
            rows.append({'piece': name, 'solid_shapes': len(items)})
    return rows


if __name__ == '__main__':
    print(json.dumps({'svg_paint_probe': 'PASS', 'pieces': check()}))
