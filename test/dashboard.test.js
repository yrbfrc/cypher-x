import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildStatus, createDashboard } from '../src/core/dashboard.js';
import { Registry } from '../src/core/registry.js';
import { Store } from '../src/core/store.js';

const open = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((d) => d.close()));
});

async function start(env = {}) {
  const config = loadConfig({ PORT: '0', ...env });
  const registry = new Registry();
  registry.add({ name: 'ping', category: 'general', description: 'd', run() {} });
  const store = new Store(null);
  store.countCommand('ping');
  const bot = {
    status: 'open',
    startedAt: Date.now() - 5000,
    connectedAt: Date.now() - 1000,
    reconnects: 1,
    user: { id: '254712345678:1@s.whatsapp.net' },
  };
  const log = { info() {} };
  const dash = createDashboard({ config, bot, registry, store, log });
  open.push(dash);
  const port = await dash.listen();
  return { base: `http://127.0.0.1:${port}`, config, bot, registry, store };
}

describe('dashboard', () => {
  it('serves health, status and static files', async () => {
    const { base } = await start();
    expect(await (await fetch(`${base}/healthz`)).text()).toBe('ok');

    const status = await (await fetch(`${base}/api/status`)).json();
    expect(status).toMatchObject({ name: 'Cypher X', status: 'open', commands: 1, reconnects: 1 });
    expect(status.account).toBe('254••••678'); // never leak the full number
    expect(status.top).toEqual([{ name: 'ping', count: 1 }]);

    const page = await fetch(`${base}/`);
    expect(page.headers.get('content-type')).toMatch(/text\/html/);
    expect(page.headers.get('content-security-policy')).toMatch(/default-src 'none'/);
    expect((await fetch(`${base}/app.js`)).status).toBe(200);
  });

  it('404s unknown paths (no path traversal) and rejects non-GET', async () => {
    const { base } = await start();
    expect((await fetch(`${base}/..%2fpackage.json`)).status).toBe(404);
    expect((await fetch(`${base}/.env`)).status).toBe(404);
    expect((await fetch(`${base}/api/status`, { method: 'POST' })).status).toBe(405);
  });

  it('protects the API with a token when configured', async () => {
    const { base } = await start({ DASHBOARD_TOKEN: 's3cret' });
    expect((await fetch(`${base}/api/status`)).status).toBe(401);
    expect((await fetch(`${base}/api/status`, { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
    expect((await fetch(`${base}/api/status`, { headers: { Authorization: 'Bearer s3cret' } })).status).toBe(200);
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
  });

  it('buildStatus counts categories', async () => {
    const t = await start();
    expect(buildStatus(t).categories).toEqual({ general: 1 });
  });
});
