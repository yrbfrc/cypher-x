import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import { mask, numberOf } from '../lib/jid.js';
import { getAi } from '../lib/ai.js';
import { VERSION } from '../lib/meta.js';

const WEB = new URL('../web/', import.meta.url);
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function buildStatus({ config, bot, registry, store }) {
  const commands = store.data.stats.commands;
  const top = Object.entries(commands)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));
  return {
    name: config.name,
    version: VERSION,
    status: bot.status,
    uptime: Math.floor((Date.now() - bot.startedAt) / 1000),
    onlineFor: bot.connectedAt ? Math.floor((Date.now() - bot.connectedAt) / 1000) : 0,
    account: bot.user ? mask(numberOf(bot.user.id)) : null,
    reconnects: bot.reconnects,
    mode: store.data.settings.mode ?? config.mode,
    commands: registry.size,
    categories: Object.fromEntries([...registry.categories()].map(([k, v]) => [k, v.length])),
    messages: store.data.stats.messages,
    commandsRun: Object.values(commands).reduce((a, b) => a + b, 0),
    top,
    ai: getAi(config).enabled,
    aiProvider: config.ai.provider,
    system: {
      node: process.version,
      platform: `${os.platform()} ${os.arch()}`,
      rssMb: Math.round(process.memoryUsage().rss / 1048576),
    },
  };
}

/** Minimal dependency-free HTTP server: /healthz, /api/status and a small status page. */
export function createDashboard(deps) {
  const { config, log } = deps;
  const token = config.dashboard.token;

  const authorized = (req, url) => {
    if (!token) return true;
    const header = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '';
    return safeEqual(header, token) || safeEqual(url.searchParams.get('token') ?? '', token);
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('ok');
      return;
    }
    if (url.pathname === '/api/status') {
      if (!authorized(req, url)) {
        res.writeHead(401, { 'Content-Type': 'application/json' }).end('{"error":"unauthorized"}');
        return;
      }
      res
        .writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify(buildStatus(deps)));
      return;
    }
    const file = FILES[url.pathname];
    if (file) {
      const body = fs.readFileSync(new URL(file[0], WEB));
      res
        .writeHead(200, { 'Content-Type': file[1], 'Content-Security-Policy': CSP, 'Cache-Control': 'no-cache' })
        .end(body);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
  });

  return {
    server,
    listen() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.dashboard.port, () => {
          const { port } = server.address();
          log.info(`📊 Dashboard on http://localhost:${port}${token ? '  (token protected)' : ''}`);
          resolve(port);
        });
      });
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
