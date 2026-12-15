import type { AiProvider, ChatMessage } from '../provider.js';
import { ensureOllamaModel } from './ollama.js';

/**
 * Magnitude (local) — chat via Magnitude's OpenAI-compatible API
 * (default http://127.0.0.1:10100/inference/v1, no key on loopback),
 * embeddings via Ollama (Magnitude has no /embeddings endpoint).
 * Reuses the Ollama embedding model name so existing stored vectors
 * (keyed by model name) stay compatible.
 */
const MAGNITUDE_BASE = (process.env.MAGNITUDE_BASE_URL || 'http://127.0.0.1:10100/inference/v1').replace(/\/$/, '');
const MAGNITUDE_KEY = process.env.MAGNITUDE_API_KEY || 'magnitude'; // any value; loopback needs no auth
const CHAT_MODEL =
  process.env.MAGNITUDE_CHAT_MODEL || 'local:qwen3.8-27b-0814-q4_k_m:b83c7870c674';

const OLLAMA_BASE = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
// bge-m3: multilingual (incl. Arabic), top MTEB scores, small/fast —
// better recall than nomic-embed-text v1 for mixed-language contact data.
const EMBED_MODEL = process.env.AI_EMBED_MODEL || 'bge-m3';

export const magnitudeProvider: AiProvider = {
  id: 'magnitude',
  label: 'Magnitude (local)',
  chatModel: CHAT_MODEL,
  embedModel: EMBED_MODEL,

  async available() {
    try {
      const m = await fetch(MAGNITUDE_BASE + '/models', { signal: AbortSignal.timeout(3000) });
      if (!m.ok) return false;
      const o = await fetch(OLLAMA_BASE + '/api/tags', { signal: AbortSignal.timeout(3000) });
      return o.ok;
    } catch {
      return false;
    }
  },

  async listChatModels() {
    try {
      const res = await fetch(MAGNITUDE_BASE + '/models', { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return [CHAT_MODEL];
      const data = (await res.json()) as { data?: { id?: string }[] } | { id?: string }[];
      const items = Array.isArray(data) ? data : data.data ?? [];
      const ids = items.map((m) => m.id ?? '').filter(Boolean);
      return ids.length ? ids.slice(0, 50) : [CHAT_MODEL];
    } catch {
      return [CHAT_MODEL];
    }
  },

  async listEmbedModels() {
    // Embeddings come from Ollama — list its models.
    try {
      const res = await fetch(OLLAMA_BASE + '/api/tags', { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return [EMBED_MODEL];
      const data = (await res.json()) as { models?: { name?: string }[] };
      const names = (data.models ?? []).map((m) => m.name ?? '').filter(Boolean);
      return names.length ? names.slice(0, 50) : [EMBED_MODEL];
    } catch {
      return [EMBED_MODEL];
    }
  },

  async embed(texts: string[], model: string = EMBED_MODEL) {
    // Ollama /api/embed (same API as the ollama provider); auto-pulls if missing.
    await ensureOllamaModel(OLLAMA_BASE, model);
    const res = await fetch(OLLAMA_BASE + '/api/embed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: texts }),
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) throw new Error(`Ollama embed ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { embeddings?: number[][]; embedding?: number[] };
    if (data.embeddings) return data.embeddings;
    if (data.embedding) return [data.embedding];
    throw new Error('Ollama returned no embeddings (model ' + model + ' pulled?)');
  },

  async chat(messages: ChatMessage[], model: string = CHAT_MODEL) {
    const res = await fetch(MAGNITUDE_BASE + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${MAGNITUDE_KEY}` },
      body: JSON.stringify({ model, messages }),
      signal: AbortSignal.timeout(300000),
    });
    if (!res.ok) throw new Error(`Magnitude chat ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const out = data.choices?.[0]?.message?.content;
    if (!out) throw new Error('Magnitude returned no answer');
    return out;
  },
};
