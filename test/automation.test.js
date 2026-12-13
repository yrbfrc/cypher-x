import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createHandler } from '../src/core/handler.js';
import { loadCommands } from '../src/core/registry.js';
import { Store } from '../src/core/store.js';

const commandsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/commands');

const OWNER = '254700000001';
const USER = '254700000002';
const OTHER = '254700000003';
const BOT_NUMBER = '254799999999';
const GROUP = '123-456@g.us';

async function setup(envOverrides = {}) {
  const config = loadConfig({
    OWNER_NUMBERS: OWNER,
    HUMAN_DELAY: 'false',
    AUTO_PRESENCE: 'false',
    AI_PROVIDER: 'openai',
    OPENAI_BASE_URL: 'https://api.example.com/v1',
    OPENAI_API_KEY: 'k',
    OPENAI_MODEL: 'test-model',
    ...envOverrides,
  });
  const store = new Store(null);
  const registry = await loadCommands(commandsDir);
  const calls = [];
  const sock = {
    user: { id: `${BOT_NUMBER}:1@s.whatsapp.net` },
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
      { id: `${BOT_NUMBER}@s.whatsapp.net`, admin: 'admin' },
    ],
  };
  const groups = { get: async () => groupMeta, invalidate() {} };
  const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn() };
  const handle = createHandler({ sock, config, store, registry, groups, bot: { startedAt: Date.now() }, log });
  return { config, store, registry, sock, calls, handle, log };
}

const dm = (from, text) => ({
  key: { remoteJid: `${from}@s.whatsapp.net`, id: Math.random().toString(36), fromMe: false },
  message: { conversation: text },
  pushName: 'Tester',
});
const group = (from, text, { mentioned } = {}) => ({
  key: { remoteJid: GROUP, participant: `${from}@s.whatsapp.net`, id: Math.random().toString(36), fromMe: false },
  message: mentioned
    ? { extendedTextMessage: { text, contextInfo: { mentionedJid: [`${mentioned}@s.whatsapp.net`] } } }
    : { conversation: text },
});
const texts = (calls) => calls.map((c) => c.content.text).filter(Boolean);
const reactions = (calls) => calls.map((c) => c.content.react?.text).filter(Boolean);

function mockAiOnce(reply = 'an AI reply') {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(
      async () => new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }), { status: 200 }),
    );
}

afterEach(() => vi.restoreAllMocks());

describe('automation: default off', () => {
  it('does not call the AI or react to a plain message with no command', async () => {
    const t = await setup();
    const fetchSpy = mockAiOnce();
    await t.handle(dm(USER, 'hello there, check out https://example.com'));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(t.calls).toHaveLength(0);
  });
});

describe('.autoreply', () => {
  it('shows and changes the mode per-chat, gated by group admin', async () => {
    vi.useFakeTimers();
    const t = await setup();
    const next = async (msg) => {
      await t.handle(msg);
      await vi.advanceTimersByTimeAsync(2100); // clear the command's own 2s cooldown between steps
    };

    await next(dm(USER, '.autoreply'));
    expect(texts(t.calls)[0]).toMatch(/\*off\*/);

    await next(dm(USER, '.autoreply bogus'));
    expect(texts(t.calls)[1]).toMatch(/Unknown mode/);

    await next(dm(USER, '.autoreply dm'));
    expect(texts(t.calls)[2]).toMatch(/\*dm\*/);
    expect(t.store.user(`${USER}@s.whatsapp.net`).autoreply).toBe('dm');

    // non-admin can't change it for the whole group
    await next(group(USER, '.autoreply all'));
    expect(texts(t.calls)[3]).toMatch(/group admins/i);
    // but the owner can
    await next(group(OWNER, '.autoreply all'));
    expect(texts(t.calls)[4]).toMatch(/\*all\*/);
    expect(t.store.group(GROUP).autoreply).toBe('all');
    vi.useRealTimers();
  });
});

describe('autoreply: dm mode', () => {
  it('replies with AI in a DM but not in a group', async () => {
    const t = await setup({ AUTOREPLY_DEFAULT: 'dm' });
    mockAiOnce('hi from the AI');
    await t.handle(dm(USER, 'hey bot'));
    expect(texts(t.calls)).toEqual(['hi from the AI']);

    await t.handle(group(USER, 'hey bot, no prefix here'));
    expect(texts(t.calls)).toEqual(['hi from the AI']); // unchanged — group ignored under dm mode
  });
});

describe('autoreply: mention mode', () => {
  it('only replies in a group when the bot is mentioned, replies freely in DMs', async () => {
    const t = await setup({ AUTOREPLY_DEFAULT: 'mention' });
    mockAiOnce('mentioned reply');
    await t.handle(group(USER, 'just chatting, not about the bot'));
    expect(t.calls).toHaveLength(0);

    await t.handle(group(USER, 'hey @bot what do you think?', { mentioned: BOT_NUMBER }));
    expect(texts(t.calls)).toEqual(['mentioned reply']);

    await t.handle(dm(OTHER, 'hello'));
    expect(texts(t.calls)).toEqual(['mentioned reply', 'mentioned reply']); // dm behaves like dm mode
  });
});

describe('autoreply: all mode and cooldown', () => {
  it('replies to every message, but not twice within the cooldown window', async () => {
    const t = await setup({ AUTOREPLY_DEFAULT: 'all' });
    mockAiOnce('auto');
    await t.handle(dm(USER, 'one'));
    await t.handle(dm(USER, 'two'));
    expect(texts(t.calls)).toEqual(['auto']); // second call swallowed by the per-chat cooldown
  });

  it('fails silently (no error message, no crash) when the AI call errors', async () => {
    const t = await setup({ AUTOREPLY_DEFAULT: 'all' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('boom', { status: 500 }));
    await t.handle(dm(USER, 'hello'));
    expect(t.calls).toHaveLength(0); // no error dumped into the chat
  });

  it('does nothing when the AI provider is not configured, instead of nagging every message', async () => {
    const t = await setup({ AUTOREPLY_DEFAULT: 'all', OPENAI_MODEL: '' });
    const fetchSpy = mockAiOnce();
    await t.handle(dm(USER, 'hello'));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(t.calls).toHaveLength(0);
  });
});

describe('.autoreact', () => {
  it('reacts to matching messages only once enabled, independent of autoreply', async () => {
    const t = await setup();
    await t.handle(dm(USER, 'check this out https://example.com'));
    expect(reactions(t.calls)).toEqual([]);

    await t.handle(dm(USER, '.autoreact on'));
    await t.handle(dm(USER, 'check this out https://example.com'));
    expect(reactions(t.calls)).toEqual(['🔗']);
  });

  it('is gated by group admin in groups', async () => {
    const t = await setup();
    await t.handle(group(USER, '.autoreact on'));
    expect(texts(t.calls)[0]).toMatch(/group admins/i);
    expect(t.store.group(GROUP).autoreact).toBeUndefined();
  });
});
