// Message decision logic, separated from Baileys so it can be tested offline.
import { parseCommand, findFamily, ownerMessages, prettyPhone, RateLimiter } from './policy.mjs';

export class Handler {
  /**
   * @param {object} o
   * @param {object} o.config
   * @param {import('./state.mjs').State} o.state
   * @param {{reply:Function}} o.brain
   * @param {(jid:string, text:string)=>Promise<string|undefined>} o.send  returns sent message id
   * @param {string} o.ownerJid
   */
  constructor({ config, state, brain, send, ownerJid, ownerAliases = [], now }) {
    this.config = config;
    this.state = state;
    this.brain = brain;
    this.send = send;
    this.ownerJid = ownerJid;
    this.selfJids = new Set([ownerJid, ...ownerAliases]);
    this.limiter = new RateLimiter(config.rateLimitPerHour, now);
    this.botSent = new Set(); // ids of messages WE sent, to tell them apart from the owner typing
    this.m = ownerMessages(config.owner.language);
  }

  async sendTracked(jid, text) {
    const id = await this.send(jid, text);
    if (id) {
      this.botSent.add(id);
      if (this.botSent.size > 500) this.botSent.delete(this.botSent.values().next().value);
    }
  }

  /**
   * @param {{id:string, chatJid:string, contactId:string, phone:string|null, name?:string, text:string, fromMe:boolean, isGroup:boolean}} msg
   */
  async handle(msg) {
    const { config, state, m } = this;
    if (!msg.text) return 'ignored:empty';
    if (msg.isGroup && config.ignoreGroups) return 'ignored:group';

    if (msg.fromMe) {
      if (this.botSent.has(msg.id)) return 'ignored:own-bot';
      const selfChat = this.selfJids.has(msg.chatJid);
      const cmd = parseCommand(msg.text);
      if (cmd) return this.command(cmd, msg, selfChat);
      if (!selfChat && config.pauseOnOwnerReply && !state.isPaused(msg.contactId)) {
        state.pause(msg.contactId);
        await this.sendTracked(this.ownerJid, m.paused(prettyPhone(msg.phone || msg.contactId)));
        return 'paused';
      }
      return 'ignored:owner';
    }

    if (!state.shouldReply(msg.contactId)) return 'ignored:paused';
    if (!this.limiter.allow(msg.contactId)) return 'ignored:rate';

    const fam = findFamily(config, msg.phone);
    const out = await this.brain.reply({
      contact: msg.contactId,
      name: msg.name || null,
      family: fam ? { name: fam.name, relation: fam.relation } : null,
      text: msg.text,
    });
    if (!out || !out.reply) return 'no-reply';
    await this.sendTracked(msg.chatJid, out.reply);
    return `replied:${out.reason}`;
  }

  async command(cmd, msg, selfChat) {
    const { state, m } = this;
    const label = prettyPhone(msg.phone || msg.contactId);
    if (selfChat) {
      if (cmd === 'on') { state.setGlobal(true); await this.sendTracked(this.ownerJid, m.globalOn); }
      else if (cmd === 'off') { state.setGlobal(false); await this.sendTracked(this.ownerJid, m.globalOff); }
      else await this.sendTracked(this.ownerJid, m.status(state.globalOn, state.pausedCount()));
      return `command:global:${cmd}`;
    }
    if (cmd === 'on') { state.resume(msg.contactId); await this.sendTracked(this.ownerJid, m.on(label)); }
    else if (cmd === 'off') { state.pause(msg.contactId); await this.sendTracked(this.ownerJid, m.off(label)); }
    else await this.sendTracked(this.ownerJid, m.status(state.globalOn, state.pausedCount()));
    return `command:contact:${cmd}`;
  }
}
