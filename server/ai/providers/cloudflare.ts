import type { AiProvider, ChatMessage } from '../provider.js';

/**
 * Cloudflare Workers AI (cloud, OpenAI-compatible endpoint).
 * Free plan: 10,000 Neurons/day, resets daily.
 * API base: https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1
 * Auth: Bearer API token with Workers AI access.
 */
const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const API_TOKEN = process.env.CLOUDFLARE_API_TOKEN || '';
const BASE = (
  process.env.CLOUDFLARE_BASE_URL ||
  `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/ai/v1`
).replace(/\/$/, '');

// NOTE: @cf/qwen/qwen3-30b-a3b-fp8 was deprecated by Cloudflare on 2026-11-20
// (HTTP 410 Gone). qwen3.8-27b is available but very slow on Workers AI
// (15-60s per call), so the fast Llama model is the default for snappy chat.
const CHAT_MODEL = process.env.CLOUDFLARE_CHAT_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const EMBED_MODEL = process.env.CLOUDFLARE_EMBED_MODEL || '@cf/baai/bge-m3';
const TIMEOUT_MS = Number(process.env.CLOUDFLARE_TIMEOUT_MS) || 45000;

// Selectable chat models. Used as the model picker list (and fallbacks if the
// account-specific list is unreachable).
const KNOWN_CHAT_MODELS = [
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast', // fast chat (default)
  '@cf/openai/gpt-oss-20b', // reasoning
  '@cf/qwen/qwen3.8-27b', // slow on Workers AI — avoid for chat
];
const KNOWN_EMBED_MODELS = [
  '@cf/baai/bge-m3', // Arabic + English embeddings
  '@cf/baai/bge-small-en-v1.5', // lightweight English embeddings
  '@cf/qwen/qwen3-embedding-0.6b', // small multilingual embeddings
];

function dedupeDefault(defaultModel: string, known: string[]): string[] {
  return [defaultModel, ...known.filter((m) => m !== defaultModel)];
}

export const cloudflareProvider: AiProvider = {
  id: 'cloudflare',
  label: 'Cloudflare Workers AI (cloud)',
  chatModel: CHAT_MODEL,
  embedModel: EMBED_MODEL,

  async available() {
    return Boolean(ACCOUNT_ID && API_TOKEN);
  },

  async listChatModels() {
    return dedupeDefault(CHAT_MODEL, KNOWN_CHAT_MODELS);
  },

  async listEmbedModels() {
    return dedupeDefault(EMBED_MODEL, KNOWN_EMBED_MODELS);
  },

  async embed(texts: string[], model: string = EMBED_MODEL) {
    const res = await fetch(BASE + '/embeddings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_TOKEN}` },
      body: JSON.stringify({ model, input: texts }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Cloudflare embed ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as {
      data?: { embedding?: number[] }[];
      // Native Workers AI shape (defensive, in case the compat layer changes).
      result?: { data?: number[][] };
    };
    const vectors = data.data?.map((d) => d.embedding ?? []);
    if (vectors?.length) return vectors;
    if (data.result?.data?.length) return data.result.data;
    throw new Error('Cloudflare returned no embeddings (model ' + model + '?)');
  },

  async chat(messages: ChatMessage[], model: string = CHAT_MODEL) {
    const res = await fetch(BASE + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_TOKEN}` },
      body: JSON.stringify({ model, messages }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Cloudflare chat ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as {
      choices?: { message?: { content?: string | null; reasoning_content?: string } }[];
    };
    const msg = data.choices?.[0]?.message;
    // Qwen3 can emit thinking in reasoning_content; fall back to it if content is empty.
    const out = msg?.content || msg?.reasoning_content;
    if (!out) throw new Error('Cloudflare returned no answer (model ' + model + '?)');
    return out;
  },
};
