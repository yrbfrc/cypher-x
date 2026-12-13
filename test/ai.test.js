import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiService } from '../src/lib/ai.js';
import { UserError } from '../src/core/errors.js';

const image = { mime: 'image/png', buffer: Buffer.from('fake-png') };

describe('AiService — openai provider', () => {
  const cfg = () => ({
    provider: 'openai',
    openai: { apiKey: 'k', baseUrl: 'https://api.example.com/v1', model: 'test-model' },
    gemini: {},
    anthropic: {},
  });

  afterEach(() => vi.restoreAllMocks());

  it('reports not-enabled when the model is missing, without calling fetch', async () => {
    const ai = new AiService({ ...cfg(), openai: { apiKey: 'k', baseUrl: 'x', model: null } });
    expect(ai.enabled).toBe(false);
    const spy = vi.spyOn(globalThis, 'fetch');
    await expect(ai.once('hi')).rejects.toThrow(UserError);
    await expect(ai.once('hi')).rejects.toThrow(/OPENAI_MODEL/);
    expect(spy).not.toHaveBeenCalled();
  });

  it('calls the configured base URL with the OpenAI chat-completions shape', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify({ choices: [{ message: { content: ' hello! ' } }] }), { status: 200 }),
      );
    const ai = new AiService(cfg());
    expect(ai.enabled).toBe(true);
    const answer = await ai.once('say hi');
    expect(answer).toBe('hello!');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example.com/v1/chat/completions');
    expect(init.headers.authorization).toBe('Bearer k');
    const body = JSON.parse(init.body);
    expect(body.model).toBe('test-model');
    expect(body.messages[0]).toEqual({ role: 'system', content: expect.stringContaining('Cypher X') });
    expect(body.messages[1]).toEqual({ role: 'user', content: 'say hi' });
  });

  it('sends image content as an image_url data URI', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: 'a cat' } }] }), { status: 200 }),
    );
    const ai = new AiService(cfg());
    await ai.once('what is this', image);
    const body = JSON.parse(vi.mocked(fetch).mock.calls[0][1].body);
    expect(body.messages[1].content).toEqual([
      { type: 'text', text: 'what is this' },
      { type: 'image_url', image_url: { url: `data:image/png;base64,${image.buffer.toString('base64')}` } },
    ]);
  });

  it('omits the Authorization header when no API key is set (e.g. local Ollama)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: 'hi' } }] }), { status: 200 }),
    );
    const ai = new AiService({
      ...cfg(),
      openai: { apiKey: null, baseUrl: 'http://localhost:11434/v1', model: 'llama3' },
    });
    await ai.once('hi');
    expect(vi.mocked(fetch).mock.calls[0][1].headers.authorization).toBeUndefined();
  });

  it('turns HTTP errors into friendly UserErrors by status', async () => {
    const ai = new AiService(cfg());
    for (const status of [429, 401, 500]) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('nope', { status }));
      await expect(ai.once('hi')).rejects.toThrow(UserError);
    }
  });

  it('maintains per-chat history across chat() calls and lets aiclear reset it', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }),
      );
    const ai = new AiService(cfg());
    await ai.chat('chat1', 'first message');
    await ai.chat('chat1', 'second message');
    const secondBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    // system + first user + first assistant + second user
    expect(secondBody.messages).toHaveLength(4);
    expect(secondBody.messages[1].content).toBe('first message');

    ai.clear('chat1');
    await ai.chat('chat1', 'third message');
    const thirdBody = JSON.parse(fetchMock.mock.calls[2][1].body);
    expect(thirdBody.messages).toHaveLength(2); // history was cleared
  });
});

describe('AiService — anthropic provider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('requires both the key and the model to be enabled', () => {
    const base = { provider: 'anthropic', anthropic: {}, gemini: {}, openai: {} };
    expect(new AiService({ ...base, anthropic: { apiKey: null, model: 'claude-sonnet-5-5' } }).enabled).toBe(false);
    expect(new AiService({ ...base, anthropic: { apiKey: 'k', model: null } }).enabled).toBe(false);
    expect(new AiService({ ...base, anthropic: { apiKey: 'k', model: 'claude-sonnet-5-5' } }).enabled).toBe(true);
  });

  it('posts to the Messages API with x-api-key and anthropic-version headers', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify({ content: [{ type: 'text', text: 'hi there' }] }), { status: 200 }),
      );
    const ai = new AiService({
      provider: 'anthropic',
      anthropic: { apiKey: 'sk-ant', model: 'claude-sonnet-5-5' },
      gemini: {},
      openai: {},
    });
    const answer = await ai.once('hello');
    expect(answer).toBe('hi there');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers['x-api-key']).toBe('sk-ant');
    expect(init.headers['anthropic-version']).toBeTruthy();
    const body = JSON.parse(init.body);
    expect(body.model).toBe('claude-sonnet-5-5');
    expect(body.system).toContain('Cypher X');
    expect(body.messages[0]).toEqual({ role: 'user', content: [{ type: 'text', text: 'hello' }] });
  });

  it('puts the image before the text as a base64 content block', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { status: 200 }),
    );
    const ai = new AiService({ provider: 'anthropic', anthropic: { apiKey: 'k', model: 'm' }, gemini: {}, openai: {} });
    await ai.once('describe', image);
    const body = JSON.parse(vi.mocked(fetch).mock.calls[0][1].body);
    expect(body.messages[0].content).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: image.buffer.toString('base64') } },
      { type: 'text', text: 'describe' },
    ]);
  });
});

describe('AiService — gemini provider', () => {
  it('is enabled only once an API key is set', () => {
    const base = { provider: 'gemini', openai: {}, anthropic: {} };
    expect(new AiService({ ...base, gemini: { apiKey: null, model: 'gemini-flash-latest' } }).enabled).toBe(false);
    expect(new AiService({ ...base, gemini: { apiKey: 'k', model: 'gemini-flash-latest' } }).enabled).toBe(true);
  });
});
