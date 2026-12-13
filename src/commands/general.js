import os from 'node:os';
import { UserError } from '../core/errors.js';
import { AUTHOR, REPO_URL, VERSION } from '../lib/meta.js';
import { formatBytes, formatDuration } from '../lib/text.js';

const ICONS = {
  general: '🧭',
  ai: '🧠',
  tools: '🧰',
  media: '🎨',
  fun: '🎲',
  group: '👥',
  owner: '👑',
};

export default [
  {
    name: 'menu',
    aliases: ['m', 'commands'],
    category: 'general',
    description: 'Show all commands, or one category',
    usage: '[category]',
    async run(ctx) {
      const { registry, config, prefix } = ctx;
      const categories = registry.categories();
      const wanted = ctx.args[0]?.toLowerCase();

      if (wanted) {
        const list = categories.get(wanted);
        if (!list) throw new UserError(`❓ No category named *${wanted}*. Try *${prefix}menu*.`);
        const lines = list.map((c) => `› *${prefix}${c.name}* ${c.usage ? `_${c.usage}_ ` : ''}— ${c.description}`);
        return ctx.reply(`${ICONS[wanted] ?? '📁'} *${wanted.toUpperCase()}*\n\n${lines.join('\n')}`);
      }

      const sections = [...categories].map(
        ([name, list]) =>
          `${ICONS[name] ?? '📁'} *${name.toUpperCase()}* (${list.length})\n${list.map((c) => `${prefix}${c.name}`).join('  ')}`,
      );
      const mode = ctx.store.data.settings.mode ?? config.mode;
      await ctx.reply(
        [
          `╭─〔 *${config.name}* v${VERSION} 〕`,
          `│ 👋 Hi ${ctx.pushName || 'there'}!`,
          `│ Prefix: ${config.prefixes.join('  ')}  ·  Mode: ${mode}`,
          `│ ${registry.size} commands`,
          '╰──────────────',
          '',
          sections.join('\n\n'),
          '',
          `_${prefix}help <command> for details · ${prefix}menu <category> for descriptions_`,
        ].join('\n'),
      );
    },
  },
  {
    name: 'help',
    aliases: ['h'],
    category: 'general',
    description: 'Explain a single command',
    usage: '<command>',
    async run(ctx) {
      const name = ctx.args[0]?.toLowerCase().replace(/^[^a-z0-9]+/, '');
      if (!name) return ctx.reply(`ℹ️ Try *${ctx.prefix}menu* for everything, or *${ctx.prefix}help <command>*.`);
      const cmd = ctx.registry.get(name);
      if (!cmd) throw new UserError(`❓ I don't know a command called *${name}*.`);
      const flags = [
        cmd.owner && 'owner only',
        cmd.group && 'groups only',
        cmd.admin && 'admins only',
        cmd.botAdmin && 'bot must be admin',
      ].filter(Boolean);
      await ctx.reply(
        [
          `*${ctx.prefix}${cmd.name}* — ${cmd.description}`,
          cmd.usage && `Usage: ${ctx.prefix}${cmd.name} ${cmd.usage}`,
          cmd.aliases.length && `Aliases: ${cmd.aliases.map((a) => ctx.prefix + a).join(', ')}`,
          `Cooldown: ${cmd.cooldown}s`,
          flags.length && `Requires: ${flags.join(', ')}`,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    },
  },
  {
    name: 'ping',
    aliases: ['p'],
    category: 'general',
    description: 'Check that the bot is alive and how fast it answers',
    cooldown: 5,
    async run(ctx) {
      const t0 = performance.now();
      const sent = await ctx.reply('🏓 Pinging…');
      const ms = Math.round(performance.now() - t0);
      await ctx.send({ text: `🏓 Pong! *${ms} ms*`, edit: sent.key });
    },
  },
  {
    name: 'status',
    aliases: ['uptime', 'sys'],
    category: 'general',
    description: 'Uptime and server stats',
    cooldown: 10,
    async run(ctx) {
      const mem = process.memoryUsage();
      await ctx.reply(
        [
          `📊 *${ctx.config.name} status*`,
          `⏱️ Uptime: ${formatDuration((Date.now() - ctx.bot.startedAt) / 1000)}`,
          `🔁 Reconnects: ${ctx.bot.reconnects}`,
          `🧠 Memory: ${formatBytes(mem.rss)} (host ${formatBytes(os.totalmem() - os.freemem())} / ${formatBytes(os.totalmem())})`,
          `⚙️ Node ${process.version} on ${os.platform()} ${os.arch()}`,
          `📦 ${ctx.registry.size} commands · v${VERSION}`,
        ].join('\n'),
      );
    },
  },
  {
    name: 'stats',
    category: 'general',
    description: 'Most used commands',
    cooldown: 10,
    async run(ctx) {
      const { messages, commands } = ctx.store.data.stats;
      const top = Object.entries(commands)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);
      const total = Object.values(commands).reduce((a, b) => a + b, 0);
      await ctx.reply(
        [
          `📈 *Usage*`,
          `Messages seen: ${messages}`,
          `Commands run: ${total}`,
          '',
          ...(top.length ? top.map(([n, c], i) => `${i + 1}. ${ctx.prefix}${n} — ${c}`) : ['Nothing yet.']),
        ].join('\n'),
      );
    },
  },
  {
    name: 'about',
    aliases: ['info'],
    category: 'general',
    description: 'About this bot',
    async run(ctx) {
      await ctx.reply(
        `🤖 *${ctx.config.name}* v${VERSION}\nA modular WhatsApp bot with AI, stickers, group tools and a live dashboard.\n\n👨‍💻 Made by *${AUTHOR}*\n🔗 ${REPO_URL}`,
      );
    },
  },
  {
    name: 'repo',
    aliases: ['source'],
    category: 'general',
    description: 'Link to the source code',
    async run(ctx) {
      await ctx.reply(`⭐ ${REPO_URL}`);
    },
  },
  {
    name: 'owner',
    aliases: ['creator'],
    category: 'general',
    description: "Get the owner's contact card",
    async run(ctx) {
      const owner = ctx.config.owners[0];
      if (!owner) throw new UserError('👑 No owner is configured for this bot.');
      const vcard = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${ctx.config.name} Owner`,
        `TEL;type=CELL;type=VOICE;waid=${owner}:+${owner}`,
        'END:VCARD',
      ].join('\n');
      await ctx.send(
        { contacts: { displayName: `${ctx.config.name} Owner`, contacts: [{ vcard }] } },
        { quoted: ctx.msg },
      );
    },
  },
  {
    name: 'whoami',
    category: 'general',
    description: 'Show how WhatsApp identifies you (useful for OWNER_NUMBERS)',
    async run(ctx) {
      await ctx.reply(
        [
          `🪪 *You*`,
          `Name: ${ctx.pushName || '—'}`,
          `IDs: ${ctx.senderIds.join(', ')}`,
          `Owner: ${ctx.isOwner ? 'yes' : 'no'}`,
          ctx.isGroup ? `Group admin: ${(await ctx.isAdmin()) ? 'yes' : 'no'}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      );
    },
  },
];
