import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { UserError } from '../src/core/errors.js';
import { createHandler } from '../src/core/handler.js';
import { antilink } from '../src/core/moderation.js';
import { Registry } from '../src/core/registry.js';
import { Store } from '../src/core/store.js';
import { createContext, extractText } from '../src/core/context.js';

const OWNER = '254700000001';
const USER = '254700000002';

function setup(env = {}) {
  const config = loadConfig({ OWNER_NUMBERS: OWNER, HUMAN_DELAY: 'false', AUTO_PRESENCE: 'false', ...env });
  const store = new Store(null);
  const registry = new Registry();
  const calls = [];
  const sock = {
    user: { id: '254799999999:1@s.whatsapp.net' },
    sentIds: new Set(),
    sendMessage: vi.fn(async (jid, content, opts) => {
      calls.push({ jid, content, opts });
      return { key: { id: `sent-${calls.length}` } };
    }),
    sendPresenceUpdate: vi.fn(async () => {}),
    readMessages: vi.fn(async () => {}),
  };
  const groupMeta = {
    subject: 'Test group',
    participants: [
      { id: `${OWNER}@s.whatsapp.net`, admin: 'superadmin' },
      { id: `${USER}@s.whatsapp.net`, admin: null },
      { id: '254799999999@s.whatsapp.net', admin: 'admin' },
    ],
  };
  const groups = { get: async () => groupMeta, invalidate() {} };
  const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn() };
  const handle = createHandler({ sock, config, store, registry, groups, bot: { startedAt: Date.now() }, log });
  return { config, store, registry, sock, calls, handle, log, groups };
}

const dm = (from, text, id = Math.random().toString(36)) => ({
  key: { remoteJid: `${from}@s.whatsapp.net`, id, fromMe: false },
  message: { conversation: text },
  pushName: 'Tester',
});
const inGroup = (from, text) => ({
  key: {
    remoteJid: '123-456@g.us',
    participant: `${from}@s.whatsapp.net`,
    id: Math.random().toString(36),
    fromMe: false,
  },
  message: { conversation: text },
});
const cmd = (over = {}) => ({
  name: 'hi',
  category: 'test',
  description: 'd',
  cooldown: 0,
  run: vi.fn(async (c) => c.reply('hello')),
  ...over,
});
const texts = (calls) => calls.map((c) => c.content.text).filter(Boolean);

