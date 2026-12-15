import { getSetting } from '../db/db.js';
import { allProviders, getProvider, effectiveChatModel, effectiveEmbedModel, applySelection } from './provider.js';
import { embeddingCountForModel } from './embed.js';
import { countContacts } from '../db/contacts.js';

export interface ProviderInfo {
  id: string;
  label: string;
  available: boolean;
  chatModel: string;
  embedModel: string;
  chatModels: string[];
  embedModels: string[];
}

export interface AiStatusPayload {
  selectedProvider: string;
  active: { id: string; label: string; chatModel: string; embedModel: string } | null;
  error: string | null;
  embedded: number;
  totalContacts: number;
  providers: ProviderInfo[];
}

/** Status of every provider + the current in-app selection (for the settings UI). */
export async function aiStatus(): Promise<AiStatusPayload> {
  let active: AiStatusPayload['active'] = null;
  let error: string | null = null;
  try {
    const p = await getProvider();
    active = { id: p.id, label: p.label, chatModel: effectiveChatModel(p), embedModel: effectiveEmbedModel(p) };
  } catch (e) {
    error = (e as Error).message;
  }

  const providers = await Promise.all(
    allProviders().map(async (p) => {
      let available = false;
      try {
        available = await p.available();
      } catch {
        available = false;
      }
      let chatModels: string[];
      try {
        chatModels = await p.listChatModels();
      } catch {
        chatModels = [p.chatModel];
      }
      let embedModels: string[];
      try {
        embedModels = await p.listEmbedModels();
      } catch {
        embedModels = [p.embedModel];
      }
      return {
        id: p.id,
        label: p.label,
        available,
        chatModel: effectiveChatModel(p),
        embedModel: effectiveEmbedModel(p),
        chatModels,
        embedModels,
      };
    }),
  );

  return {
    // What the UI dropdown should show: explicit in-app choice, else env default.
    selectedProvider: getSetting('ai_provider') ?? process.env.AI_PROVIDER ?? 'auto',
    active,
    error,
    // Counted for the active provider's embed model, so switching embed
    // models shows the (expected) need to re-embed.
    embedded: active ? embeddingCountForModel(active.embedModel) : 0,
    totalContacts: countContacts(),
    providers,
  };
}

/** Persist the in-app provider/model selection; .env stays the fallback default. */
export async function applySettings(input: { provider?: string; chatModel?: string; embedModel?: string }): Promise<AiStatusPayload> {
  const provider = (input.provider ?? 'auto').trim();
  if (provider !== 'auto' && !allProviders().some((p) => p.id === provider)) {
    throw new Error(`Unknown provider "${provider}". Use "auto", magnitude, ollama, cloudflare, gemini, or openai.`);
  }
  const clean = (v: string | undefined) => (v && v.trim() ? v.trim().slice(0, 120) : null);
  applySelection(provider, clean(input.chatModel), clean(input.embedModel));
  return aiStatus();
}
