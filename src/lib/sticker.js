import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import webp from 'node-webpmux';
import { UserError } from '../core/errors.js';

const { Image } = webp;
const MAX_STICKER_BYTES = 950_000;

function buildExif({ pack, author }) {
  const json = {
    'sticker-pack-id': crypto.randomUUID(),
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    emojis: ['🤖'],
  };
  const header = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16,
    0x00, 0x00, 0x00,
  ]);
  const body = Buffer.from(JSON.stringify(json), 'utf8');
  const exif = Buffer.concat([header, body]);
  exif.writeUIntLE(body.length, 14, 4);
  return exif;
}

/** Embed pack name / author into a WebP sticker. */
export async function withExif(webpBuffer, meta) {
  const img = new Image();
  await img.load(webpBuffer);
  img.exif = buildExif(meta);
  return img.save(null);
}

export async function imageToWebp(buffer) {
  return sharp(buffer, { animated: true })
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 80 })
    .toBuffer();
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-2000)));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(stderr || `${cmd} exited with ${code}`))));
  });
}

export async function videoToWebp(buffer) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cypherx-'));
  const input = path.join(dir, 'in.mp4');
  const output = path.join(dir, 'out.webp');
  try {
    await fs.writeFile(input, buffer);
    for (const [fps, quality] of [
      [12, 50],
      [10, 30],
    ]) {
      const vf = `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000`;
      try {
        await run('ffmpeg', [
          '-y',
          '-i',
          input,
          '-t',
          '8',
          '-vf',
          vf,
          '-c:v',
          'libwebp',
          '-quality',
          String(quality),
          '-loop',
          '0',
          '-an',
          '-vsync',
          '0',
          output,
        ]);
      } catch (err) {
        if (err.code === 'ENOENT') throw new UserError('🎞️ Video stickers need *ffmpeg* installed on the bot host.');
        throw new UserError('🎞️ I could not convert that video.');
      }
      const out = await fs.readFile(output);
      if (out.length <= MAX_STICKER_BYTES) return out;
    }
    throw new UserError('🎞️ That clip is too big for a sticker — try a shorter one.');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export async function stickerToPng(buffer) {
  return sharp(buffer).png().toBuffer();
}
