import { getContentType, normalizeMessageContent } from '@whiskeysockets/baileys';
import { handleAutomation } from './autoreply.js';
import { createContext } from './context.js';
import { UserError } from './errors.js';
import { Cooldowns, RateLimiter } from './limiter.js';
import { antilink } from './moderation.js';
import { parseCommand } from '../lib/text.js';

const AUTO_COOLDOWN_MS = 3000; // minimum gap between unprompted AI replies, per chat

const IGNORED_TYPES = new Set(['protocolMessage', 'senderKeyDistributionMessage', 'reactionMessage']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createHandler({ sock, config, store, registry, groups, bot, log }) {
  const cooldowns = new Cooldowns();
  const autoCooldowns = new Cooldowns();
  const limiter = new RateLimiter({ limit: 8, windowMs: 20_000 });
  const warnedRecently = (key) => cooldowns.check(`warn:${key}`, 10_000) > 0;

  return async function handle(msg) {
    const jid = msg.key?.remoteJid;
    if (!msg.message || !jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;
    if (msg.key.fromMe && sock.sentIds?.has(msg.key.id)) return; // our own replies

    const content = normalizeMessageContent(msg.message);
    const type = getContentType(content);
    if (!type || IGNORED_TYPES.has(type)) return;

    store.countMessage();
    const ctx = createContext({ sock, msg, config, store, registry, groups, bot, log });

    if (config.autoRead) sock.readMessages([msg.key]).catch(() => {});
    if (await antilink(ctx)) return;

    const parsed = parseCommand(ctx.text, config.prefixes);
    if (!parsed) {
      // No command prefix: this is either a plain chat message (maybe auto-reply /
      // auto-react, if the chat has turned either on) or nothing to do at all.
      if (!ctx.isOwner) {
        if (store.user(ctx.sender).banned) return;
        if ((store.data.settings.mode ?? config.mode) === 'private') return;
      }
      return handleAutomation(ctx, { checkCooldown: (chat) => autoCooldowns.check(`auto:${chat}`, AUTO_COOLDOWN_MS) });
    }
    const cmd = registry.get(parsed.command);
    if (!cmd) return;
    Object.assign(ctx, { prefix: parsed.prefix, command: cmd.name, args: parsed.args, rest: parsed.rest });

    // ── access control ────────────────────────────────────────────────
    if (!ctx.isOwner) {
      if (store.user(ctx.sender).banned) return;
      if ((store.data.settings.mode ?? config.mode) === 'private') return;
    }
    if (cmd.owner && !ctx.isOwner) return ctx.reply('🔒 This command is for the bot owner only.');
    if (cmd.group && !ctx.isGroup) return ctx.reply('👥 This command only works in groups.');
    if (cmd.admin && !ctx.isOwner && !(await ctx.isAdmin())) return ctx.reply('🛡️ Group admins only.');
    if (cmd.botAdmin && !(await ctx.isBotAdmin())) return ctx.reply('🤖 Make me a group admin first, then try again.');

    // ── rate limits ───────────────────────────────────────────────────
    if (!ctx.isOwner) {
      if (!limiter.hit(ctx.sender)) {
        if (!warnedRecently(ctx.sender)) await ctx.reply('🐢 Slow down a little — too many commands at once.');
        return;
      }
      const wait = cooldowns.check(`${ctx.sender}:${cmd.name}`, cmd.cooldown * 1000);
      if (wait > 0) {
        if (!warnedRecently(`${ctx.sender}:${cmd.name}`))
          await ctx.reply(`⏳ Wait ${Math.ceil(wait / 1000)}s before using *${cmd.name}* again.`);
        return;
      }
    }

    // ── run ───────────────────────────────────────────────────────────
    try {
      if (config.humanDelay) await sleep(150 + Math.random() * 450);
      if (config.autoPresence) ctx.typing('composing');
      store.countCommand(cmd.name);
      await cmd.run(ctx);
    } catch (err) {
      if (err instanceof UserError) {
        await ctx.reply(err.message).catch(() => {});
      } else {
        log.error({ err, command: cmd.name }, 'command failed');
        await ctx.react('❌').catch(() => {});
        await ctx.reply('⚠️ Something went wrong while running that command.').catch(() => {});
      }
    } finally {
      if (config.autoPresence) ctx.typing('paused');
    }
  };
}
