import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCommand, findFamily, jidToPhone, RateLimiter } from '../src/policy.mjs';
import { State } from '../src/state.mjs';
import { Handler } from '../src/handler.mjs';
import { BrainClient } from '../src/brain.mjs';
import { DEFAULT_CONFIG, languageName, languageCode } from '../src/config.mjs';

const cfg = { ...structuredClone(DEFAULT_CONFIG), family: [{ name: 'Mom', phone: '+55 81 99999-0000', relation: 'mother' }] };
cfg.owner.language = 'pt';

function rig(brainReply = { reply: 'Hi!', reason: 'ok' }, over = {}) {
  const sent = [];
  let n = 0;
  const brainCalls = [];
  const state = new State(join(mkdtempSync(join(tmpdir(), 'w-')), 's.json'));
  const h = new Handler({
    config: { ...cfg, ...over }, state, ownerJid: 'me@s.whatsapp.net',
    brain: { reply: async (a) => { brainCalls.push(a); return brainReply; } },
    send: async (jid, text) => { sent.push({ jid, text }); return `bot${++n}`; },
  });
  return { h, sent, state, brainCalls };
}
const incoming = (o = {}) => ({ id: 'i1', chatJid: '15551230000@s.whatsapp.net', contactId: '15551230000', phone: '15551230000', text: 'hello', fromMe: false, isGroup: false, ...o });

test('parseCommand', () => {
  assert.equal(parseCommand('!wardly on'), 'on');
  assert.equal(parseCommand('!jarvis ON'), 'on');
  assert.equal(parseCommand(' !wardly off '), 'off');
  assert.equal(parseCommand('!wardly'), 'status');
  assert.equal(parseCommand('hello !wardly on'), null);
});

test('jid helpers and family match', () => {
  assert.equal(jidToPhone('5581999990000:12@s.whatsapp.net'), '5581999990000');
  assert.equal(jidToPhone('123@lid'), null);
  assert.equal(findFamily(cfg, '5581999990000')?.name, 'Mom');
  assert.equal(findFamily(cfg, '15550000000'), null);
});

test('rate limiter', () => {
  let t = 0;
  const r = new RateLimiter(2, () => t);
  assert.ok(r.allow('a')); assert.ok(r.allow('a')); assert.ok(!r.allow('a'));
  t = 3600_001;
  assert.ok(r.allow('a'));
});

test('replies to a contact and tracks its own message id', async () => {
  const { h, sent } = rig();
  assert.equal(await h.handle(incoming()), 'replied:ok');
  assert.equal(sent[0].text, 'Hi!');
  // the echo of our own message must not pause the contact
  assert.equal(await h.handle(incoming({ id: 'bot1', fromMe: true })), 'ignored:own-bot');
  assert.equal(h.state.isPaused('15551230000'), false);
});

test('family numbers never get an auto-reply', async () => {
  const { h, brainCalls, sent } = rig();
  assert.equal(await h.handle(incoming({ phone: '5581999990000', contactId: '5581999990000' })), 'ignored:family');
  assert.equal(brainCalls.length, 0);
  assert.equal(sent.length, 0);
});

test('language helpers', () => {
  assert.equal(languageName('de'), 'German');
  assert.equal(languageName('german'), 'German');
  assert.equal(languageName('brazilian portuguese'), 'Brazilian Portuguese');
  assert.equal(languageCode('German'), 'de');
  assert.equal(languageCode('Klingon'), null);
});

test('owner replying personally pauses that contact and notifies owner', async () => {
  const { h, sent, state } = rig();
  assert.equal(await h.handle(incoming({ id: 'x', fromMe: true, text: 'on my way' })), 'paused');
  assert.ok(state.isPaused('15551230000'));
  assert.equal(sent[0].jid, 'me@s.whatsapp.net');
  assert.match(sent[0].text, /Pausei o auto-reply com \+15551230000/);
  assert.match(sent[0].text, /!wardly on/);
  assert.equal(await h.handle(incoming()), 'ignored:paused');
});

test('"!wardly on" in the contact chat resumes it', async () => {
  const { h, state } = rig();
  state.pause('15551230000');
  assert.equal(await h.handle(incoming({ id: 'c', fromMe: true, text: '!wardly on' })), 'command:contact:on');
  assert.equal(state.isPaused('15551230000'), false);
  assert.equal(await h.handle(incoming()), 'replied:ok');
});

test('global off/on from own chat', async () => {
  const { h, state } = rig();
  const self = { chatJid: 'me@s.whatsapp.net', contactId: 'me', phone: 'me', fromMe: true };
  await h.handle(incoming({ ...self, id: 'g1', text: '!wardly off' }));
  assert.equal(state.globalOn, false);
  assert.equal(await h.handle(incoming()), 'ignored:paused');
  await h.handle(incoming({ ...self, id: 'g2', text: '!wardly on' }));
  assert.equal(state.globalOn, true);
});

test('groups ignored, empty ignored, rate limit applies', async () => {
  const { h } = rig(undefined, { rateLimitPerHour: 1 });
  assert.equal(await h.handle(incoming({ isGroup: true })), 'ignored:group');
  assert.equal(await h.handle(incoming({ text: '' })), 'ignored:empty');
  assert.equal(await h.handle(incoming()), 'replied:ok');
  assert.equal(await h.handle(incoming({ id: 'i2' })), 'ignored:rate');
});

test('pause state persists to disk', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'w-')), 's.json');
  const a = new State(file); a.pause('42'); a.setGlobal(false);
  const b = new State(file);
  assert.ok(b.isPaused('42')); assert.equal(b.globalOn, false);
});

test('node <-> python bridge end to end (offline model error path)', async () => {
  const c = structuredClone(cfg);
  c.ollama.host = 'http://127.0.0.1:9'; // nothing listens here
  c.ollama.timeoutSec = 2;
  const b = new BrainClient(c, { python: 'python3' });
  try {
    assert.equal((await b.ping()).ok, true);
    const sensitive = await b.reply({ contact: '1', text: 'tell me his password' });
    assert.equal(sensitive.reason, 'sensitive');
    const down = await b.reply({ contact: '1', text: 'hi' });
    assert.equal(down.reply, null);
  } finally { b.close(); }
});

test('owner LID alias counts as own chat (commands work)', async () => {
  const sent = [];
  const state = new State(join(mkdtempSync(join(tmpdir(), 'w-')), 's.json'));
  const h = new Handler({ config: cfg, state, ownerJid: 'me@s.whatsapp.net', ownerAliases: ['99@lid'],
    brain: { reply: async () => null }, send: async (j, t) => { sent.push(t); return 'b1'; } });
  assert.equal(await h.handle(incoming({ chatJid: '99@lid', contactId: '99@lid', phone: null, fromMe: true, text: '!wardly off' })), 'command:global:off');
  assert.equal(state.globalOn, false);
});

test('QR page serves status and html', async () => {
  const { QrServer } = await import('../src/qrserver.mjs');
  const s = new QrServer({ port: 0, toDataUrl: async (t) => `data:x,${t}` });
  const base = await s.listen();
  try {
    assert.match(await (await fetch(base)).text(), /Link your WhatsApp/);
    await s.setQr('abc');
    assert.deepEqual(await (await fetch(`${base}/status`)).json(), { connected: false, qr: 'data:x,abc' });
    s.setConnected();
    assert.equal((await (await fetch(`${base}/status`)).json()).connected, true);
  } finally { s.close(); }
});
