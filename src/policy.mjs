// Pure logic: no WhatsApp, no I/O. Easy to test.

export const digits = (s) => String(s || '').replace(/\D/g, '');

export function jidToPhone(jid) {
  const [user, server] = String(jid || '').split('@');
  if (!server || server === 'lid') return null;
  return digits(user.split(':')[0]) || null;
}

export function findFamily(config, phone) {
  const p = digits(phone);
  if (!p) return null;
  return (config.family || []).find((f) => {
    const fp = digits(f.phone);
    return fp && (fp === p || fp.endsWith(p) || p.endsWith(fp));
  }) || null;
}

// "!wardly on|off|status" (the old "!jarvis" alias is accepted too)
export function parseCommand(text) {
  const m = /^\s*!(?:wardly|jarvis)\s*(on|off|status)?\s*$/i.exec(String(text || ''));
  return m ? (m[1] || 'status').toLowerCase() : null;
}

export class RateLimiter {
  constructor(maxPerHour, now = () => Date.now()) {
    this.max = maxPerHour;
    this.now = now;
    this.hits = new Map();
  }
  allow(key) {
    const t = this.now();
    const arr = (this.hits.get(key) || []).filter((x) => t - x < 3600_000);
    if (arr.length >= this.max) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(t);
    this.hits.set(key, arr);
    return true;
  }
}

const MSG = {
  en: {
    paused: (p) => `Paused auto-reply with ${p} (you replied personally). Send "!wardly on" in that chat to resume.`,
    on: (p) => `Auto-reply resumed with ${p}.`,
    off: (p) => `Auto-reply paused with ${p}.`,
    globalOn: 'Wardly is ON for everyone.',
    globalOff: 'Wardly is OFF for everyone. Send "!wardly on" here to resume.',
    status: (g, n) => `Wardly is ${g ? 'ON' : 'OFF'}. Paused contacts: ${n}.`,
  },
  pt: {
    paused: (p) => `Pausei o auto-reply com ${p} (você respondeu pessoalmente). Manda "!wardly on" nessa conversa pra reativar.`,
    on: (p) => `Auto-reply reativado com ${p}.`,
    off: (p) => `Auto-reply pausado com ${p}.`,
    globalOn: 'Wardly ligado para todos.',
    globalOff: 'Wardly desligado para todos. Manda "!wardly on" aqui pra reativar.',
    status: (g, n) => `Wardly está ${g ? 'LIGADO' : 'DESLIGADO'}. Contatos pausados: ${n}.`,
  },
  es: {
    paused: (p) => `Pausé el auto-reply con ${p} (respondiste personalmente). Envía "!wardly on" en ese chat para reactivar.`,
    on: (p) => `Auto-reply reactivado con ${p}.`,
    off: (p) => `Auto-reply pausado con ${p}.`,
    globalOn: 'Wardly está ACTIVO para todos.',
    globalOff: 'Wardly está APAGADO para todos. Envía "!wardly on" aquí para reactivar.',
    status: (g, n) => `Wardly está ${g ? 'ACTIVO' : 'APAGADO'}. Contactos en pausa: ${n}.`,
  },
};

export const ownerMessages = (lang) => MSG[lang] || MSG.en;

export const prettyPhone = (phone) => (phone && /^\d+$/.test(phone) ? `+${phone}` : String(phone || 'unknown'));
