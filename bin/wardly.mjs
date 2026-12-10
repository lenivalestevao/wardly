#!/usr/bin/env node
import { loadConfig, CONFIG_FILE, STATE_FILE, AUTH_DIR } from '../src/config.mjs';
import { State } from '../src/state.mjs';

const cmd = process.argv[2] || 'help';

const HELP = `Wardly: private AI auto-reply for WhatsApp (local, with Ollama)

  wardly setup     configure family, blocked data, languages, model
  wardly start     connect to WhatsApp and start replying
  wardly doctor    check Python, Ollama and config
  wardly status    show config path and paused contacts

In WhatsApp (your own chat): "!wardly off" / "!wardly on" / "!wardly status".
In a contact's chat: "!wardly on" resumes that contact.`;

async function doctor() {
  const { spawnSync } = await import('node:child_process');
  const { pythonBin } = await import('../src/brain.mjs');
  const py = spawnSync(pythonBin(), ['--version']);
  console.log(`python: ${py.status === 0 ? String(py.stdout || py.stderr).trim() : 'NOT FOUND'}`);
  const req = spawnSync(pythonBin(), ['-c', 'import requests']);
  console.log(`python deps: ${req.status === 0 ? 'ok' : 'missing (run: npm run postinstall)'}`);
  const cfg = loadConfig();
  console.log(`config: ${cfg ? CONFIG_FILE : 'missing (run: wardly setup)'}`);
  if (cfg) {
    try {
      const r = await fetch(`${cfg.ollama.host}/api/tags`);
      const names = (await r.json()).models?.map((m) => m.name) || [];
      const has = names.some((n) => n.startsWith(cfg.ollama.model));
      console.log(`ollama: reachable; model ${cfg.ollama.model} ${has ? 'installed' : `NOT installed (run: ollama pull ${cfg.ollama.model})`}`);
    } catch {
      console.log(`ollama: NOT reachable at ${cfg.ollama.host} (install from https://ollama.com and start it)`);
    }
  }
}

async function start() {
  const cfg = loadConfig();
  if (!cfg) { console.error('No config yet. Run: wardly setup'); process.exit(1); }
  const { BrainClient } = await import('../src/brain.mjs');
  const { startWhatsApp } = await import('../src/whatsapp.mjs');
  const brain = new BrainClient(cfg);
  await brain.ping();
  const state = new State(STATE_FILE);
  const wa = await startWhatsApp({ config: cfg, state, brain, authDir: AUTH_DIR });
  process.on('SIGINT', () => { wa.stop(); brain.close(); process.exit(0); });
}

switch (cmd) {
  case 'setup': await (await import('../src/setup.mjs')).runSetup(); break;
  case 'start': await start(); break;
  case 'doctor': await doctor(); break;
  case 'status': {
    const s = new State(STATE_FILE);
    console.log(`config: ${CONFIG_FILE}\nglobal: ${s.globalOn ? 'ON' : 'OFF'}\npaused contacts: ${s.pausedCount()}`);
    break;
  }
  default: console.log(HELP);
}
