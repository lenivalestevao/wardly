// WhatsApp connection via Baileys (unofficial WhatsApp Web protocol).
// NOTE: not testable offline; see README "Risks".
import { jidToPhone } from './policy.mjs';
import { Handler } from './handler.mjs';
import { QrServer, openBrowser } from './qrserver.mjs';

export async function startWhatsApp({ config, state, brain, authDir }) {
  const baileys = await import('@whiskeysockets/baileys');
  const makeWASocket = baileys.default?.default || baileys.default || baileys.makeWASocket;
  const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = baileys;
  const { default: pino } = await import('pino');
  const { default: qrcode } = await import('qrcode-terminal');
  let toDataUrl = null;
  try { const q = await import('qrcode'); toDataUrl = (t) => (q.default || q).toDataURL(t, { margin: 1, width: 280 }); } catch { /* terminal QR only */ }
  let qrPage = null;
  if (toDataUrl) {
    try {
      qrPage = new QrServer({ toDataUrl });
      const url = await qrPage.listen();
      console.log(`[wardly] open ${url} to scan the QR code`);
      openBrowser(url);
    } catch { qrPage = null; }
  }

  const { state: auth, saveCreds } = await useMultiFileAuthState(authDir);
  let version;
  try { ({ version } = await fetchLatestBaileysVersion()); } catch { /* use library default */ }

  let stopping = false;
  let sock;

  async function connect() {
    sock = makeWASocket({ auth, version, logger: pino({ level: 'silent' }), markOnlineOnConnect: false });
    sock.ev.on('creds.update', saveCreds);

    let handler;
    const ownerJidOf = () => (sock.user?.id || '').replace(/:\d+@/, '@');

    sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        qrPage?.setQr(qr).catch(() => {});
        console.log('\nScan this QR code in WhatsApp > Linked devices > Link a device:\n');
        qrcode.generate(qr, { small: true });
      }
      if (connection === 'open') {
        console.log(`[wardly] connected as ${ownerJidOf()}. Message yourself "!wardly status" to test.`);
        qrPage?.setConnected();
        setTimeout(() => qrPage?.close(), 15000);
        const lid = (sock.user?.lid || '').replace(/:\d+@/, '@');
        handler = new Handler({
          config, state, brain, ownerJid: ownerJidOf(), ownerAliases: lid ? [lid] : [],
          send: async (jid, text) => (await sock.sendMessage(jid, { text }))?.key?.id,
        });
      }
      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        if (code === DisconnectReason.loggedOut) {
          console.log('[wardly] logged out. Delete the auth folder and run again to re-link.');
          process.exit(1);
        }
        if (!stopping) { console.log('[wardly] connection closed, reconnecting...'); setTimeout(connect, 3000); }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify' || !handler) return;
      for (const m of messages) {
        try {
          const text = m.message?.conversation || m.message?.extendedTextMessage?.text || '';
          const chatJid = m.key.remoteJid;
          if (!chatJid || chatJid === 'status@broadcast' || chatJid.endsWith('@broadcast')) continue;
          // v7: chats may use LIDs; resolve to a phone number when possible.
          let phone = jidToPhone(m.key.remoteJidAlt) || jidToPhone(chatJid);
          if (!phone && chatJid.endsWith('@lid')) {
            try {
              const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(chatJid);
              phone = jidToPhone(pn);
            } catch { /* unknown */ }
          }
          await handler.handle({
            id: m.key.id, chatJid, contactId: phone || chatJid, phone, name: m.pushName,
            text, fromMe: !!m.key.fromMe, isGroup: chatJid.endsWith('@g.us'),
          });
        } catch (e) {
          console.error('[wardly] message error:', e.message);
        }
      }
    });
  }

  await connect();
  return { stop() { stopping = true; sock?.end?.(); } };
}
