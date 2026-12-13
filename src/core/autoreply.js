import { getAi } from '../lib/ai.js';

// Simple, cheap pattern -> emoji reactions. No AI call, no cost, just a vibe check.
const REACT_RULES = [
  [/https?:\/\/\S+/i, '🔗'],
  [/\b(lol|lmao|haha+|😂|🤣)\b/i, '😂'],
  [/\b(congrat(s|ulations)?|happy birthday|promotion)\b/i, '🎉'],
  [/\b(sad|sorry for your loss|rip)\b/i, '😢'],
  [/\b(good morning|good night|goodnight)\b/i, '🌙'],
  [/[?？]\s*$/, '🤔'],
];

/** Per-chat setting: 'off' | 'dm' | 'mention' | 'all'. Falls back to the configured default. */
export function autoreplyMode(ctx) {
  const scope = ctx.isGroup ? ctx.store.group(ctx.chat) : ctx.store.user(ctx.chat);
  return scope.autoreply ?? ctx.config.autoreplyDefault;
}

export function autoreactEnabled(ctx) {
  const scope = ctx.isGroup ? ctx.store.group(ctx.chat) : ctx.store.user(ctx.chat);
  return scope.autoreact ?? ctx.config.autoreactDefault;
}

function shouldAutoreply(ctx, mode) {
  if (mode === 'off' || !ctx.text) return false;
  if (mode === 'all') return true;
  if (mode === 'dm') return !ctx.isGroup;
  if (mode === 'mention') return ctx.isGroup ? ctx.mentionsBot() : true; // in a DM, "mention" behaves like "dm"
  return false;
}

/**
 * Handle a message that matched no command: maybe auto-react, maybe ask the AI
 * for an unprompted reply. Each chat can turn either on/off with .autoreply / .autoreact.
 * `cooldownMs(chat)` returning >0 means skip the AI call this time (flood guard).
 */
export async function handleAutomation(ctx, { checkCooldown }) {
  if (autoreactEnabled(ctx)) {
    const hit = REACT_RULES.find(([re]) => re.test(ctx.text));
    if (hit) await ctx.react(hit[1]).catch(() => {});
  }

  const mode = autoreplyMode(ctx);
  if (!shouldAutoreply(ctx, mode)) return;
  const ai = getAi(ctx.config);
  if (!ai.enabled) return; // silent — an unprompted feature shouldn't nag about missing config
  if (checkCooldown(ctx.chat) > 0) return;

  try {
    await ctx.typing('composing');
    const reply = await ai.chat(ctx.chat, ctx.text);
    await ctx.reply(reply);
  } catch {
    // Unprompted replies fail silently — the user didn't ask for this one, no need to
    // surface an error for every rate-limit blip. Explicit `.ai` still reports errors.
  } finally {
    await ctx.typing('paused').catch(() => {});
  }
}
