import { UserError } from '../core/errors.js';

const UA = 'CypherX/2 (+https://github.com/yrbfrc/cypher-x)';

async function request(url, { timeout = 10_000, headers = {}, ...rest } = {}) {
  let res;
  try {
    res = await fetch(url, {
      ...rest,
      headers: { 'user-agent': UA, ...headers },
      signal: AbortSignal.timeout(timeout),
    });
  } catch (err) {
    if (err.name === 'TimeoutError') throw new UserError('⏱️ The remote service took too long to answer.');
    throw new UserError('🌐 Could not reach the remote service. Try again later.');
  }
  if (!res.ok) throw new UserError(`⚠️ The remote service answered with HTTP ${res.status}.`);
  return res;
}

export async function fetchJson(url, options) {
  const res = await request(url, options);
  try {
    return await res.json();
  } catch {
    throw new UserError('⚠️ The remote service sent an unreadable response.');
  }
}

export async function fetchBuffer(url, options) {
  const res = await request(url, options);
  return Buffer.from(await res.arrayBuffer());
}
