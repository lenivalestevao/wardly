import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function pythonBin() {
  const win = process.platform === 'win32';
  const venv = join(root, '.venv', win ? 'Scripts' : 'bin', win ? 'python.exe' : 'python');
  return existsSync(venv) ? venv : win ? 'python' : 'python3';
}

// Persistent Python child; one JSON line in, one JSON line out.
export class BrainClient {
  constructor(config, { python = pythonBin(), script = join(root, 'python', 'brain.py'), timeoutMs = 90_000 } = {}) {
    this.timeoutMs = timeoutMs;
    this.pending = new Map();
    this.nextId = 1;
    this.proc = spawn(python, ['-I', script, JSON.stringify(config)], { stdio: ['pipe', 'pipe', 'inherit'] });
    createInterface({ input: this.proc.stdout }).on('line', (line) => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      const p = this.pending.get(msg.id);
      if (p) { clearTimeout(p.timer); this.pending.delete(msg.id); p.resolve(msg); }
    });
    this.proc.on('exit', () => {
      for (const [, p] of this.pending) { clearTimeout(p.timer); p.reject(new Error('brain process exited')); }
      this.pending.clear();
    });
  }
  request(payload) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('brain timeout')); }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(JSON.stringify({ id, ...payload }) + '\n');
    });
  }
  ping() { return this.request({ cmd: 'ping' }); }
  reply(args) { return this.request({ cmd: 'reply', ...args }); }
  close() { this.proc.kill(); }
}
