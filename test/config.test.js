import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('provides sensible defaults', () => {
    const c = loadConfig({});
    expect(c.name).toBe('Cypher X');
    expect(c.prefixes).toEqual(['.', '!', '/']);
    expect(c.owners).toEqual([]);
    expect(c.mode).toBe('public');
    expect(c.autoPresence).toBe(true);
    expect(c.autoRead).toBe(false);
    expect(c.dashboard).toEqual({ enabled: true, port: 3000, token: null });
    expect(c.ai.provider).toBe('gemini');
    expect(c.ai.gemini.apiKey).toBeNull();
    expect(c.ai.openai).toEqual({ apiKey: null, baseUrl: 'https://api.openai.com/v1', model: null });
    expect(c.ai.anthropic).toEqual({ apiKey: null, model: null });
    expect(c.autoreplyDefault).toBe('off');
    expect(c.autoreactDefault).toBe(false);
  });

  it('parses lists, digits and booleans', () => {
    const c = loadConfig({
      PREFIXES: '. , #',
      OWNER_NUMBERS: '+254 712-345-678, 1555 000',
      PAIRING_NUMBER: '+254 712 345 678',
      AUTO_READ: 'TRUE',
      DASHBOARD: 'off',
      PORT: '8080',
      MODE: 'private',
      AI_PROVIDER: 'openai',
      OPENAI_BASE_URL: 'http://localhost:11434/v1/',
      OPENAI_MODEL: 'llama3',
    });
    expect(c.prefixes).toEqual(['.', '#']);
    expect(c.owners).toEqual(['254712345678', '1555000']);
    expect(c.pairingNumber).toBe('254712345678');
    expect(c.autoRead).toBe(true);
    expect(c.dashboard.enabled).toBe(false);
    expect(c.dashboard.port).toBe(8080);
    expect(c.mode).toBe('private');
    expect(c.ai.provider).toBe('openai');
    expect(c.ai.openai).toEqual({ apiKey: null, baseUrl: 'http://localhost:11434/v1', model: 'llama3' });
  });

  it('throws a readable error for invalid values', () => {
    expect(() => loadConfig({ PORT: 'abc', MODE: 'nope' })).toThrow(/Invalid configuration/);
    expect(() => loadConfig({ PORT: '99999' })).toThrow(/PORT/);
  });
});
