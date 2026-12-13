import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Registry, loadCommands } from '../src/core/registry.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/commands');
const base = { name: 'x', category: 'test', description: 'd', run() {} };

describe('Registry', () => {
  it('rejects invalid commands and duplicates', () => {
    const r = new Registry();
    expect(() => r.add({ ...base, name: 'Bad Name' })).toThrow(/Invalid command/);
    expect(() => r.add({ name: 'x' })).toThrow(/Invalid command/);
    r.add(base);
    expect(() => r.add(base)).toThrow(/Duplicate/);
    expect(() => r.add({ ...base, name: 'y', aliases: ['x'] })).toThrow(/Duplicate/);
  });

  it('resolves aliases and hides hidden commands', () => {
    const r = new Registry();
    r.add({ ...base, aliases: ['ex'] });
    r.add({ ...base, name: 'secret', hidden: true });
    expect(r.get('ex').name).toBe('x');
    expect(r.list().map((c) => c.name)).toEqual(['x']);
    expect(r.list({ includeHidden: true })).toHaveLength(2);
  });
});

describe('bundled commands', () => {
  it('all load, are valid and have unique names/aliases', async () => {
    const r = await loadCommands(dir);
    expect(r.size).toBeGreaterThanOrEqual(45);
    const known = ['general', 'ai', 'tools', 'media', 'fun', 'group', 'owner', 'automation'];
    for (const c of r.list()) {
      expect(known).toContain(c.category);
      expect(typeof c.run).toBe('function');
    }
  });
});
