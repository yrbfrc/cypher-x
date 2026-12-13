import { usage } from '../core/errors.js';
import { getAi } from '../lib/ai.js';

export default [
  {
    name: 'ai',
    aliases: ['ask', 'chat', 'gemini'],
    category: 'ai',
    description: 'Chat with the AI (remembers the last few messages; attach/reply with an image to ask about it)',
    usage: '<question>',
    cooldown: 5,
    async run(ctx) {
      const image = await ctx.tryGetMedia(['image']);
      const prompt = [ctx.rest, ctx.quotedText && `Context (replied message): ${ctx.quotedText}`]
        .filter(Boolean)
        .join('\n\n');
      if (!ctx.rest && !ctx.quotedText && !image) throw usage(ctx, '<question>');
      const answer = await getAi(ctx.config).chat(ctx.chat, prompt || 'Describe this image.', image);
      await ctx.reply(answer);
    },
  },
  {
    name: 'aiprovider',
    category: 'ai',
    description: 'Show which AI backend and model are currently configured',
    owner: true,
    async run(ctx) {
      const ai = getAi(ctx.config);
      const providerCfg = ctx.config.ai[ai.providerName];
      const model = providerCfg.model ?? '(not set)';
      await ctx.reply(
        [
          `🤖 Provider: *${ai.providerName}*`,
          `Model: ${model}`,
          `Status: ${ai.enabled ? '✅ configured' : '❌ not configured'}`,
        ].join('\n'),
      );
    },
  },
  {
    name: 'aiclear',
    aliases: ['reset'],
    category: 'ai',
    description: 'Forget the AI conversation in this chat',
    async run(ctx) {
      getAi(ctx.config).clear(ctx.chat);
      await ctx.reply('🧹 Conversation cleared.');
    },
  },
  {
    name: 'describe',
    aliases: ['vision', 'ocr'],
    category: 'ai',
    description: 'Describe or read text in an image (send or reply to a picture)',
    usage: '[what to look for]',
    cooldown: 10,
    async run(ctx) {
      const image = await ctx.getMedia(['image']);
      const prompt = ctx.rest || 'Describe this image briefly. If it contains text, transcribe it.';
      await ctx.reply(await getAi(ctx.config).once(prompt, image));
    },
  },
  {
    name: 'summarize',
    aliases: ['tldr'],
    category: 'ai',
    description: 'Summarize the message you reply to (or the text you give)',
    usage: '[text]',
    cooldown: 10,
    async run(ctx) {
      const text = ctx.rest || ctx.quotedText;
      if (!text) throw usage(ctx, '<text>  — or reply to a long message');
      await ctx.reply(await getAi(ctx.config).once(`Summarize this in a few short bullet points:\n\n${text}`));
    },
  },
  {
    name: 'tr',
    aliases: ['translate'],
    category: 'ai',
    description: 'Translate text (or the replied message) into a language',
    usage: '<language> [text]',
    cooldown: 5,
    async run(ctx) {
      const [lang, ...words] = ctx.args;
      const text = words.join(' ') || ctx.quotedText;
      if (!lang || !text) throw usage(ctx, '<language> <text>  — e.g. ' + ctx.prefix + 'tr swahili good morning');
      const out = await getAi(ctx.config).once(
        `Translate the following text into ${lang}. Reply with the translation only.\n\n${text}`,
      );
      await ctx.reply(out);
    },
  },
];
