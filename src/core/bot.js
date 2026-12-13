import { EventEmitter } from 'node:events';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import { GroupCache } from './groups.js';
import { createHandler } from './handler.js';
import { numberOf } from '../lib/jid.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const participantJid = (p) => (typeof p === 'string' ? p : (p.id ?? p.phoneNumber));

/**
 * Owns the WhatsApp socket: login (QR or pairing code), reconnects with
 * exponential backoff, and wiring of events to the command handler.
 */
export class Bot extends EventEmitter {
  /** @type {'starting'|'waiting-for-login'|'connecting'|'open'|'reconnecting'|'logged-out'|'stopped'} */
  status = 'starting';
  startedAt = Date.now();
  connectedAt = null;
  reconnects = 0;
  sock = null;
  #stopped = false;
  #retries = 0;

  constructor({ config, store, registry, log }) {
    super();
    Object.assign(this, { config, store, registry, log });
  }

  get user() {
    return this.sock?.user ?? null;
  }

  #setStatus(status) {
    this.status = status;
    this.emit('status', status);
  }

  async start() {
    this.#stopped = false;
    await this.#connect();
  }

  async stop() {
    this.#stopped = true;
    this.#setStatus('stopped');
    try {
      this.sock?.end(undefined);
    } catch {
      /* already closed */
    }
  }

  async #connect() {
    const { config, store, registry, log } = this;
    const { state, saveCreds } = await useMultiFileAuthState(config.sessionDir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
    const wsLog = log.child({ mod: 'baileys' }, { level: 'warn' });

    const sock = makeWASocket({
      version,
      logger: wsLog,
      browser: Browsers.ubuntu('Chrome'),
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, wsLog) },
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      cachedGroupMetadata: async (jid) => groups.get(jid),
    });
    this.sock = sock;

    // Remember ids of messages we send so we never react to our own replies.
    sock.sentIds = new Set();
    const rawSend = sock.sendMessage.bind(sock);
    sock.sendMessage = async (...args) => {
      const sent = await rawSend(...args);
      if (sent?.key?.id) {
        sock.sentIds.add(sent.key.id);
        if (sock.sentIds.size > 500) sock.sentIds.delete(sock.sentIds.values().next().value);
      }
      return sent;
    };

    const groups = new GroupCache((jid) => sock.groupMetadata(jid));
    const handle = createHandler({ sock, config, store, registry, groups, bot: this, log });
    let pairingRequested = false;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        this.#setStatus('waiting-for-login');
        if (config.pairingNumber && !sock.authState.creds.registered) {
          if (!pairingRequested) {
            pairingRequested = true;
            try {
              const code = await sock.requestPairingCode(config.pairingNumber);
              const pretty = code.match(/.{1,4}/g)?.join('-') ?? code;
              log.warn(`🔑 Pairing code: ${pretty}  →  WhatsApp › Linked devices › Link with phone number`);
            } catch (err) {
              pairingRequested = false;
              log.error({ err }, 'could not request a pairing code');
            }
          }
        } else {
          log.warn('📱 Scan this QR: WhatsApp › Linked devices › Link a device');
          qrcode.generate(qr, { small: true });
        }
      }

      if (connection === 'connecting') this.#setStatus('connecting');

      if (connection === 'open') {
        this.#retries = 0;
        this.connectedAt = Date.now();
        this.#setStatus('open');
        log.info({ user: numberOf(sock.user?.id) }, `✅ ${config.name} is online`);
      }

      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        this.connectedAt = null;
        if (this.#stopped) return;

        if (code === DisconnectReason.loggedOut) {
          this.#setStatus('logged-out');
          log.error(`Logged out from WhatsApp. Delete the "${config.sessionDir}" folder and start again to re-link.`);
          return;
        }
        if (code === DisconnectReason.connectionReplaced) {
          this.#setStatus('stopped');
          log.error('This session was opened somewhere else (connection replaced). Stopping.');
          return;
        }

        this.#setStatus('reconnecting');
        this.reconnects++;
        const delay = code === DisconnectReason.restartRequired ? 0 : Math.min(30_000, 1000 * 2 ** this.#retries++);
        log.warn({ code, delay }, 'connection closed — reconnecting');
        await sleep(delay);
        if (!this.#stopped) await this.#connect().catch((err) => log.error({ err }, 'reconnect failed'));
      }
    });

    sock.ev.on('messages.upsert', ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        handle(msg).catch((err) => log.error({ err }, 'unhandled error in message handler'));
      }
    });

    sock.ev.on('groups.update', (updates) => updates.forEach((u) => u.id && groups.invalidate(u.id)));

    sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
      groups.invalidate(id);
      const settings = store.group(id);
      const wanted = action === 'add' ? settings.welcome : action === 'remove' ? settings.goodbye : null;
      if (!wanted) return;
      try {
        const meta = await groups.get(id);
        const jids = participants.map(participantJid).filter(Boolean);
        const tags = jids.map((j) => `@${numberOf(j)}`).join(' ');
        const text =
          action === 'add'
            ? `👋 Welcome ${tags} to *${meta.subject}*!${meta.desc ? `\n\n📌 ${meta.desc.slice(0, 300)}` : ''}`
            : `👋 ${tags} left the group. Goodbye!`;
        await sock.sendMessage(id, { text, mentions: jids });
      } catch (err) {
        log.warn({ err }, 'could not send welcome/goodbye');
      }
    });

    sock.ev.on('call', async (calls) => {
      if (!config.antiCall) return;
      for (const call of calls) {
        if (call.status === 'offer') await sock.rejectCall(call.id, call.from).catch(() => {});
      }
    });
  }
}
