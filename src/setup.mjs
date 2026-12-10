import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { DEFAULT_CONFIG, loadConfig, saveConfig, CONFIG_FILE } from './config.mjs';

const LANGS = { en: 'English', pt: 'Português', es: 'Español' };
const csv = (s) => String(s).split(',').map((x) => x.trim()).filter(Boolean);

export async function runSetup({ ask } = {}) {
  let rl = null;
  let q = ask;
  if (!q) {
    rl = createInterface({ input: stdin, terminal: false });
    const lines = [];
    const waiters = [];
    let closed = false;
    rl.on('line', (l) => (waiters.length ? waiters.shift()(l) : lines.push(l)));
    rl.on('close', () => { closed = true; while (waiters.length) waiters.shift()(''); });
    const next = () => new Promise((res) => (lines.length ? res(lines.shift()) : closed ? res('') : waiters.push(res)));
    q = async (text, def = '') => {
      stdout.write(def ? `${text} [${def}]: ` : `${text}: `);
      const a = (await next()).trim();
      if (!process.stdin.isTTY) stdout.write(`${a}\n`);
      return a || def;
    };
  }
  const prev = loadConfig() || DEFAULT_CONFIG;
  const cfg = structuredClone(prev);

  console.log('\nWardly setup. Press Enter to keep the value in [brackets].\n');

  cfg.owner.name = await q('Your name', prev.owner.name);

  console.log(`\nLanguages: ${Object.entries(LANGS).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  cfg.languages = csv(await q('Languages the bot may use (comma separated)', prev.languages.join(','))).filter((l) => LANGS[l]);
  if (!cfg.languages.length) cfg.languages = ['en'];
  const def = await q('Default language', prev.defaultLanguage);
  cfg.defaultLanguage = cfg.languages.includes(def) ? def : cfg.languages[0];
  cfg.owner.language = cfg.defaultLanguage;

  console.log('\nFamily: these people get warmer, more personal replies and the family-only facts.');
  const family = [];
  for (const f of prev.family) console.log(`  (existing) ${f.name} ${f.phone} ${f.relation}`);
  if (prev.family.length && (await q('Keep existing family list? (y/n)', 'y')).toLowerCase().startsWith('y')) family.push(...prev.family);
  for (;;) {
    const name = await q('Add family member name (empty to finish)');
    if (!name) break;
    const phone = (await q(`  ${name}'s number with country code`)).replace(/\D/g, '');
    const relation = await q(`  Relation (mother, wife, brother...)`);
    if (phone) family.push({ name, phone, relation });
  }
  cfg.family = family;

  console.log('\nNever share: words that make the bot refuse (passwords, PINs, bank, etc.).');
  console.log(`  Current: ${prev.neverShare.join(', ')}`);
  const extra = csv(await q('Extra words to block (comma separated, empty for none)'));
  cfg.neverShare = [...new Set([...prev.neverShare, ...extra])];
  const secrets = csv(await q('Exact secret values that must NEVER appear in a reply (stored only on this computer)'));
  cfg.neverShareValues = [...new Set([...prev.neverShareValues, ...secrets])];

  cfg.facts.public = await q('Public facts the bot can tell anyone (work hours, how to reach you...)', prev.facts.public);
  cfg.facts.family = await q('Extra facts only family may hear', prev.facts.family);

  console.log('\nOllama (local AI). Install from https://ollama.com and run: ollama pull llama3.2');
  cfg.ollama.host = await q('Ollama address', prev.ollama.host);
  cfg.ollama.model = await q('Model name', prev.ollama.model);

  cfg.discloseAssistant = (await q('Let the bot say it is an AI assistant? (y/n)', prev.discloseAssistant ? 'y' : 'n')).toLowerCase().startsWith('y');

  saveConfig(cfg);
  rl?.close();
  console.log(`\nSaved to ${CONFIG_FILE}\nNow run: npx wardly start\n`);
  return cfg;
}
