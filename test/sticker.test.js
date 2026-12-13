import sharp from 'sharp';
import webp from 'node-webpmux';
import { describe, expect, it } from 'vitest';
import { imageToWebp, stickerToPng, withExif } from '../src/lib/sticker.js';

const png = () =>
  sharp({ create: { width: 300, height: 120, channels: 4, background: { r: 0, g: 200, b: 255, alpha: 1 } } })
    .png()
    .toBuffer();

describe('stickers', () => {
  it('converts an image to a 512x512 webp with pack metadata', async () => {
    const out = await withExif(await imageToWebp(await png()), { pack: 'Cypher X', author: 'yrbfrc' });
    expect(out.subarray(0, 4).toString()).toBe('RIFF');
    expect(out.subarray(8, 12).toString()).toBe('WEBP');

    const meta = await sharp(out).metadata();
    expect([meta.width, meta.height]).toEqual([512, 512]);

    const img = new webp.Image();
    await img.load(out);
    expect(img.exif.toString('utf8')).toContain('yrbfrc');
  });

  it('turns a sticker back into a PNG', async () => {
    const png2 = await stickerToPng(await imageToWebp(await png()));
    expect(png2.subarray(1, 4).toString()).toBe('PNG');
  });
});
