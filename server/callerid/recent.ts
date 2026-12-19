import { randomUUID } from 'node:crypto';
import { getSetting, setSetting } from '../db/db.js';
import { lookupByNumber } from '../db/lookup.js';
import type { CallerIdProviderId, ExternalLookup } from './types.js';

/** How many search entries are kept per user. */
export const RECENT_LIMIT = 15;
const RECENT_KEY = 'callerid_recent';
/** How many explored/dialed numbers are kept per user. */
export const VIEWED_LIMIT = 15;
const VIEWED_KEY = 'callerid_viewed';
/** Typing a number fires several lookups; collapse prefixes within this window. */
const PREFIX_MERGE_WINDOW_MS = 60 * 1000;
/** Keep an external result that landed moments before the local one. */
const SAME_SEARCH_WINDOW_MS = 2500;

const PROVIDER_LABELS: Record<CallerIdProviderId, string> = {
  local: 'My contacts',
  benojir: 'Truecaller Lite',
  truecallerjs: 'TruecallerJS',
};

export interface RecentSearch {
  id: string;
  number: string;
  provider: CallerIdProviderId;
  providerLabel: string;
  at: string;
  localMatchCount: number;
  localName: string | null;
  externalStatus: ExternalLookup['status'] | null;
  externalName: string | null;
  externalSpam: boolean | null;
  externalError: string | null;
}

export type ViewedSource = 'explored' | 'dialed';

/** A number the user opened (contact details) or tapped to dial. */
export interface ViewedNumber {
  id: string;
  number: string;
  name: string | null;
  contactId: string | null;
  source: ViewedSource;
  at: string;
}

function digitsOf(value: string): string {
  return value.replace(/\D+/g, '');
}

function emptyEntry(number: string, provider: CallerIdProviderId, at: string): RecentSearch {
  return {
    id: randomUUID(),
    number,
    provider,
    providerLabel: PROVIDER_LABELS[provider],
    at,
    localMatchCount: 0,
    localName: null,
    externalStatus: null,
    externalName: null,
    externalSpam: null,
    externalError: null,
  };
}

/** Last 15 searches for the current user, newest first. */
export function getRecentSearches(): RecentSearch[] {
  const raw = getSetting(RECENT_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is RecentSearch =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof (entry as RecentSearch).number === 'string' &&
          typeof (entry as RecentSearch).at === 'string',
      )
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

export function clearRecentSearches(): void {
  setSetting(RECENT_KEY, '[]');
}

/** Last 15 explored/dialed numbers for the current user, newest first. */
export function getViewedNumbers(): ViewedNumber[] {
  const raw = getSetting(VIEWED_KEY);
  if (raw === null) {
    // First run after this feature shipped: seed Viewed from earlier search
    // history so numbers the user already looked at are not missing.
    const seeded: ViewedNumber[] = getRecentSearches().map((entry) => ({
      id: entry.id,
      number: entry.number,
      name: entry.localName ?? entry.externalName ?? null,
      contactId: null,
      source: 'explored',
      at: entry.at,
    }));
    setSetting(VIEWED_KEY, JSON.stringify(seeded));
    return seeded;
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is ViewedNumber =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof (entry as ViewedNumber).number === 'string' &&
          typeof (entry as ViewedNumber).at === 'string',
      )
      .slice(0, VIEWED_LIMIT);
  } catch {
    return [];
  }
}

export function clearViewedNumbers(): void {
  setSetting(VIEWED_KEY, '[]');
}

/**
 * Record a number the user explored or dialed. Same-number entries move to the
 * top; the most recent action (explored/dialed) is shown.
 */
