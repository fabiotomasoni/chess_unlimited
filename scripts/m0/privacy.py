#!/usr/bin/env python3
"""M0 compatibility entry point for the shared privacy gate."""
from pathlib import Path
import runpy
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from scripts.privacy.audit import audit, export_source, public_files, report_keys

if __name__ == '__main__':
    runpy.run_module('scripts.privacy.audit', run_name='__main__')
