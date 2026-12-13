import { z } from 'zod';

const bool = (def) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : /^(1|true|yes|on)$/i.test(v.trim())));

const list = (sep) =>
  z
    .string()
    .optional()
    .transform((v) =>
      (v ?? '')
        .split(sep)
        .map((s) => s.trim())
        .filter(Boolean),
    );

const digits = z
  .string()
  .optional()
  .transform((v) => (v ?? '').replace(/\D/g, ''));

const schema = z.object({
  BOT_NAME: z.string().default('Cypher X'),
  PREFIXES: z
    .string()
    .default('. ! /')
    .transform((v) => v.split(/[\s,]+/).filter(Boolean)),
  OWNER_NUMBERS: list(/[,;]+/).transform((a) => a.map((n) => n.replace(/\D/g, '')).filter(Boolean)),
  PAIRING_NUMBER: digits,
  MODE: z.enum(['public', 'private']).default('public'),

  // AI is provider-agnostic: pick one backend, configure only that section.
  AI_PROVIDER: z.enum(['gemini', 'openai', 'anthropic']).default('gemini'),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-flash-latest'),

  // "openai" also covers Groq, OpenRouter, local Ollama (its /v1 endpoint) and any
  // API you build yourself, as long as it speaks the OpenAI chat-completions shape.
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().default('https://api.openai.com/v1'),
  OPENAI_MODEL: z.string().optional(),

  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().optional(),

  // Unprompted AI replies to messages with no command prefix.
  AUTOREPLY_DEFAULT: z.enum(['off', 'dm', 'mention', 'all']).default('off'),
  AUTOREACT_DEFAULT: bool(false),

  AUTO_READ: bool(false),
  AUTO_PRESENCE: bool(true),
  ANTI_CALL: bool(false),
  HUMAN_DELAY: bool(true),

  DASHBOARD: bool(true),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  DASHBOARD_TOKEN: z.string().optional(),

  TIMEZONE: z.string().default('Africa/Nairobi'),
  STICKER_PACK: z.string().default('Cypher X'),
  STICKER_AUTHOR: z.string().default('yrbfrc'),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SESSION_DIR: z.string().default('./session'),
  DATA_DIR: z.string().default('./data'),
});

/**
 * Parse and validate environment variables into a typed config object.
 * Throws a readable error when something is invalid.
 */
export function loadConfig(env = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration:\n${lines.join('\n')}`);
  }
  const v = parsed.data;
  return {
    name: v.BOT_NAME,
    prefixes: v.PREFIXES.length ? v.PREFIXES : ['.'],
    owners: v.OWNER_NUMBERS,
    pairingNumber: v.PAIRING_NUMBER || null,
    mode: v.MODE,
    ai: {
      provider: v.AI_PROVIDER,
      gemini: { apiKey: v.GEMINI_API_KEY || null, model: v.GEMINI_MODEL },
      openai: {
        apiKey: v.OPENAI_API_KEY || null,
        baseUrl: v.OPENAI_BASE_URL.replace(/\/+$/, ''),
        model: v.OPENAI_MODEL || null,
      },
      anthropic: { apiKey: v.ANTHROPIC_API_KEY || null, model: v.ANTHROPIC_MODEL || null },
    },
    autoreplyDefault: v.AUTOREPLY_DEFAULT,
    autoreactDefault: v.AUTOREACT_DEFAULT,
    autoRead: v.AUTO_READ,
    autoPresence: v.AUTO_PRESENCE,
    antiCall: v.ANTI_CALL,
    humanDelay: v.HUMAN_DELAY,
    dashboard: { enabled: v.DASHBOARD, port: v.PORT, token: v.DASHBOARD_TOKEN || null },
    timezone: v.TIMEZONE,
    sticker: { pack: v.STICKER_PACK, author: v.STICKER_AUTHOR },
    logLevel: v.LOG_LEVEL,
    sessionDir: v.SESSION_DIR,
    dataDir: v.DATA_DIR,
  };
}
