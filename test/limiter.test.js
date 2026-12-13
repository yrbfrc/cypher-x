import { describe, expect, it } from 'vitest';
import { Cooldowns, RateLimiter } from '../src/core/limiter.js';

describe('Cooldowns', () => {
  it('blocks until the cooldown has passed', () => {
    let t = 1000;
    const c = new Cooldowns(() => t);
    expect(c.check('a', 3000)).toBe(0);
    t += 1000;
    expect(c.check('a', 3000)).toBe(2000);
    expect(c.check('b', 3000)).toBe(0);
    t += 2000;
    expect(c.check('a', 3000)).toBe(0);
  });
});

describe('RateLimiter', () => {
  it('allows `limit` hits per window then recovers', () => {
    let t = 0;
    const r = new RateLimiter({ limit: 2, windowMs: 1000 }, () => t);
    expect(r.hit('u')).toBe(true);
    expect(r.hit('u')).toBe(true);
    expect(r.hit('u')).toBe(false);
    expect(r.hit('other')).toBe(true);
    t = 1001;
    expect(r.hit('u')).toBe(true);
  });
});
