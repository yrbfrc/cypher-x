import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Store } from '../src/core/store.js';

const dirs = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-store-'));
  dirs.push(d);
  return d;
};
afterEach(() => dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

describe('Store', () => {
  it('persists data across instances', () => {
    const dir = tmp();
    const a = new Store(dir);
    a.group('g1@g.us').antilink = 'all';
    a.countCommand('ping');
    a.countCommand('ping');
    a.flush();
    const b = new Store(dir);
    expect(b.group('g1@g.us').antilink).toBe('all');
    expect(b.data.stats.commands.ping).toBe(2);
  });

  it('keeps a backup and starts fresh when the file is corrupt', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'db.json'), '{not json');
    const s = new Store(dir);
    expect(s.data.stats.messages).toBe(0);
    expect(fs.readdirSync(dir).some((f) => f.includes('corrupt'))).toBe(true);
  });

  it('works in memory without a directory', () => {
    const s = new Store(null);
    s.user('u').banned = true;
    expect(() => s.flush()).not.toThrow();
  });

  it('learns a LID↔phone-number pairing and keeps resolving to it afterwards', () => {
    const s = new Store(null);
    const pn = '254700000002@s.whatsapp.net';
    const lid = '999888777@lid';

    // Both forms seen together: remembers the pairing, prefers the phone-number form.
    expect(s.stableJid(pn, lid)).toBe(pn);
    expect(s.stableJid(lid, pn)).toBe(pn);

    // Only the LID shows up later (no alt attached): still resolves to the same key.
    expect(s.stableJid(lid, undefined)).toBe(pn);
    expect(s.stableJid(lid)).toBe(pn);

    // An unrelated, never-seen LID has nothing to fall back to.
    expect(s.stableJid('111222333@lid', undefined)).toBe('111222333@lid');

    // Persists across instances, same as every other store key.
    const dir = tmp();
    const a = new Store(dir);
    a.stableJid(pn, lid);
    a.flush();
    const b = new Store(dir);
    expect(b.stableJid(lid, undefined)).toBe(pn);
  });
});
