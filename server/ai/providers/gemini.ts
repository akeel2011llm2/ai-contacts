import type { AiProvider, ChatMessage } from '../provider.js';

const KEY = process.env.GEMINI_API_KEY || '';
const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || 'gemini-2.0-flash';
const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-001';
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// Fallback list used when the model listing endpoint is unreachable.
const KNOWN_CHAT_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
];

export const geminiProvider: AiProvider = {
  id: 'gemini',
  label: 'Google Gemini (cloud)',
  chatModel: CHAT_MODEL,
  embedModel: EMBED_MODEL,

  async available() {
    return Boolean(KEY);
  },

  async listChatModels() {
    if (!KEY) return [CHAT_MODEL, ...KNOWN_CHAT_MODELS.filter((m) => m !== CHAT_MODEL)];
    try {
      const res = await fetch(BASE + '?pageSize=200', {
        headers: { 'x-goog-api-key': KEY },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return [CHAT_MODEL];
      const data = (await res.json()) as { models?: { name?: string }[] };
      const names = (data.models ?? [])
        .map((m) => (m.name ?? '').replace(/^models\//, ''))
        .filter((n) => n.startsWith('gemini-') && !n.includes('embedding'));
      const withDefault = [CHAT_MODEL, ...names.filter((n) => n !== CHAT_MODEL)];
      return withDefault.slice(0, 50);
    } catch {
      return [CHAT_MODEL];
    }
  },

  async listEmbedModels() {
    return [EMBED_MODEL];
  },

  async embed(texts: string[], model: string = EMBED_MODEL) {
    const res = await fetch(`${BASE}/${model}:batchEmbedContents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({
        requests: texts.map((text) => ({ model: `models/${model}`, content: { parts: [{ text }] } })),
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`Gemini embed ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { embeddings?: number[][] };
    if (!data.embeddings) throw new Error('Gemini returned no embeddings');
    return data.embeddings;
  },

  async chat(messages: ChatMessage[], model: string = CHAT_MODEL) {
    const system = messages.find((m) => m.role === 'system');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const res = await fetch(`${BASE}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system.content }] } } : {}),
        contents,
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`Gemini chat ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
    if (!out) throw new Error('Gemini returned no answer');
    return out;
  },
};
