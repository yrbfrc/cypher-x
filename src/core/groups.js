import { sameUser } from '../lib/jid.js';

/** Short-lived group metadata cache (also handed to Baileys as `cachedGroupMetadata`). */
export class GroupCache {
  #map = new Map();
  #ttl;
  #fetch;

  constructor(fetchMetadata, ttlMs = 60_000) {
    this.#fetch = fetchMetadata;
    this.#ttl = ttlMs;
  }

  async get(jid) {
    const hit = this.#map.get(jid);
    if (hit && hit.expires > Date.now()) return hit.meta;
    const meta = await this.#fetch(jid);
    this.#map.set(jid, { meta, expires: Date.now() + this.#ttl });
    return meta;
  }

  invalidate(jid) {
    this.#map.delete(jid);
  }
}

/** Find the participant entry matching any of the given ids (phone JID or LID, v6 or v7 shape). */
export function findParticipant(meta, ids) {
  const wanted = ids.filter(Boolean);
  return meta?.participants?.find((p) =>
    [p.id, p.phoneNumber, p.lid, p.jid].some((x) => x && wanted.some((w) => sameUser(x, w))),
  );
}

export function isAdminIn(meta, ids) {
  const p = findParticipant(meta, ids);
  return Boolean(p && (p.admin === 'admin' || p.admin === 'superadmin'));
}
