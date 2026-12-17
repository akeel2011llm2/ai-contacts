import { getSetting, setSetting, deleteSetting } from '../db/db.js';
import type { CallerIdCreds, CallerIdProviderId, ExternalProviderId } from './types.js';

export const PROVIDER_IDS: CallerIdProviderId[] = ['local', 'benojir', 'truecallerjs'];

export function isProviderId(value: unknown): value is CallerIdProviderId {
  return typeof value === 'string' && (PROVIDER_IDS as string[]).includes(value);
}

export function isExternalProvider(value: unknown): value is ExternalProviderId {
  return value === 'benojir' || value === 'truecallerjs';
}

const SELECTED_KEY = 'callerid_provider';
const CREDS_KEY = 'callerid_creds';

function readJson<T>(key: string, fallback: T): T {
  const raw = getSetting(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function pendingKey(provider: ExternalProviderId): string {
  return `callerid_pending_${provider}`;
}

export function getSelectedProvider(): CallerIdProviderId {
  const saved = getSetting(SELECTED_KEY);
  if (isProviderId(saved)) return saved;
  const fromEnv = (process.env.CALLERID_PROVIDER || '').trim().toLowerCase();
  if (isProviderId(fromEnv)) return fromEnv;
  return 'local';
}

export function setSelectedProvider(provider: CallerIdProviderId): void {
  setSetting(SELECTED_KEY, provider);
}

function envInstallationId(provider: ExternalProviderId): string {
  const specific =
    provider === 'benojir'
      ? process.env.CALLERID_BENOJIR_INSTALLATION_ID
      : process.env.CALLERID_TRUECALLERJS_INSTALLATION_ID;
  return (specific || process.env.TRUECALLER_INSTALLATION_ID || '').trim();
}

/** Stored per-user credentials, or an installation ID supplied via env as fallback. */
export function getCreds(provider: ExternalProviderId): CallerIdCreds | null {
  const all = readJson<Partial<Record<ExternalProviderId, CallerIdCreds>>>(CREDS_KEY, {});
  const stored = all[provider];
  if (stored?.installationId) {
    return {
      installationId: stored.installationId,
      phoneNumber: stored.phoneNumber ?? null,
      countryCode: (stored.countryCode || 'IN').toUpperCase(),
    };
  }
  const fromEnv = envInstallationId(provider);
  if (fromEnv) {
    return {
      installationId: fromEnv,
      phoneNumber: null,
      countryCode: (process.env.TRUECALLER_COUNTRY_CODE || process.env.CALLERID_COUNTRY_CODE || 'IN').toUpperCase(),
    };
  }
  return null;
}

export function saveCreds(provider: ExternalProviderId, creds: CallerIdCreds): void {
  const all = readJson<Partial<Record<ExternalProviderId, CallerIdCreds>>>(CREDS_KEY, {});
  all[provider] = creds;
  setSetting(CREDS_KEY, JSON.stringify(all));
}

export function clearCreds(provider: ExternalProviderId): void {
  const all = readJson<Partial<Record<ExternalProviderId, CallerIdCreds>>>(CREDS_KEY, {});
  if (provider in all) {
    delete all[provider];
    setSetting(CREDS_KEY, JSON.stringify(all));
  }
  clearPending(provider);
}

export function savePending(provider: ExternalProviderId, pending: unknown): void {
  setSetting(pendingKey(provider), JSON.stringify(pending));
}

export function getPending<T extends { expiresAt: number }>(provider: ExternalProviderId): T | null {
  const pending = readJson<T | null>(pendingKey(provider), null);
  if (!pending) return null;
  if (!pending.expiresAt || pending.expiresAt < Date.now()) {
    deleteSetting(pendingKey(provider));
    return null;
  }
  return pending;
}

export function clearPending(provider: ExternalProviderId): void {
  deleteSetting(pendingKey(provider));
}
