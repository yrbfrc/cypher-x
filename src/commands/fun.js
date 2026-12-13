import crypto from 'node:crypto';
import { UserError, usage } from '../core/errors.js';
import { fetchJson } from '../lib/http.js';
import { pick } from '../lib/text.js';

const EIGHT_BALL = [
  'It is certain.',
  'Without a doubt.',
  'Yes — definitely.',
  'Most likely.',
  'Signs point to yes.',
  'Ask again later.',
  'Cannot predict now.',
  "Don't count on it.",
  'My sources say no.',
  'Very doubtful.',
];

export default [
  {
    name: '8ball',
    aliases: ['eightball'],
    category: 'fun',
    description: 'Ask the magic 8-ball',
    usage: '<question>',
    async run(ctx) {
      if (!ctx.rest) throw usage(ctx, '<question>');
      await ctx.reply(`🎱 ${pick(EIGHT_BALL)}`);
    },
  },
  {
    name: 'flip',
    aliases: ['coin'],
    category: 'fun',
    description: 'Flip a coin',
    async run(ctx) {
      await ctx.reply(crypto.randomInt(2) ? '🪙 *Heads!*' : '🪙 *Tails!*');
    },
  },
  {
    name: 'dice',
    aliases: ['roll'],
    category: 'fun',
    description: 'Roll dice — 6-sided by default, or NdM like 2d20',
    usage: '[NdM]',
    async run(ctx) {
      const m = /^(\d{1,2})?d(\d{1,4})$/i.exec(ctx.args[0] ?? 'd6') ?? /^(\d{1,4})$/.exec(ctx.args[0] ?? '');
      const count = m?.length === 3 ? Number(m[1] ?? 1) : 1;
      const sides = m?.length === 3 ? Number(m[2]) : Number(m?.[1] ?? 6);
      if (!m || count < 1 || count > 20 || sides < 2) throw usage(ctx, '[NdM]  — e.g. 2d6');
      const rolls = Array.from({ length: count }, () => crypto.randomInt(1, sides + 1));
      await ctx.reply(`🎲 ${rolls.join(' + ')}${count > 1 ? ` = *${rolls.reduce((a, b) => a + b, 0)}*` : ''}`);
    },
  },
  {
    name: 'choose',
    aliases: ['pick'],
    category: 'fun',
    description: 'Let the bot decide between options',
    usage: 'option1 | option2 | …',
    async run(ctx) {
      const options = ctx.rest
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (options.length < 2) throw usage(ctx, 'pizza | burgers | sushi');
      await ctx.reply(`🤔 I choose: *${pick(options)}*`);
    },
  },
  {
    name: 'joke',
    category: 'fun',
    description: 'A random joke',
    cooldown: 5,
    async run(ctx) {
      const j = await fetchJson('https://official-joke-api.appspot.com/random_joke');
      await ctx.reply(`😄 ${j.setup}\n\n${j.punchline}`);
    },
  },
  {
    name: 'fact',
    category: 'fun',
    description: 'A random fact',
    cooldown: 5,
    async run(ctx) {
      const f = await fetchJson('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en');
      if (!f.text) throw new UserError('🤷 No fact today.');
      await ctx.reply(`💡 ${f.text}`);
    },
  },
  {
    name: 'quote',
    category: 'fun',
    description: 'An inspiring quote',
    cooldown: 5,
    async run(ctx) {
      const [q] = await fetchJson('https://zenquotes.io/api/random');
      if (!q) throw new UserError('🤷 No quote today.');
      await ctx.reply(`💬 “${q.q}”\n— _${q.a}_`);
    },
  },
];
