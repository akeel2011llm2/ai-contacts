import type { CallerIdentity, ExternalProviderId } from './types.js';

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as UnknownRecord) : null;
}

function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const s = value.trim();
    return s ? s : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value === null || value === undefined) return [];
  return [value];
}

function labelList(value: unknown): string[] {
  const out: string[] = [];
  for (const item of asList(value)) {
    const record = asRecord(item);
    const label = asString(item) ?? (record ? asString(record.name) ?? asString(record.label) ?? asString(record.title) : null);
    if (label) out.push(label);
  }
  return out;
}

function unique(values: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const s = (value ?? '').trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

/**
 * Turn a Truecaller search payload (the shared `search5-noneu` response shape
 * used by both Benojir/Caller-ID and truecallerjs) into the app's identity shape.
 */
export function normalizeIdentity(raw: unknown, provider: ExternalProviderId): CallerIdentity {
  const root = asRecord(raw) ?? {};
  const entries = asList(root.data)
    .map(asRecord)
    .filter((entry): entry is UnknownRecord => Boolean(entry));
  const first = entries[0] ?? {};

  const primaryName = asString(first.name);
  const altName = asString(first.altName);

  const allNames: (string | null | undefined)[] = [];
  for (const entry of entries) {
    allNames.push(asString(entry.name), asString(entry.altName));
    allNames.push(...labelList(entry.otherNames), ...labelList(entry.aliases), ...labelList(entry.knownNames), ...labelList(entry.names));
  }
  const names = unique(allNames);
  const primary = primaryName ?? names[0] ?? null;
  const otherNames = names.filter((n) => !primary || n.toLowerCase() !== primary.toLowerCase());

  const phones: CallerIdentity['phones'] = [];
  const seenPhones = new Set<string>();
  for (const entry of entries) {
    for (const item of asList(entry.phones)) {
      const record = asRecord(item);
      const value = asString(item) ?? (record ? asString(record.e164Format) ?? asString(record.number) ?? asString(record.value) ?? asString(record.phone) : null);
      if (!value || seenPhones.has(value)) continue;
      seenPhones.add(value);
      phones.push({
        value,
        type: record ? asString(record.type) ?? asString(record.label) : null,
      });
    }
  }

  const addresses: CallerIdentity['addresses'] = [];
  const seenAddresses = new Set<string>();
  for (const entry of entries) {
    for (const item of asList(entry.addresses)) {
      const record = asRecord(item);
      if (!record) {
        const text = asString(item);
        if (text && !seenAddresses.has(text)) {
          seenAddresses.add(text);
          addresses.push({ city: text, countryCode: null, timeZone: null, type: null });
        }
        continue;
      }
      const address = {
        city: asString(record.city) ?? asString(record.address) ?? asString(record.street),
        countryCode: asString(record.countryCode),
        timeZone: asString(record.timeZone),
        type: asString(record.type),
      };
      const key = JSON.stringify(address);
      if (seenAddresses.has(key)) continue;
      seenAddresses.add(key);
      addresses.push(address);
    }
  }

  const emails: CallerIdentity['emails'] = [];
  const seenEmails = new Set<string>();
  for (const entry of entries) {
    for (const item of asList(entry.internetAddresses)) {
      const record = asRecord(item);
      const value = asString(item) ?? (record ? asString(record.id) ?? asString(record.value) ?? asString(record.email) : null);
      if (!value || seenEmails.has(value)) continue;
      seenEmails.add(value);
      emails.push({
        value,
        service: record ? asString(record.service) : null,
        caption: record ? asString(record.caption) : null,
        type: record ? asString(record.type) : null,
      });
    }
    for (const item of asList(entry.emails)) {
      const record = asRecord(item);
      const value = asString(item) ?? (record ? asString(record.value) ?? asString(record.id) : null);
      if (!value || seenEmails.has(value)) continue;
      seenEmails.add(value);
      emails.push({
        value,
        service: record ? asString(record.service) : null,
        caption: record ? asString(record.caption) : null,
        type: record ? asString(record.type) : null,
      });
    }
  }

  const spamRecord = asRecord(first.spamInfo);
  let spam: CallerIdentity['spam'] = null;
  if (spamRecord) {
    const score = asNumber(spamRecord.spamScore ?? spamRecord.score);
    const type = asString(spamRecord.spamType) ?? asString(spamRecord.type);
    const flagged = spamRecord.spam === true || spamRecord.isSpam === true;
    spam = {
      isSpam: flagged || Boolean(type) || (score !== null && score > 0),
      score,
      type,
    };
  } else if (first.spam === true) {
    spam = { isSpam: true, score: asNumber(first.spamScore), type: asString(first.spamType) };
  }

  const photoUrl = asString(first.image) ?? asString(first.photoUrl) ?? asString(first.photo);

  return {
    provider,
    name: primary,
    altName,
    names,
    otherNames,
    phones,
    addresses,
    emails,
    photoUrl,
    spam,
    tags: unique(entries.flatMap((entry) => labelList(entry.tags))),
    badges: unique(entries.flatMap((entry) => labelList(entry.badges))),
    score: asNumber(first.score),
  };
}

/** True when a Truecaller search payload actually contains a result entry. */
export function hasResultData(raw: unknown): boolean {
  const root = asRecord(raw);
  if (!root) return false;
  return asList(root.data).some((entry) => Boolean(asRecord(entry)));
}
