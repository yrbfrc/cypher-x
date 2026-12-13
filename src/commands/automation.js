import { UserError } from '../core/errors.js';
import { autoreactEnabled, autoreplyMode } from '../core/autoreply.js';

const MODES = ['off', 'dm', 'mention', 'all'];
const MODE_DESCRIPTIONS = {
  off: 'commands only (`.ai` etc.) — nothing unprompted',
  dm: 'auto-reply with AI to every private message',
  mention: 'auto-reply only when @mentioned or replied to (in a DM this behaves like `dm`)',
  all: 'auto-reply to every message here, no mention needed',
};

export default [
  {
    name: 'autoreply',
    category: 'automation',
    description: 'Switch for unprompted AI replies in this chat: off, dm, mention, or all',
    usage: 'off | dm | mention | all',
    cooldown: 2,
    async run(ctx) {
      const arg = ctx.args[0]?.toLowerCase();
      if (ctx.isGroup && !ctx.isOwner && !(await ctx.isAdmin()))
        throw new UserError('🛡️ Only group admins can change this here.');
      const scope = ctx.isGroup ? ctx.store.group(ctx.chat) : ctx.store.user(ctx.chat);
      if (!arg) {
        const current = autoreplyMode(ctx);
        return ctx.reply(
          [
            `🔁 Auto-reply here is *${current}* — ${MODE_DESCRIPTIONS[current]}.`,
            `Use *${ctx.prefix}autoreply <mode>*: ${MODES.join(' / ')}`,
          ].join('\n'),
        );
      }
      if (!MODES.includes(arg)) throw new UserError(`❓ Unknown mode. Choose one of: ${MODES.join(', ')}.`);
      scope.autoreply = arg;
      ctx.store.save();
      await ctx.reply(`🔁 Auto-reply set to *${arg}* — ${MODE_DESCRIPTIONS[arg]}.`);
    },
  },
  {
    name: 'autoreact',
    category: 'automation',
    description: 'Switch for emoji reactions to messages (links, jokes, greetings…) — no AI call',
    usage: 'on | off',
    cooldown: 2,
    async run(ctx) {
      const arg = ctx.args[0]?.toLowerCase();
      if (ctx.isGroup && !ctx.isOwner && !(await ctx.isAdmin()))
        throw new UserError('🛡️ Only group admins can change this here.');
      const scope = ctx.isGroup ? ctx.store.group(ctx.chat) : ctx.store.user(ctx.chat);
      if (!['on', 'off'].includes(arg)) {
        return ctx.reply(
          `😄 Auto-react here is *${autoreactEnabled(ctx) ? 'on' : 'off'}*.\nUse *${ctx.prefix}autoreact on|off*.`,
        );
      }
      scope.autoreact = arg === 'on';
      ctx.store.save();
      await ctx.reply(`😄 Auto-react is now *${arg}*.`);
    },
  },
];
