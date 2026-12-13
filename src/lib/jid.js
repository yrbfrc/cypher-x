/** "254712345678:12@s.whatsapp.net" -> "254712345678" */
export function numberOf(jid = '') {
  return String(jid).split('@')[0].split(':')[0];
}

export function toJid(number) {
  return `${String(number).replace(/\D/g, '')}@s.whatsapp.net`;
}

export function isGroupJid(jid = '') {
  return String(jid).endsWith('@g.us');
}

export function isPhoneNumberJid(jid = '') {
  return String(jid).endsWith('@s.whatsapp.net');
}

/**
 * WhatsApp is mid-migration to "LID" addressing: for the same real contact,
 * one message can arrive tagged with the phone-number JID (...@s.whatsapp.net)
 * and the next with the LID form (...@lid) instead — Baileys exposes both as
 * `remoteJid`/`participant` (primary) and `remoteJidAlt`/`participantAlt` (the
 * other form, when known). A LID is an opaque internal id, not the phone
 * number, and which form is primary can vary message to message, especially
 * right after linking. Anything keyed by chat/sender id (settings, history,
 * cooldowns, bans) needs ONE stable key per real contact, so always prefer
 * the phone-number form between the two when one is available.
 */
export function stableJid(primary, alt) {
  if (isPhoneNumberJid(primary)) return primary;
  if (isPhoneNumberJid(alt)) return alt;
  return primary ?? alt;
}

/** True when two JIDs/LIDs refer to the same account (ignores device suffix). */
export function sameUser(a, b) {
  const x = numberOf(a);
  return x !== '' && x === numberOf(b);
}

export function mask(number = '') {
  const n = String(number);
  return n.length <= 6 ? n : `${n.slice(0, 3)}••••${n.slice(-3)}`;
}
