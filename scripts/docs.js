// Prints a Markdown table of every command, grouped by category.
// `npm run docs` — paste the output into README.md (or let it update the README in place with --write).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCommands } from '../src/core/registry.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = await loadCommands(path.join(root, 'src/commands'));

const out = [];
for (const [category, list] of registry.categories()) {
  out.push(`### ${category[0].toUpperCase()}${category.slice(1)}`, '', '| Command | What it does |', '| --- | --- |');
  for (const c of list) {
    const usage = c.usage ? ` ${c.usage}` : '';
    const aliases = c.aliases.length ? ` _(also: ${c.aliases.join(', ')})_` : '';
    out.push(`| \`.${c.name}${usage}\`${aliases} | ${c.description} |`.replaceAll('|  |', '|'));
  }
  out.push('');
}
const table = out.join('\n').trim();

if (process.argv.includes('--write')) {
  const file = path.join(root, 'README.md');
  const readme = fs.readFileSync(file, 'utf8');
  const next = readme.replace(/(<!-- commands:start -->)[\s\S]*(<!-- commands:end -->)/, `$1\n\n${table}\n\n$2`);
  fs.writeFileSync(file, next);
  console.log(`README updated (${registry.size} commands)`);
} else {
  console.log(table);
}
