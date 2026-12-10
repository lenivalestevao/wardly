import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

// Persistent pause state: global switch + per-contact pauses.
export class State {
  constructor(file) {
    this.file = file;
    this.data = { globalOn: true, paused: {} };
    if (file && existsSync(file)) {
      try {
        this.data = { ...this.data, ...JSON.parse(readFileSync(file, 'utf8')) };
      } catch { /* corrupt file: start fresh */ }
    }
  }
  save() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
  get globalOn() { return this.data.globalOn; }
  setGlobal(on) { this.data.globalOn = !!on; this.save(); }
  isPaused(id) { return !!this.data.paused[id]; }
  pause(id) { this.data.paused[id] = Date.now(); this.save(); }
  resume(id) { delete this.data.paused[id]; this.save(); }
  pausedCount() { return Object.keys(this.data.paused).length; }
  shouldReply(id) { return this.data.globalOn && !this.isPaused(id); }
}
