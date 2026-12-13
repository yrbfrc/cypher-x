/** Per-key fixed cooldown. `check` returns the remaining milliseconds (0 = allowed). */
export class Cooldowns {
  #until = new Map();
  #now;

  constructor(now = Date.now) {
    this.#now = now;
  }

  check(key, ms) {
    const t = this.#now();
    const until = this.#until.get(key) ?? 0;
    if (until > t) return until - t;
    this.#until.set(key, t + ms);
    if (this.#until.size > 5000) this.#sweep(t);
    return 0;
  }

  #sweep(t) {
    for (const [k, v] of this.#until) if (v <= t) this.#until.delete(k);
  }
}

/** Sliding-window limiter: at most `limit` hits per `windowMs` per key. */
export class RateLimiter {
  #hits = new Map();
  #now;

  constructor({ limit, windowMs }, now = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.#now = now;
  }

  /** Returns true when the hit is allowed (and records it). */
  hit(key) {
    const t = this.#now();
    const recent = (this.#hits.get(key) ?? []).filter((x) => t - x < this.windowMs);
    if (recent.length >= this.limit) {
      this.#hits.set(key, recent);
      return false;
    }
    recent.push(t);
    this.#hits.set(key, recent);
    return true;
  }
}
