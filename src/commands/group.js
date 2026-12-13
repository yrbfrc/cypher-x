import { UserError, usage } from '../core/errors.js';
import { isAdminIn } from '../core/groups.js';
import { numberOf } from '../lib/jid.js';

const everyone = async (ctx) => (await ctx.groupMeta()).participants.map((p) => p.id);

async function requireTarget(ctx) {
  const target = ctx.target();
  if (!target) throw usage(ctx, '@user  — or reply to their message');
  const meta = await ctx.groupMeta();
  if (ctx.isSelf(target)) throw new UserError("🙃 I won't do that to you.");
  if (ctx.bot.user && [ctx.bot.user.id, ctx.bot.user.lid].some((id) => id && numberOf(id) === numberOf(target))) {
    throw new UserError("🙃 I won't do that to myself.");
  }
  return { target, meta };
}

const toggle = (key, label, on, off) => ({
  name: key,
  category: 'group',
  description: `Turn the ${label} message on or off`,
  usage: 'on | off',
  group: true,
  admin: true,
  async run(ctx) {
    const arg = ctx.args[0]?.toLowerCase();
    const settings = ctx.store.group(ctx.chat);
    if (!['on', 'off'].includes(arg))
      return ctx.reply(
        `${label} message is currently *${settings[key] ? 'on' : 'off'}*.\nUse *${ctx.prefix}${key} on|off*.`,
      );
    settings[key] = arg === 'on';
    ctx.store.save();
    await ctx.reply(arg === 'on' ? on : off);
  },
});

