import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';

export const DATA_DIR = process.env.WARDLY_HOME || join(homedir(), '.wardly');
export const CONFIG_FILE = join(DATA_DIR, 'config.json');
export const STATE_FILE = join(DATA_DIR, 'state.json');
export const AUTH_DIR = join(DATA_DIR, 'auth');

export const DEFAULT_CONFIG = {
  owner: { name: '', phone: '', language: 'en' },
  family: [], // [{ name, phone, relation }]
  languages: ['en', 'pt', 'es'],
  defaultLanguage: 'en',
  neverShare: ['password', 'senha', 'contraseña', 'pin', 'cvv', 'ssn', 'cpf', 'card number', 'bank', 'token', 'api key', '2fa', 'verification code'],
  neverShareValues: [], // exact secrets that must never appear in a reply
  facts: { public: '', family: '' },
  ollama: { host: 'http://127.0.0.1:11434', model: 'llama3.2', timeoutSec: 60 },
  ignoreGroups: true,
  rateLimitPerHour: 6,
  discloseAssistant: true,
  pauseOnOwnerReply: true,
};

export function loadConfig(file = CONFIG_FILE) {
  if (!existsSync(file)) return null;
  const c = JSON.parse(readFileSync(file, 'utf8'));
  return {
    ...DEFAULT_CONFIG, ...c,
    owner: { ...DEFAULT_CONFIG.owner, ...c.owner },
    facts: { ...DEFAULT_CONFIG.facts, ...c.facts },
    ollama: { ...DEFAULT_CONFIG.ollama, ...c.ollama },
  };
}

export function saveConfig(cfg, file = CONFIG_FILE) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });
}
