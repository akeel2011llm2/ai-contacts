import type { AiProvider, ChatMessage } from '../provider.js';

const KEY = process.env.GEMINI_API_KEY || '';
const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || 'gemini-2.0-flash';
const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-001';
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export const geminiProvider: AiProvider = {
  id: 'gemini',
  label: 'Google Gemini (cloud)',
  chatModel: CHAT_MODEL,
  embedModel: EMBED_MODEL,

  async available() {
    return Boolean(KEY);
  },

  async embed(texts: string[]) {
    const res = await fetch(`${BASE}/${EMBED_MODEL}:batchEmbedContents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({
        requests: texts.map((text) => ({ model: `models/${EMBED_MODEL}`, content: { parts: [{ text }] } })),
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`Gemini embed ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { embeddings?: number[][] };
    if (!data.embeddings) throw new Error('Gemini returned no embeddings');
    return data.embeddings;
  },

  async chat(messages: ChatMessage[]) {
    const system = messages.find((m) => m.role === 'system');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const res = await fetch(`${BASE}/${CHAT_MODEL}:generateContent`, {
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