describe('message handler', () => {
  it('runs a command and replies quoted', async () => {
    const t = setup();
    const c = t.registry.add(cmd());
    await t.handle(dm(USER, '.hi there'));
    expect(c.run).toHaveBeenCalledOnce();
    const ctx = c.run.mock.calls[0][0];
    expect(ctx.args).toEqual(['there']);
    expect(ctx.rest).toBe('there');
    expect(t.calls[0].content.text).toBe('hello');
    expect(t.calls[0].opts.quoted).toBeTruthy();
    expect(t.store.data.stats.commands.hi).toBe(1);
  });

  it('ignores normal chat, unknown commands, status and our own replies', async () => {
    const t = setup();
    const c = t.registry.add(cmd());
    await t.handle(dm(USER, 'hello friend'));
    await t.handle(dm(USER, '.nothing'));
    await t.handle({ ...dm(USER, '.hi'), key: { remoteJid: 'status@broadcast', id: 's' } });
    t.sock.sentIds.add('mine');
    await t.handle({ ...dm(USER, '.hi'), key: { remoteJid: `${USER}@s.whatsapp.net`, id: 'mine', fromMe: true } });
    expect(c.run).not.toHaveBeenCalled();
  });

  it('enforces owner-only commands', async () => {
    const t = setup();
    t.registry.add(cmd({ name: 'secret', owner: true }));
    await t.handle(dm(USER, '.secret'));
    expect(texts(t.calls)[0]).toMatch(/owner only/i);
    await t.handle(dm(OWNER, '.secret'));
    expect(texts(t.calls)[1]).toBe('hello');
  });

  it('enforces group-only and admin-only commands', async () => {
    const t = setup();
    t.registry.add(cmd({ name: 'g', group: true }));
    t.registry.add(cmd({ name: 'adm', group: true, admin: true }));
    await t.handle(dm(USER, '.g'));
    expect(texts(t.calls)[0]).toMatch(/only works in groups/);
    await t.handle(inGroup(USER, '.adm'));
    expect(texts(t.calls)[1]).toMatch(/admins only/i);
    await t.handle(inGroup(OWNER, '.adm'));
    expect(texts(t.calls)[2]).toBe('hello');
  });

  it('requires the bot to be admin when asked', async () => {
    const t = setup();
    t.registry.add(cmd({ name: 'needsbot', group: true, botAdmin: true }));
    await t.handle(inGroup(USER, '.needsbot'));
    expect(texts(t.calls)[0]).toBe('hello'); // bot is admin in fixture
  });

  it('applies per-command cooldowns but not to owners', async () => {
    const t = setup();
    const c = t.registry.add(cmd({ cooldown: 60 }));
    await t.handle(dm(USER, '.hi'));
    await t.handle(dm(USER, '.hi'));
    expect(c.run).toHaveBeenCalledTimes(1);
    expect(texts(t.calls).some((x) => /Wait \d+s/.test(x))).toBe(true);
    await t.handle(dm(OWNER, '.hi'));
    await t.handle(dm(OWNER, '.hi'));
    expect(c.run).toHaveBeenCalledTimes(3);
  });

  it('honours bans and private mode', async () => {
    const t = setup();
    const c = t.registry.add(cmd());
    t.store.user(`${USER}@s.whatsapp.net`).banned = true;
    await t.handle(dm(USER, '.hi'));
    expect(c.run).not.toHaveBeenCalled();

    t.store.user(`${USER}@s.whatsapp.net`).banned = false;
    t.store.data.settings.mode = 'private';
    await t.handle(dm(USER, '.hi'));
    expect(c.run).not.toHaveBeenCalled();
    await t.handle(dm(OWNER, '.hi'));
    expect(c.run).toHaveBeenCalledTimes(1);
  });

  it('shows UserError messages but hides internal errors', async () => {
    const t = setup();
    t.registry.add(
      cmd({
        name: 'user',
        run: async () => {
          throw new UserError('Nice message');
        },
      }),
    );
    t.registry.add(
      cmd({
        name: 'boom',
        run: async () => {
          throw new Error('secret stack info');
        },
      }),
    );
    await t.handle(dm(USER, '.user'));
    await t.handle(dm(USER, '.boom'));
    const sent = texts(t.calls);
    expect(sent[0]).toBe('Nice message');
    expect(sent[1]).toMatch(/Something went wrong/);
    expect(sent.join()).not.toMatch(/secret stack info/);
    expect(t.log.error).toHaveBeenCalled();
  });

  it('rate limits floods from a single user', async () => {
    const t = setup();
    const c = t.registry.add(cmd());
    for (let i = 0; i < 20; i++) await t.handle(dm(USER, '.hi'));
    expect(c.run.mock.calls.length).toBe(8);
  });
});

