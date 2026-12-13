import { downloadMediaMessage, getContentType, normalizeMessageContent } from '@whiskeysockets/baileys';
import { UserError } from './errors.js';
import { isAdminIn } from './groups.js';
import { isGroupJid, numberOf, sameUser } from '../lib/jid.js';

const MEDIA_KINDS = {
  imageMessage: 'image',
  videoMessage: 'video',
  stickerMessage: 'sticker',
  audioMessage: 'audio',
  documentMessage: 'document',
};

/** Pull the human-readable text out of any WhatsApp message content. */
export function extractText(content) {
  if (!content) return '';
  if (typeof content.conversation === 'string') return content.conversation;
  const type = getContentType(content);
  const m = content[type] ?? {};
  return m.text ?? m.caption ?? m.selectedButtonId ?? m.singleSelectReply?.selectedRowId ?? m.selectedId ?? '';
}

export function describeMedia(content) {
  const type = getContentType(content);
  const kind = MEDIA_KINDS[type];
  return kind ? { kind, mime: content[type]?.mimetype ?? '' } : null;
}

/**
 * Build the per-message context object handed to every command.
 * Heavy lookups (group metadata, media download) are lazy.
 */
export function createContext({ sock, msg, config, store, registry, groups, bot, log }) {
  const key = msg.key;
  // Group JIDs (...@g.us) are never LID-ambiguous, so decide isGroup off the
  // raw remoteJid before any normalization. For a DM, WhatsApp can tag the
  // same real contact with either the LID form (...@lid) or the
  // phone-number form (...@s.whatsapp.net) depending on the message, and it
  // doesn't always attach both forms to the same message — so `chat` goes
  // through the store's learned LID↔phone-number mapping (not just the raw
  // pair on this one message) to collapse to one stable value. Otherwise
  // per-chat state (autoreply mode, cooldowns, AI history) silently splits
  // across two store keys the moment a message arrives with only one form.
  const isGroup = isGroupJid(key.remoteJid);
  const chat = isGroup ? key.remoteJid : store.stableJid(key.remoteJid, key.remoteJidAlt);
  const content = normalizeMessageContent(msg.message);
  const type = getContentType(content);
  const info = content?.[type]?.contextInfo ?? {};
  const quotedContent = info.quotedMessage ? normalizeMessageContent(info.quotedMessage) : null;

  // Keep both id forms here (used for isOwner/isSelf/mentionsBot, which
  // already compare against every known form of the bot's/owner's id), but
  // resolve a single, stable `sender` for anything that keys store state
  // (bans, rate limits, cooldowns) by real-contact identity.
  const senderIds = (isGroup ? [key.participant, key.participantAlt] : [key.remoteJid, key.remoteJidAlt]).filter(
    Boolean,
  );
  if (key.fromMe) senderIds.unshift(sock.user?.id, sock.user?.lid);
  const ids = senderIds.filter(Boolean);
  const sender = key.fromMe ? (ids[0] ?? chat) : isGroup ? store.stableJid(key.participant, key.participantAlt) : chat;
  const botIds = [sock.user?.id, sock.user?.lid].filter(Boolean);

  const isOwner = Boolean(key.fromMe) || ids.some((id) => config.owners.includes(numberOf(id)));
  const text = extractText(content);

  let metaPromise;
  const groupMeta = () => {
    if (!isGroup) return Promise.resolve(null);
    return (metaPromise ??= groups.get(chat));
  };

  const ctx = {
    sock,
    msg,
    key,
    chat,
    isGroup,
    sender,
    senderIds: ids,
    senderNumber: numberOf(sender),
    isOwner,
    fromMe: Boolean(key.fromMe),
    pushName: msg.pushName ?? '',
    text,
    mentioned: info.mentionedJid ?? [],
    quoted: quotedContent,
    quotedText: quotedContent ? extractText(quotedContent) : '',
    quotedSender: info.participant ?? null,
    config,
    store,
    registry,
    bot,
    log,
    // filled in by the handler once the command is parsed
    prefix: '',
    command: '',
    args: [],
    rest: '',

    groupMeta,
    async isAdmin() {
      if (!isGroup) return false;
      return isAdminIn(await groupMeta(), ids);
    },
    async isBotAdmin() {
      if (!isGroup) return false;
      return isAdminIn(await groupMeta(), botIds);
    },

    send(body, options = {}) {
      return sock.sendMessage(chat, body, options);
    },
    reply(textBody, extra = {}) {
      return sock.sendMessage(chat, { text: String(textBody), ...extra }, { quoted: msg });
    },
    react(emoji) {
      return sock.sendMessage(chat, { react: { text: emoji, key } });
    },
    typing(state = 'composing') {
      return sock.sendPresenceUpdate(state, chat).catch(() => {});
    },

    /** The user this command targets: @mention, replied-to user, or a phone number argument. */
    target() {
      if (ctx.mentioned.length) return ctx.mentioned[0];
      if (ctx.quotedSender) return ctx.quotedSender;
      const digits = ctx.rest.replace(/\D/g, '');
      return digits.length >= 8 && digits.length <= 15 ? `${digits}@s.whatsapp.net` : null;
    },

    /**
     * Download media attached to this message or to the message it replies to.
     * @param {string[]} kinds accepted kinds: image, video, sticker, audio, document
     */
    async getMedia(kinds = ['image', 'video', 'sticker']) {
      const candidates = [
        { content, source: msg },
        quotedContent && {
          content: quotedContent,
          source: {
            key: { remoteJid: chat, id: info.stanzaId, participant: info.participant },
            message: info.quotedMessage,
          },
        },
      ].filter(Boolean);
      for (const c of candidates) {
        const media = describeMedia(c.content);
        if (media && kinds.includes(media.kind)) {
          const buffer = await downloadMediaMessage(
            c.source,
            'buffer',
            {},
            { logger: log, reuploadRequest: sock.updateMediaMessage },
          );
          return { ...media, buffer };
        }
      }
      throw new UserError(`📎 Send or reply to ${kinds.join(' / ')} with this command.`);
    },

    /** Like getMedia(), but returns null instead of throwing when there's no match. */
    async tryGetMedia(kinds) {
      try {
        return await ctx.getMedia(kinds);
      } catch {
        return null;
      }
    },
  };

  ctx.isSelf = (jid) => ids.some((id) => sameUser(id, jid));
  // True when this message @mentions the bot or replies to one of the bot's own messages —
  // used to decide whether "mention" mode auto-replies should fire in a group.
  ctx.mentionsBot = () =>
    botIds.length > 0 &&
    (ctx.mentioned.some((m) => botIds.some((b) => sameUser(b, m))) ||
      botIds.some((b) => sameUser(b, ctx.quotedSender)));
  return ctx;
}
