import type { AiProvider, ChatMessage } from '../provider.js';

const BASE = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
const CHAT_MODEL = process.env.AI_CHAT_MODEL || 'llama3.2';
// bge-m3: multilingual (incl. Arabic), top MTEB scores, small/fast —
// better recall than nomic-embed-text v1 for mixed-language contact data.
const EMBED_MODEL = process.env.AI_EMBED_MODEL || 'bge-m3';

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

/** Pull a model from the Ollama registry if it isn't installed yet. */
export async function ensureOllamaModel(base: string, model: string): Promise<void> {
  let installed = true;
  try {
    const tags = await j<{ models?: { name?: string }[] }>(base + '/api/tags', undefined, 5000);
    // Ollama reports tags like "bge-m3:latest" — match base name or exact tag.
    installed = (tags.models ?? []).some((m) => {
      const name = m.name ?? '';
      return name === model || name.startsWith(`${model}:`);
    });
  } catch {
    return; // can't check — try embedding anyway
  }
  if (installed) return;
  try {
    const pull = await fetch(base + '/api/pull', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model }),
      signal: AbortSignal.timeout(900000),
    });
    if (!pull.ok) throw new Error(`pull ${pull.status}: ${(await pull.text()).slice(0, 200)}`);
    await pull.text(); // consume the progress stream until the pull completes
  } catch (e) {
    throw new Error(
      `Embedding model "${model}" is not installed on Ollama and the automatic pull failed (${(e as Error).message}). Run: ollama pull ${model}`,
    );
  }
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

  async listChatModels() {
    const data = await j<{ models?: { name?: string }[] }>(BASE + '/api/tags', undefined, 5000);
    const names = (data.models ?? []).map((m) => m.name ?? '').filter(Boolean);
    return names.length ? names.slice(0, 50) : [CHAT_MODEL];
  },

  async listEmbedModels() {
    const data = await j<{ models?: { name?: string }[] }>(BASE + '/api/tags', undefined, 5000);
    const names = (data.models ?? []).map((m) => m.name ?? '').filter(Boolean);
    return names.length ? names.slice(0, 50) : [EMBED_MODEL];
  },

  async embed(texts: string[], model: string = EMBED_MODEL) {
    await ensureOllamaModel(BASE, model);
    const data = await j<{ embeddings?: number[][]; embedding?: number[] }>(
      BASE + '/api/embed',
      { method: 'POST', body: JSON.stringify({ model, input: texts }), timeoutMs: 120000 } as RequestInit,
    );
    if (data.embeddings) return data.embeddings;
    if (data.embedding) return [data.embedding];
    throw new Error('Ollama returned no embeddings (model ' + model + ' pulled?)');
  },

  async chat(messages: ChatMessage[], model: string = CHAT_MODEL) {
    const data = await j<{ message?: { content?: string } }>(
      BASE + '/api/chat',
      {
        method: 'POST',
        body: JSON.stringify({ model, messages, stream: false }),
        timeoutMs: 180000,
      } as RequestInit,
    );
    const out = data.message?.content;
    if (!out) throw new Error('Ollama returned no answer (model ' + model + ' pulled?)');
    return out;
  },
};