export default [
  {
    name: 'tagall',
    aliases: ['everyone'],
    category: 'group',
    description: 'Mention every member',
    usage: '[message]',
    group: true,
    admin: true,
    cooldown: 30,
    async run(ctx) {
      const members = await everyone(ctx);
      const list = members.map((m) => `@${numberOf(m)}`).join(' ');
      await ctx.send(
        { text: `📢 ${ctx.rest || 'Attention everyone!'}\n\n${list}`, mentions: members },
        { quoted: ctx.msg },
      );
    },
  },
  {
    name: 'hidetag',
    aliases: ['announce'],
    category: 'group',
    description: 'Send a message that silently notifies everyone',
    usage: '<message>',
    group: true,
    admin: true,
    cooldown: 30,
    async run(ctx) {
      const text = ctx.rest || ctx.quotedText;
      if (!text) throw usage(ctx, '<message>');
      await ctx.send({ text, mentions: await everyone(ctx) });
    },
  },
  {
    name: 'kick',
    aliases: ['remove'],
    category: 'group',
    description: 'Remove a member',
    usage: '@user',
    group: true,
    admin: true,
    botAdmin: true,
    async run(ctx) {
      const { target, meta } = await requireTarget(ctx);
      if (isAdminIn(meta, [target])) throw new UserError("🛡️ I can't remove an admin. Demote them first.");
      await ctx.sock.groupParticipantsUpdate(ctx.chat, [target], 'remove');
      await ctx.react('✅');
    },
  },
  {
    name: 'promote',
    category: 'group',
    description: 'Make a member an admin',
    usage: '@user',
    group: true,
    admin: true,
    botAdmin: true,
    async run(ctx) {
      const { target } = await requireTarget(ctx);
      await ctx.sock.groupParticipantsUpdate(ctx.chat, [target], 'promote');
      await ctx.send({ text: `⬆️ @${numberOf(target)} is now an admin.`, mentions: [target] });
    },
  },
  {
    name: 'demote',
    category: 'group',
    description: 'Remove admin rights from a member',
    usage: '@user',
    group: true,
    admin: true,
    botAdmin: true,
    async run(ctx) {
      const { target } = await requireTarget(ctx);
      await ctx.sock.groupParticipantsUpdate(ctx.chat, [target], 'demote');
      await ctx.send({ text: `⬇️ @${numberOf(target)} is no longer an admin.`, mentions: [target] });
    },
  },
  {
    name: 'antilink',
    category: 'group',
    description: 'Delete links from non-admins (invite = WhatsApp invites only, all = any link)',
    usage: 'off | invite | all',
    group: true,
    admin: true,
    async run(ctx) {
      const arg = ctx.args[0]?.toLowerCase();
      const settings = ctx.store.group(ctx.chat);
      if (!['off', 'invite', 'all'].includes(arg))
        return ctx.reply(
          `🔗 Anti-link is *${settings.antilink || 'off'}*.\nUse *${ctx.prefix}antilink off|invite|all*.`,
        );
      if (arg !== 'off' && !(await ctx.isBotAdmin()))
        throw new UserError("🤖 Make me a group admin first, otherwise I can't delete messages.");
      settings.antilink = arg === 'off' ? false : arg;
      ctx.store.save();
      await ctx.reply(arg === 'off' ? '🔗 Anti-link is now *off*.' : `🚫 Anti-link is now *${arg}*.`);
    },
  },
  toggle('welcome', 'welcome', '👋 Welcome messages are *on*.', '👋 Welcome messages are *off*.'),
  toggle('goodbye', 'goodbye', '👋 Goodbye messages are *on*.', '👋 Goodbye messages are *off*.'),
  {
    name: 'groupinfo',
    aliases: ['ginfo'],
    category: 'group',
    description: 'Show info about this group',
    group: true,
    cooldown: 10,
    async run(ctx) {
      const meta = await ctx.groupMeta();
      const admins = meta.participants.filter((p) => p.admin).length;
      const created = meta.creation
        ? new Date(meta.creation * 1000).toLocaleDateString('en-GB', {
            dateStyle: 'long',
            timeZone: ctx.config.timezone,
          })
        : '—';
      const s = ctx.store.group(ctx.chat);
      await ctx.reply(
        [
          `👥 *${meta.subject}*`,
          meta.desc ? `📝 ${meta.desc.slice(0, 300)}` : '',
          `Members: ${meta.participants.length} (${admins} admins)`,
          `Created: ${created}`,
          `Anti-link: ${s.antilink || 'off'} · Welcome: ${s.welcome ? 'on' : 'off'} · Goodbye: ${s.goodbye ? 'on' : 'off'}`,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    },
  },
  {
    name: 'invitelink',
    aliases: ['link'],
    category: 'group',
    description: 'Get the group invite link',
    group: true,
    admin: true,
    botAdmin: true,
    cooldown: 10,
    async run(ctx) {
      await ctx.reply(`🔗 https://chat.whatsapp.com/${await ctx.sock.groupInviteCode(ctx.chat)}`);
    },
  },
  {
    name: 'mute',
    aliases: ['close'],
    category: 'group',
    description: 'Only admins can send messages',
    group: true,
    admin: true,
    botAdmin: true,
    async run(ctx) {
      await ctx.sock.groupSettingUpdate(ctx.chat, 'announcement');
      await ctx.reply('🔇 Only admins can send messages now.');
    },
  },
  {
    name: 'unmute',
    aliases: ['open'],
    category: 'group',
    description: 'Let everyone send messages again',
    group: true,
    admin: true,
    botAdmin: true,
    async run(ctx) {
      await ctx.sock.groupSettingUpdate(ctx.chat, 'not_announcement');
      await ctx.reply('🔊 Everyone can send messages again.');
    },
  },
  {
    name: 'poll',
    category: 'group',
    description: 'Create a WhatsApp poll',
    usage: 'Question | option 1 | option 2 …',
    cooldown: 10,
    async run(ctx) {
      const [name, ...values] = ctx.rest
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (!name || values.length < 2) throw usage(ctx, 'Best snack? | Chips | Fruit | Cake');
      if (values.length > 12) throw new UserError('📊 A poll can have at most 12 options.');
      await ctx.send({ poll: { name, values, selectableCount: 1 } });
    },
  },
];
