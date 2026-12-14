import type { AiProvider, ChatMessage } from '../provider.js';

const KEY = process.env.OPENAI_API_KEY || '';
const BASE = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const CHAT_MODEL = process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini';
const EMBED_MODEL = process.env.OPENAI_EMBED_MODEL || 'text-embedding-3-small';

export const openaiProvider: AiProvider = {
  id: 'openai',
  label: 'OpenAI (cloud)',
  chatModel: CHAT_MODEL,
  embedModel: EMBED_MODEL,

  async available() {
    return Boolean(KEY);
  },

  async embed(texts: string[]) {
    const res = await fetch(BASE + '/embeddings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ model: EMBED_MODEL, input: texts }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`OpenAI embed ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { data?: { embedding: number[] }[] };
    if (!data.data) throw new Error('OpenAI returned no embeddings');
    return data.data.map((d) => d.embedding);
  },

  async chat(messages: ChatMessage[]) {
    const res = await fetch(BASE + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ model: CHAT_MODEL, messages }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`OpenAI chat ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const out = data.choices?.[0]?.message?.content;
    if (!out) throw new Error('OpenAI returned no answer');
    return out;
  },
};
