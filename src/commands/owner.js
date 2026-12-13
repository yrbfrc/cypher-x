import { UserError, usage } from '../core/errors.js';
import { numberOf } from '../lib/jid.js';

export default [
  {
    name: 'mode',
    category: 'owner',
    description: 'Switch between public (everyone) and private (owner only)',
    usage: 'public | private',
    owner: true,
    async run(ctx) {
      const arg = ctx.args[0]?.toLowerCase();
      const current = ctx.store.data.settings.mode ?? ctx.config.mode;
      if (!['public', 'private'].includes(arg))
        return ctx.reply(`⚙️ Mode is *${current}*. Use *${ctx.prefix}mode public|private*.`);
      ctx.store.data.settings.mode = arg;
      ctx.store.save();
      await ctx.reply(`⚙️ Mode set to *${arg}*.`);
    },
  },
  {
    name: 'ban',
    category: 'owner',
    description: 'Stop the bot from responding to a user',
    usage: '@user',
    owner: true,
    async run(ctx) {
      const target = ctx.target();
      if (!target) throw usage(ctx, '@user');
      if (ctx.config.owners.includes(numberOf(target))) throw new UserError("👑 I won't ban an owner.");
      ctx.store.user(target).banned = true;
      ctx.store.save();
      await ctx.send({ text: `🔨 @${numberOf(target)} is banned.`, mentions: [target] });
    },
  },
  {
    name: 'unban',
    category: 'owner',
    description: 'Let a banned user use the bot again',
    usage: '@user',
    owner: true,
    async run(ctx) {
      const target = ctx.target();
      if (!target) throw usage(ctx, '@user');
      delete ctx.store.user(target).banned;
      ctx.store.save();
      await ctx.send({ text: `✅ @${numberOf(target)} is unbanned.`, mentions: [target] });
    },
  },
  {
    name: 'block',
    category: 'owner',
    description: 'Block a WhatsApp user',
    usage: '@user',
    owner: true,
    async run(ctx) {
      const target = ctx.target();
      if (!target) throw usage(ctx, '@user');
      await ctx.sock.updateBlockStatus(target, 'block');
      await ctx.react('🚫');
    },
  },
  {
    name: 'unblock',
    category: 'owner',
    description: 'Unblock a WhatsApp user',
    usage: '@user',
    owner: true,
    async run(ctx) {
      const target = ctx.target();
      if (!target) throw usage(ctx, '@user');
      await ctx.sock.updateBlockStatus(target, 'unblock');
      await ctx.react('✅');
    },
  },
  {
    name: 'leave',
    category: 'owner',
    description: 'Make the bot leave this group',
    owner: true,
    group: true,
    async run(ctx) {
      await ctx.reply('👋 Bye everyone!');
      await ctx.sock.groupLeave(ctx.chat);
    },
  },
  {
    name: 'restart',
    category: 'owner',
    description: 'Restart the bot (needs Docker, PM2, systemd or a panel that auto-restarts)',
    owner: true,
    async run(ctx) {
      await ctx.reply('🔄 Restarting…');
      ctx.store.flush();
      setTimeout(() => process.exit(0), 500);
    },
  },
];