describe('context', () => {
  it('extracts text from many message shapes', () => {
    expect(extractText({ conversation: 'a' })).toBe('a');
    expect(extractText({ extendedTextMessage: { text: 'b' } })).toBe('b');
    expect(extractText({ imageMessage: { caption: 'c' } })).toBe('c');
    expect(extractText({ buttonsResponseMessage: { selectedButtonId: 'd' } })).toBe('d');
    expect(extractText(null)).toBe('');
  });

  it('resolves targets from mentions, replies and numbers', () => {
    const t = setup();
    const mk = (message, text = '') => {
      const ctx = createContext({
        ...t,
        msg: { key: { remoteJid: 'x@g.us', participant: `${USER}@s.whatsapp.net`, id: '1' }, message },
        bot: {},
        log: t.log,
      });
      ctx.rest = text;
      return ctx;
    };
    expect(
      mk({ extendedTextMessage: { text: 'x', contextInfo: { mentionedJid: ['111@s.whatsapp.net'] } } }).target(),
    ).toBe('111@s.whatsapp.net');
    expect(
      mk({
        extendedTextMessage: {
          text: 'x',
          contextInfo: { participant: '222@s.whatsapp.net', quotedMessage: { conversation: 'q' } },
        },
      }).target(),
    ).toBe('222@s.whatsapp.net');
    expect(mk({ conversation: 'x' }, '+254 700 000 009').target()).toBe('254700000009@s.whatsapp.net');
    expect(mk({ conversation: 'x' }, '254700000009').target()).toBe('254700000009@s.whatsapp.net');
    expect(mk({ conversation: 'x' }).target()).toBeNull();
  });

  it('resolves a stable chat/sender id for a DM regardless of which JID form arrives first', async () => {
    const t = setup();
    const pn = `${USER}@s.whatsapp.net`;
    const lid = '999888777@lid';
    const message = { conversation: 'hi' };

    // Message tagged with the phone-number form primary, LID as the alt.
    const a = createContext({
      ...t,
      msg: { key: { remoteJid: pn, remoteJidAlt: lid, id: '1' }, message },
      bot: {},
      log: t.log,
    });
    // Next message for the same real contact, but this time LID arrives primary.
    const b = createContext({
      ...t,
      msg: { key: { remoteJid: lid, remoteJidAlt: pn, id: '2' }, message },
      bot: {},
      log: t.log,
    });

    expect(a.chat).toBe(pn);
    expect(b.chat).toBe(pn);
    expect(a.chat).toBe(b.chat);
    expect(a.sender).toBe(pn);
    expect(b.sender).toBe(pn);
  });

  it('resolves a stable sender id for a group participant regardless of which JID form arrives first', async () => {
    const t = setup();
    const pn = `${USER}@s.whatsapp.net`;
    const lid = '999888777@lid';
    const message = { conversation: 'hi' };
    const group = '123-456@g.us';

    const a = createContext({
      ...t,
      msg: { key: { remoteJid: group, participant: pn, participantAlt: lid, id: '1' }, message },
      bot: {},
      log: t.log,
    });
    const b = createContext({
      ...t,
      msg: { key: { remoteJid: group, participant: lid, participantAlt: pn, id: '2' }, message },
      bot: {},
      log: t.log,
    });

    expect(a.chat).toBe(group);
    expect(b.chat).toBe(group);
    expect(a.sender).toBe(pn);
    expect(b.sender).toBe(pn);
  });

  it('keeps resolving to the phone-number chat id even once a message stops attaching the alt JID', async () => {
    // Baileys doesn't always attach remoteJidAlt — once a message has shown us both
    // forms for a contact, a later LID-only message must still resolve to the same
    // stable (phone-number) chat id, or per-chat settings silently stop applying.
    const t = setup();
    const pn = `${USER}@s.whatsapp.net`;
    const lid = '999888777@lid';
    const message = { conversation: 'hi' };

    const first = createContext({
      ...t,
      msg: { key: { remoteJid: pn, remoteJidAlt: lid, id: '1' }, message },
      bot: {},
      log: t.log,
    });
    expect(first.chat).toBe(pn);

    const later = createContext({
      ...t,
      msg: { key: { remoteJid: lid, id: '2' }, message }, // no remoteJidAlt this time
      bot: {},
      log: t.log,
    });
    expect(later.chat).toBe(pn);
    expect(later.chat).toBe(first.chat);
  });
});

describe('antilink', () => {
  const run = async (text, sender, mode) => {
    const t = setup();
    t.store.group('123-456@g.us').antilink = mode;
    const ctx = createContext({ ...t, msg: inGroup(sender, text), bot: {}, log: t.log });
    const removed = await antilink(ctx);
    return { removed, calls: t.calls };
  };

  it('deletes invite links from members', async () => {
    const r = await run('join https://chat.whatsapp.com/ABCDEFGHIJKLMN now', USER, 'invite');
    expect(r.removed).toBe(true);
    expect(r.calls[0].content.delete).toBeTruthy();
  });
  it('leaves normal links alone in invite mode but not in all mode', async () => {
    expect((await run('see https://example.com', USER, 'invite')).removed).toBe(false);
    expect((await run('see https://example.com', USER, 'all')).removed).toBe(true);
  });
  it('never touches admins, owners or disabled groups', async () => {
    expect((await run('https://chat.whatsapp.com/ABCDEFGHIJKLMN', OWNER, 'all')).removed).toBe(false);
    expect((await run('https://chat.whatsapp.com/ABCDEFGHIJKLMN', USER, false)).removed).toBe(false);
  });
});
