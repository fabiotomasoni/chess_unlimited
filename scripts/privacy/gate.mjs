/** Portable npm gate, preferring the project's reproducible Python environment. */
import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const python=existsSync('.venv/bin/python')?'.venv/bin/python':existsSync('.venv/Scripts/python.exe')?'.venv/Scripts/python.exe':'python3';
const result=spawnSync(python,['scripts/privacy/audit.py',...process.argv.slice(2)],{stdio:'inherit'});
process.exit(result.status??1);
