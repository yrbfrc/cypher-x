import { WA_INVITE_RE } from '../lib/text.js';
import { numberOf } from '../lib/jid.js';

const ANY_LINK_RE = /\b(?:https?:\/\/|www\.)\S+/i;

/**
 * Anti-link. `store.group(jid).antilink` is false | 'invite' | 'all'.
 * Returns true when the message was removed.
 */
export async function antilink(ctx) {
  if (!ctx.isGroup || ctx.fromMe) return false;
  const mode = ctx.store.group(ctx.chat).antilink;
  if (!mode) return false;
  const re = mode === 'all' ? ANY_LINK_RE : WA_INVITE_RE;
  if (!re.test(ctx.text)) return false;
  if (ctx.isOwner || (await ctx.isAdmin())) return false;
  if (!(await ctx.isBotAdmin())) return false;

  await ctx.send({ delete: ctx.key });
  await ctx.send({ text: `🚫 @${numberOf(ctx.sender)} links are not allowed in this group.`, mentions: [ctx.sender] });
  return true;
}
