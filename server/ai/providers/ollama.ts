import type { AiProvider, ChatMessage } from '../provider.js';

const BASE = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
const CHAT_MODEL = process.env.AI_CHAT_MODEL || 'llama3.2';
const EMBED_MODEL = process.env.AI_EMBED_MODEL || 'nomic-embed-text';

async function j<T>(url: string, init?: RequestInit & { timeoutMs?: number }, defaultTimeout = 3000): Promise<T> {
  const { timeoutMs, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: { 'Content-Type': 'application/json', ...(rest.headers ?? {}) },
    signal: AbortSignal.timeout(timeoutMs ?? defaultTimeout),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

export const ollamaProvider: AiProvider = {
  id: 'ollama',
  label: 'Ollama (local)',
  chatModel: CHAT_MODEL,
  embedModel: EMBED_MODEL,

  async available() {
    await j(BASE + '/api/tags', undefined, 2000);
    return true;
  },

  async embed(texts: string[]) {
    const data = await j<{ embeddings?: number[][]; embedding?: number[] }>(
      BASE + '/api/embed',
      { method: 'POST', body: JSON.stringify({ model: EMBED_MODEL, input: texts }), timeoutMs: 120000 } as RequestInit,
    );
    if (data.embeddings) return data.embeddings;
    if (data.embedding) return [data.embedding];
    throw new Error('Ollama returned no embeddings (model ' + EMBED_MODEL + ' pulled?)');
  },

  async chat(messages: ChatMessage[]) {
    const data = await j<{ message?: { content?: string } }>(
      BASE + '/api/chat',
      {
        method: 'POST',
        body: JSON.stringify({ model: CHAT_MODEL, messages, stream: false }),
        timeoutMs: 180000,
      } as RequestInit,
    );
    const out = data.message?.content;
    if (!out) throw new Error('Ollama returned no answer (model ' + CHAT_MODEL + ' pulled?)');
    return out;
  },
};
