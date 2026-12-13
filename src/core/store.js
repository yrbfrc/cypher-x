import fs from 'node:fs';
import path from 'node:path';
import { isPhoneNumberJid } from '../lib/jid.js';

const DEFAULTS = () => ({ settings: {}, users: {}, groups: {}, stats: { messages: 0, commands: {} }, lids: {} });

/**
 * Tiny JSON database: in-memory object, debounced atomic writes to disk.
 * Plenty for settings, bans and counters; swap for SQLite if you outgrow it.
 */
export class Store {
  #file;
  #timer = null;
  #debounceMs;
  data;

  constructor(dir, { debounceMs = 500 } = {}) {
    this.#debounceMs = debounceMs;
    this.#file = dir ? path.join(dir, 'db.json') : null;
    this.data = DEFAULTS();
    if (this.#file) this.#load();
  }

  #load() {
    fs.mkdirSync(path.dirname(this.#file), { recursive: true });
    try {
      const raw = JSON.parse(fs.readFileSync(this.#file, 'utf8'));
      this.data = { ...DEFAULTS(), ...raw, stats: { ...DEFAULTS().stats, ...raw.stats } };
    } catch (err) {
      if (err.code !== 'ENOENT') {
        // Corrupt file: keep a copy so nothing is silently lost, then start fresh.
        try {
          fs.copyFileSync(this.#file, `${this.#file}.corrupt-${Date.now()}`);
        } catch {
          /* ignore */
        }
      }
    }
  }

  /**
   * Resolve one stable id for a real contact, even across messages where
   * WhatsApp only attaches one of the two JID forms (LID vs phone-number).
   * When both forms are known together, the pairing is learned and
   * persisted so a later LID-only message can still be resolved to the
   * same phone-number key.
   */
  stableJid(primary, alt) {
    if (primary && alt) {
      const pn = isPhoneNumberJid(primary) ? primary : isPhoneNumberJid(alt) ? alt : null;
      const lid = isPhoneNumberJid(primary) ? alt : isPhoneNumberJid(alt) ? primary : null;
      if (pn && lid && this.data.lids[lid] !== pn) {
        this.data.lids[lid] = pn;
        this.save();
      }
      return pn ?? primary;
    }
    const only = primary ?? alt;
    if (!only || isPhoneNumberJid(only)) return only;
    return this.data.lids[only] ?? only;
  }

  user(jid) {
    return (this.data.users[jid] ??= {});
  }

  group(jid) {
    return (this.data.groups[jid] ??= {});
  }

  countCommand(name) {
    const c = this.data.stats.commands;
    c[name] = (c[name] ?? 0) + 1;
    this.save();
  }

  countMessage() {
    this.data.stats.messages++;
  }

  save() {
    if (!this.#file || this.#timer) return;
    this.#timer = setTimeout(() => this.flush(), this.#debounceMs);
    this.#timer.unref?.();
  }

  flush() {
    clearTimeout(this.#timer);
    this.#timer = null;
    if (!this.#file) return;
    const tmp = `${this.#file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.#file);
  }
}
