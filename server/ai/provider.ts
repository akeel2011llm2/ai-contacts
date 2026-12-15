import { getSetting, setSetting, deleteSetting } from '../db/db.js';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiProvider {
  id: 'magnitude' | 'ollama' | 'cloudflare' | 'gemini' | 'openai';
  label: string;
  chatModel: string;
  embedModel: string;
  available(): Promise<boolean>;
  /** Models this harness can run for chat (best-effort list). */
  listChatModels(): Promise<string[]>;
  /** Models this harness can use for embeddings (best-effort list). */
  listEmbedModels(): Promise<string[]>;
  embed(texts: string[], model?: string): Promise<number[][]>;
  chat(messages: ChatMessage[], model?: string): Promise<string>;
}

import { ollamaProvider } from './providers/ollama.js';
import { cloudflareProvider } from './providers/cloudflare.js';
import { geminiProvider } from './providers/gemini.js';
import { openaiProvider } from './providers/openai.js';
import { magnitudeProvider } from './providers/magnitude.js';

const ALL: AiProvider[] = [magnitudeProvider, ollamaProvider, cloudflareProvider, geminiProvider, openaiProvider];

// ── In-app selection (persisted in the `settings` table) ──────────────────
// The UI (Ask AI tab → AI settings) can pick provider + models without
// editing .env. .env values stay the defaults; in-app selection wins.

/** Explicit in-app selection, or null if the user hasn't chosen one yet. */
export function selectedProviderId(): string | null {
  return getSetting('ai_provider') ?? null;
}

export function effectiveChatModel(p: AiProvider): string {
  return getSetting(`ai_chat_model:${p.id}`) || p.chatModel;
}

export function effectiveEmbedModel(p: AiProvider): string {
  return getSetting(`ai_embed_model:${p.id}`) || p.embedModel;
}

export function applySelection(provider: string, chatModel: string | null, embedModel: string | null): void {
  setSetting('ai_provider', provider);
  if (chatModel) setSetting(`ai_chat_model:${provider}`, chatModel);
  else deleteSetting(`ai_chat_model:${provider}`);
  if (embedModel) setSetting(`ai_embed_model:${provider}`, embedModel);
  else deleteSetting(`ai_embed_model:${provider}`);
  invalidateProviderCache();
}

let cached: AiProvider | null = null;
export function invalidateProviderCache(): void {
  cached = null;
}

/**
 * Pick the active provider.
 * In-app selection (Ask AI tab) → AI_PROVIDER env → auto (first available of
 * magnitude → ollama → cloudflare → gemini → openai).
 * A forced provider is used as-is (even if currently down).
 */
export async function getProvider(): Promise<AiProvider> {
  const forced = selectedProviderId() ?? process.env.AI_PROVIDER ?? 'auto';
  if (forced !== 'auto') {
    const p = ALL.find((x) => x.id === forced);
    if (!p) throw new Error(`Unknown AI provider "${forced}" (use magnitude, ollama, cloudflare, gemini, openai, auto)`);
    return p;
  }
  if (cached) return cached;
  for (const p of ALL) {
    try {
      if (await p.available()) {
        cached = p;
        return p;
      }
    } catch {
      /* try next */
    }
  }
  throw new Error(
    'No AI provider available. Start Magnitude and Ollama, or set CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN / GEMINI_API_KEY / OPENAI_API_KEY in .env',
  );
}

export function allProviders(): AiProvider[] {
  return ALL;
}