export function recordViewedNumber(input: {
  number: string;
  name?: string | null;
  contactId?: string | null;
  source?: ViewedSource;
}): ViewedNumber[] {
  const cleanNumber = input.number.trim();
  const digits = digitsOf(cleanNumber);
  if (digits.length < 3) return getViewedNumbers();

  const list = getViewedNumbers();
  const at = new Date().toISOString();
  const source: ViewedSource = input.source === 'dialed' ? 'dialed' : 'explored';
  const index = list.findIndex((e) => digitsOf(e.number) === digits);
  const prev = index !== -1 ? list[index] : null;
  if (prev) list.splice(index, 1);

  const name =
    (input.name?.trim() || prev?.name || lookupByNumber(cleanNumber).matches.find((m) => m.name)?.name) ??
    null;

  const entry: ViewedNumber = {
    id: prev?.id ?? randomUUID(),
    number:
      prev && prev.number.length > cleanNumber.length ? prev.number : cleanNumber,
    name,
    contactId: input.contactId?.trim() || prev?.contactId || null,
    source,
    at,
  };

  list.unshift(entry);
  if (list.length > VIEWED_LIMIT) list.length = VIEWED_LIMIT;
  setSetting(VIEWED_KEY, JSON.stringify(list));
  return list;
}

function mutateRecent(
  number: string,
  provider: CallerIdProviderId,
  build: (prev: RecentSearch | null, exact: boolean) => Partial<RecentSearch>,
): void {
  const cleanNumber = number.trim();
  const digits = digitsOf(cleanNumber);
  if (digits.length < 5) return;

  const list = getRecentSearches();
  const now = Date.now();
  const at = new Date(now).toISOString();

  // 1. Same number (exact digits): update that entry in place and move it to the top.
  let index = list.findIndex((e) => digitsOf(e.number) === digits);
  const exact = index !== -1;

  // 2. Otherwise collapse a partial number typed a moment ago (prefix either way).
  if (!exact) {
    index = list.findIndex((e) => {
      const prevDigits = digitsOf(e.number);
      const prevAt = Date.parse(e.at);
      if (prevDigits.length < 5 || !Number.isFinite(prevAt)) return false;
      const age = now - prevAt;
      if (age < 0 || age > PREFIX_MERGE_WINDOW_MS) return false;
      return digits.startsWith(prevDigits) || prevDigits.startsWith(digits);
    });
  }

  const prev = index !== -1 ? list[index] : null;
  if (prev) list.splice(index, 1);

  const base: RecentSearch =
    prev && exact
      ? {
          ...prev,
          number: cleanNumber.length >= prev.number.length ? cleanNumber : prev.number,
        }
      : emptyEntry(cleanNumber, provider, at);

  const next: RecentSearch = {
    ...base,
    provider,
    providerLabel: PROVIDER_LABELS[provider],
    at,
    ...build(prev, exact),
  };
  if (prev && exact) next.id = prev.id;

  list.unshift(next);
  if (list.length > RECENT_LIMIT) list.length = RECENT_LIMIT;
  setSetting(RECENT_KEY, JSON.stringify(list));
}

/** Record a reverse lookup against the user's saved contacts. */
export function recordLocalSearch(number: string, matches: { name: string | null }[]): void {
  const localName = matches.find((m) => m.name)?.name ?? null;
  const localMatchCount = matches.length;
  mutateRecent(number, 'local', (prev, exact) => {
    const prevAt = prev ? Date.parse(prev.at) : NaN;
    // External and local lookups for the same search can resolve in either order.
    const keepExternal =
      exact &&
      prev !== null &&
      prev.externalStatus !== null &&
      Number.isFinite(prevAt) &&
      Date.now() - prevAt <= SAME_SEARCH_WINDOW_MS;
    if (keepExternal && prev) {
      return {
        localMatchCount,
        localName,
        provider: prev.provider,
        providerLabel: PROVIDER_LABELS[prev.provider],
      };
    }
    return {
      localMatchCount,
      localName,
      externalStatus: null,
      externalName: null,
      externalSpam: null,
      externalError: null,
    };
  });
}

/** Record the result of a Truecaller (external) lookup. */
export function recordExternalSearch(number: string, external: ExternalLookup): void {
  const identity = external.identity;
  const externalName = identity
    ? identity.name || identity.altName || identity.names[0] || null
    : null;
  const patch = {
    externalStatus: external.status,
    externalName,
    externalSpam: identity?.spam?.isSpam ?? null,
    externalError: external.error ?? null,
  };
  mutateRecent(number, external.provider, () => patch);
}
