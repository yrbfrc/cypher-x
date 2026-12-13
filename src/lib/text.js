/**
 * Parse a chat message body into a command invocation.
 * Returns null when the text does not start with one of the prefixes.
 */
export function parseCommand(text, prefixes) {
  const body = String(text ?? '').trimStart();
  const prefix = [...prefixes].sort((a, b) => b.length - a.length).find((p) => body.startsWith(p));
  if (!prefix) return null;
  const after = body.slice(prefix.length);
  const match = /^(\S+)(?:\s+([\s\S]*))?$/.exec(after);
  if (!match) return null;
  const command = match[1].toLowerCase();
  const rest = (match[2] ?? '').trim();
  return { prefix, command, rest, args: rest ? rest.split(/\s+/) : [] };
}

export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s % 60}s`);
  return parts.join(' ');
}

export function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function truncate(text, max = 1000) {
  const t = String(text);
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function pick(array) {
  return array[Math.floor(Math.random() * array.length)];
}

export const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
export const WA_INVITE_RE = /chat\.whatsapp\.com\/[A-Za-z0-9]{10,}/i;
