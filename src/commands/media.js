import { UserError } from '../core/errors.js';
import { imageToWebp, stickerToPng, videoToWebp, withExif } from '../lib/sticker.js';

export default [
  {
    name: 'sticker',
    aliases: ['s', 'stiker'],
    category: 'media',
    description: 'Make a sticker from an image, GIF or short video',
    usage: '[pack | author]  (send or reply to media)',
    cooldown: 8,
    async run(ctx) {
      const media = await ctx.getMedia(['image', 'video', 'sticker']);
      const [pack, author] = ctx.rest.split('|').map((s) => s.trim());
      const meta = { pack: pack || ctx.config.sticker.pack, author: author || ctx.config.sticker.author };
      let webp;
      if (media.kind === 'video') webp = await videoToWebp(media.buffer);
      else if (media.kind === 'sticker') webp = media.buffer;
      else webp = await imageToWebp(media.buffer);
      await ctx.send({ sticker: await withExif(webp, meta) }, { quoted: ctx.msg });
    },
  },
  {
    name: 'toimg',
    aliases: ['toimage'],
    category: 'media',
    description: 'Turn a sticker back into an image',
    usage: '(reply to a sticker)',
    cooldown: 8,
    async run(ctx) {
      const media = await ctx.getMedia(['sticker']);
      let image;
      try {
        image = await stickerToPng(media.buffer);
      } catch {
        throw new UserError('🖼️ I could not read that sticker.');
      }
      await ctx.send({ image, caption: '✅ Done' }, { quoted: ctx.msg });
    },
  },
];
