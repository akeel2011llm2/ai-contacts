export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiProvider {
  id: 'ollama' | 'gemini' | 'openai';
  label: string;
  chatModel: string;
  embedModel: string;
  available(): Promise<boolean>;
  embed(texts: string[]): Promise<number[][]>;
  chat(messages: ChatMessage[]): Promise<string>;
}

import { ollamaProvider } from './providers/ollama.js';
import { geminiProvider } from './providers/gemini.js';
import { openaiProvider } from './providers/openai.js';

const ALL: AiProvider[] = [ollamaProvider, geminiProvider, openaiProvider];

let cached: AiProvider | null = null;

/**
 * Pick the active provider.
 * AI_PROVIDER=auto (default) → first available of ollama → gemini → openai.
 * AI_PROVIDER=ollama|gemini|openai → force that one (even if currently down).
 */
export async function getProvider(): Promise<AiProvider> {
  const forced = process.env.AI_PROVIDER || 'auto';
  if (forced !== 'auto') {
    const p = ALL.find((x) => x.id === forced);
    if (!p) throw new Error(`Unknown AI_PROVIDER "${forced}" (use ollama, gemini, openai, auto)`);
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
    'No AI provider available. Start Ollama, or set GEMINI_API_KEY / OPENAI_API_KEY in .env',
  );
}

export function allProviders(): AiProvider[] {
  return ALL;
}
