import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { Bot } from './core/bot.js';
import { createDashboard } from './core/dashboard.js';
import { loadCommands } from './core/registry.js';
import { Store } from './core/store.js';
import { createLogger } from './logger.js';
import { VERSION } from './lib/meta.js';

try {
  process.loadEnvFile(); // optional .env
} catch {
  /* no .env file — environment variables only */
}

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const log = createLogger(config.logLevel);
const here = path.dirname(fileURLToPath(import.meta.url));

log.info(`🚀 Starting ${config.name} v${VERSION}`);
if (!config.owners.length) log.warn('OWNER_NUMBERS is empty — owner-only commands will be unavailable.');

const store = new Store(config.dataDir);
const registry = await loadCommands(path.join(here, 'commands'));
log.info(`Loaded ${registry.size} commands`);

const bot = new Bot({ config, store, registry, log });
const dashboard = config.dashboard.enabled ? createDashboard({ config, bot, registry, store, log }) : null;
await dashboard?.listen().catch((err) => log.error({ err }, 'dashboard failed to start (continuing without it)'));

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  log.info(`${signal} received — shutting down`);
  await bot.stop();
  await dashboard?.close();
  store.flush();
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => log.error({ err }, 'unhandled promise rejection'));
process.on('uncaughtException', (err) => {
  log.fatal({ err }, 'uncaught exception');
  store.flush();
  process.exit(1);
});

await bot.start();
