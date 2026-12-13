import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

const commandSchema = z.object({
  name: z.string().regex(/^[a-z0-9_-]+$/, 'name must be lowercase letters, digits, _ or -'),
  aliases: z.array(z.string().regex(/^[a-z0-9_-]+$/)).default([]),
  category: z.string().min(1),
  description: z.string().min(1),
  usage: z.string().default(''),
  cooldown: z.number().min(0).default(3),
  owner: z.boolean().default(false),
  group: z.boolean().default(false),
  admin: z.boolean().default(false),
  botAdmin: z.boolean().default(false),
  hidden: z.boolean().default(false),
  run: z.function(),
});

export class Registry {
  #byName = new Map();
  #commands = [];

  add(raw, source = 'unknown') {
    const parsed = commandSchema.safeParse(raw);
    if (!parsed.success) {
      const why = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Invalid command in ${source}: ${why}`);
    }
    const cmd = { ...parsed.data, run: raw.run };
    for (const key of [cmd.name, ...cmd.aliases]) {
      if (this.#byName.has(key)) throw new Error(`Duplicate command name/alias "${key}" (${source})`);
      this.#byName.set(key, cmd);
    }
    this.#commands.push(cmd);
    return cmd;
  }

  get(name) {
    return this.#byName.get(name);
  }

  list({ includeHidden = false } = {}) {
    return this.#commands.filter((c) => includeHidden || !c.hidden);
  }

  categories() {
    const map = new Map();
    for (const c of this.list()) {
      if (!map.has(c.category)) map.set(c.category, []);
      map.get(c.category).push(c);
    }
    return map;
  }

  get size() {
    return this.#commands.length;
  }
}

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.name.endsWith('.js')) yield full;
  }
}

/** Import every `*.js` under `dir`; each default export is a command or an array of commands. */
export async function loadCommands(dir) {
  const registry = new Registry();
  for (const file of [...walk(dir)].sort()) {
    const mod = await import(pathToFileURL(file).href);
    const exported = mod.default ?? [];
    for (const cmd of Array.isArray(exported) ? exported : [exported]) {
      registry.add(cmd, path.relative(dir, file));
    }
  }
  return registry;
}
