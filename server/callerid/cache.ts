import type { CallerIdentity, ExternalProviderId } from './types.js';

interface Entry {
  identity: CallerIdentity;
  expiresAt: number;
}

const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 500;
const cache = new Map<string, Entry>();

export function cacheKey(email: string, provider: ExternalProviderId, e164: string): string {
  return `${email.toLowerCase()}|${provider}|${e164}`;
}

export function getCached(key: string): CallerIdentity | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }
  // Refresh recency.
  cache.delete(key);
  cache.set(key, hit);
  return hit.identity;
}

export function setCached(key: string, identity: CallerIdentity): void {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { identity, expiresAt: Date.now() + TTL_MS });
}

export function clearCacheFor(email: string, provider?: ExternalProviderId): void {
  const prefix = `${email.toLowerCase()}|`;
  for (const key of [...cache.keys()]) {
    if (!key.startsWith(prefix)) continue;
    if (provider && !key.startsWith(`${prefix}${provider}|`)) continue;
    cache.delete(key);
  }
}
