// Creates a local Python virtualenv and installs python/requirements.txt.
// Never fails the npm install: prints a hint instead.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const venv = join(root, '.venv');
const win = process.platform === 'win32';
export const venvPython = join(venv, win ? 'Scripts' : 'bin', win ? 'python.exe' : 'python');

function run(cmd, args) {
  return spawnSync(cmd, args, { stdio: 'inherit', cwd: root });
}

function main() {
  const candidates = win ? ['py', 'python', 'python3'] : ['python3', 'python'];
  const py = candidates.find((c) => spawnSync(c, ['--version']).status === 0);
  if (!py) {
    console.warn('[wardly] Python 3.9+ not found. Install it, then run: npm run postinstall');
    return;
  }
  if (!existsSync(venvPython)) {
    console.log('[wardly] creating Python virtualenv...');
    if (run(py, ['-m', 'venv', venv]).status !== 0) {
      console.warn('[wardly] could not create the virtualenv (on Debian/Ubuntu: apt install python3-venv).');
      return;
    }
  }
  console.log('[wardly] installing Python dependencies...');
  const r = run(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', join(root, 'python', 'requirements.txt')]);
  if (r.status !== 0) console.warn('[wardly] pip install failed. Check your connection and run: npm run postinstall');
  else console.log('[wardly] Python ready. Next: npx wardly setup');
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('setup-python.mjs')) main();
