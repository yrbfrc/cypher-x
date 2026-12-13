import { GoogleGenAI } from '@google/genai';
import { UserError } from '../core/errors.js';

const SYSTEM = `You are Cypher X, a friendly, sharp WhatsApp assistant made by Spartan (yrbfrc).
Keep answers short and chat-friendly. Use WhatsApp formatting (*bold*, _italic_, \`code\`) sparingly.
Reply in the same language the user writes in. If you are unsure, say so instead of guessing.`;

const MAX_TURNS = 8; // user+model pairs kept per chat
const TTL_MS = 30 * 60_000;
const ANTHROPIC_VERSION = '2026-10-21';

/**
 * Turn a neutral message ({role, text, image?}) into each provider's own shape.
 * Keeping one neutral format internally means chat()/once() don't change when
 * you switch AI_PROVIDER.
 */
function toGemini(messages) {
  return messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [
      ...(m.image
        ? [{ inlineData: { mimeType: m.image.mime || 'image/jpeg', data: m.image.buffer.toString('base64') } }]
        : []),
      { text: m.text },
    ],
  }));
}

function toOpenAiContent(m) {
  if (!m.image) return m.text;
  return [
    { type: 'text', text: m.text },
    {
      type: 'image_url',
      image_url: { url: `data:${m.image.mime || 'image/jpeg'};base64,${m.image.buffer.toString('base64')}` },
    },
  ];
}

function toAnthropicContent(m) {
  const blocks = [];
  if (m.image)
    blocks.push({
      type: 'image',
      source: { type: 'base64', media_type: m.image.mime || 'image/jpeg', data: m.image.buffer.toString('base64') },
    });
  blocks.push({ type: 'text', text: m.text });
  return blocks;
}

async function callGemini({ apiKey, model }, systemPrompt, messages) {
  const client = new GoogleGenAI({ apiKey });
  const res = await client.models.generateContent({
    model,
    contents: toGemini(messages),
    config: { systemInstruction: systemPrompt, maxOutputTokens: 1024 },
  });
  return res.text?.trim();
}

async function callOpenAi({ apiKey, baseUrl, model }, systemPrompt, messages) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.map((m) => ({ role: m.role, content: toOpenAiContent(m) })),
      ],
    }),
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`openai-compatible endpoint returned HTTP ${res.status}: ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim();
}

async function callAnthropic({ apiKey, model }, systemPrompt, messages) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_VERSION },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      system: systemPrompt,
      messages: messages.map((m) => ({ role: m.role, content: toAnthropicContent(m) })),
    }),
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`Anthropic API returned HTTP ${res.status}: ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  return data.content?.find((b) => b.type === 'text')?.text?.trim();
}

const PROVIDERS = {
  gemini: {
    call: callGemini,
    isConfigured: (c) => Boolean(c.gemini.apiKey),
    missing: 'GEMINI_API_KEY',
    needsModel: () => false,
  },
  openai: {
    call: callOpenAi,
    isConfigured: (c) => Boolean(c.openai.model),
    missing: 'OPENAI_MODEL (and usually OPENAI_API_KEY / OPENAI_BASE_URL)',
    needsModel: (c) => !c.openai.model,
  },
  anthropic: {
    call: callAnthropic,
    isConfigured: (c) => Boolean(c.anthropic.apiKey && c.anthropic.model),
    missing: 'ANTHROPIC_API_KEY and ANTHROPIC_MODEL',
    needsModel: (c) => !c.anthropic.model,
  },
};

export class AiService {
  #provider;
  #cfg;
  #history = new Map();

  constructor(aiConfig) {
    this.#cfg = aiConfig;
    this.#provider = PROVIDERS[aiConfig.provider];
    this.enabled = this.#provider.isConfigured(aiConfig);
    this.providerName = aiConfig.provider;
  }

  #assertEnabled() {
    if (!this.enabled) {
      throw new UserError(
        `🤖 AI is not configured. The owner needs to set *${this.#provider.missing}* for AI_PROVIDER=${this.providerName} in .env.`,
      );
    }
  }

  async #generate(messages, systemInstruction = SYSTEM) {
    this.#assertEnabled();
    const providerCfg = this.#cfg[this.providerName];
    try {
      const text = await this.#provider.call(providerCfg, systemInstruction, messages);
      if (!text) throw new UserError('🤐 The AI had nothing to say about that. Try rephrasing.');
      return text;
    } catch (err) {
      if (err instanceof UserError) throw err;
      const status = err?.status ?? err?.code;
      if (status === 429) throw new UserError('🔥 The AI is rate-limited right now. Try again in a minute.');
      if (status === 400 || status === 401 || status === 403) {
        throw new UserError(`🔑 The AI request was rejected — check your ${this.providerName} API key and model name.`);
      }
      throw new UserError('🤖 The AI service is unavailable right now.');
    }
  }

  /** Conversational answer with short per-chat memory. */
  async chat(chatId, prompt, image) {
    const now = Date.now();
    let entry = this.#history.get(chatId);
    if (!entry || now - entry.at > TTL_MS) entry = { at: now, turns: [] };
    const messages = [...entry.turns, { role: 'user', text: prompt, image }];
    const answer = await this.#generate(messages);
    entry.turns = [...messages, { role: 'assistant', text: answer }].slice(-MAX_TURNS * 2);
    entry.at = now;
    this.#history.set(chatId, entry);
    if (this.#history.size > 500) this.#history.delete(this.#history.keys().next().value);
    return answer;
  }

  clear(chatId) {
    return this.#history.delete(chatId);
  }

  /** Stateless prompt, optionally with an image. */
  async once(prompt, image) {
    return this.#generate([{ role: 'user', text: prompt, image }]);
  }
}

const cache = new WeakMap();
/** One AiService per config object. */
export function getAi(config) {
  if (!cache.has(config)) cache.set(config, new AiService(config.ai));
  return cache.get(config);
}
