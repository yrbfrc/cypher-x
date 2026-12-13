import { describe, expect, it } from 'vitest';
import { formatBytes, formatDuration, parseCommand, truncate } from '../src/lib/text.js';
import { isPhoneNumberJid, mask, numberOf, sameUser, stableJid } from '../src/lib/jid.js';

describe('parseCommand', () => {
  const prefixes = ['.', '!'];

  it('parses command, args and rest', () => {
    expect(parseCommand('.Ping now  please', prefixes)).toEqual({
      prefix: '.',
      command: 'ping',
      rest: 'now  please',
      args: ['now', 'please'],
    });
  });

  it('keeps newlines in rest', () => {
    expect(parseCommand('!say hello\nworld', prefixes).rest).toBe('hello\nworld');
  });

  it('ignores text without a prefix or without a command', () => {
    expect(parseCommand('hello', prefixes)).toBeNull();
    expect(parseCommand('.', prefixes)).toBeNull();
    expect(parseCommand('. ping', prefixes)).toBeNull();
    expect(parseCommand(undefined, prefixes)).toBeNull();
  });

  it('prefers the longest matching prefix', () => {
    expect(parseCommand('..ping', ['.', '..']).command).toBe('ping');
    expect(parseCommand('..ping', ['.', '..']).prefix).toBe('..');
  });
});

describe('formatters', () => {
  it('formats durations', () => {
    expect(formatDuration(5)).toBe('5s');
    expect(formatDuration(3661)).toBe('1h 1m 1s');
    expect(formatDuration(90061)).toBe('1d 1h 1m 1s');
  });
  it('formats bytes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 ** 3)).toBe('5.0 GB');
  });
  it('truncates', () => {
    expect(truncate('abcdef', 4)).toBe('abc…');
    expect(truncate('abc', 4)).toBe('abc');
  });
});

describe('jid helpers', () => {
  it('normalises ids', () => {
    expect(numberOf('254712345678:12@s.whatsapp.net')).toBe('254712345678');
    expect(sameUser('1:5@s.whatsapp.net', '1@lid')).toBe(true);
    expect(sameUser('', '')).toBe(false);
    expect(mask('254712345678')).toBe('254••••678');
  });

  it('prefers the phone-number form when stabilising a JID pair', () => {
    const pn = '254712345678@s.whatsapp.net';
    const lid = '999888777@lid';
    expect(isPhoneNumberJid(pn)).toBe(true);
    expect(isPhoneNumberJid(lid)).toBe(false);
    expect(stableJid(pn, lid)).toBe(pn);
    expect(stableJid(lid, pn)).toBe(pn);
    expect(stableJid(lid, undefined)).toBe(lid);
    expect(stableJid(undefined, pn)).toBe(pn);
    expect(stableJid(undefined, undefined)).toBeUndefined();
  });
});
