import { listContacts, type StoredContact } from './contacts.js';

/** A local contact match — flattened so it can be rendered like a Contact. */
export interface LookupMatch extends StoredContact {
  matched_phone: string;
  match: 'exact' | 'suffix';
}

export interface LookupHit {
  contact: StoredContact;
  matched_phone: string;
  match: 'exact' | 'suffix';
}

export interface LookupResult {
  number: string;
  matches: LookupMatch[];
}

/** Keep only digits (drop +, spaces, dashes, parens). */
export function normalizePhone(raw: string): string {
  return raw.replace(/\D+/g, '');
}

/**
 * Reverse number lookup: given a (possibly partial or reformatted) number,
 * find contacts whose stored phone numbers match it.
 *
 * - exact:  stored number is the same digits
 * - suffix: stored number ends with the query digits, or the query ends with
 *           the whole stored number (so country-code differences still match)
 *
 * Requires at least 5 query digits for suffix matching to avoid noise.
 */
export function lookupByNumber(raw: string, limit = 50): LookupResult {
  const digits = normalizePhone(raw);
  if (digits.length < 3) return { number: raw, matches: [] };

  const { contacts } = listContacts({ limit: 100000 });
  const exact: LookupHit[] = [];
  const suffix: LookupHit[] = [];

  for (const contact of contacts) {
    for (const p of contact.phones) {
      const stored = normalizePhone(p.value);
      if (!stored) continue;
      if (stored === digits) {
        exact.push({ contact, matched_phone: p.value, match: 'exact' });
        break;
      }
      const suffixMatch =
        (digits.length >= 5 && stored.endsWith(digits)) ||
        (stored.length >= 5 && digits.endsWith(stored));
      if (suffixMatch) {
        suffix.push({ contact, matched_phone: p.value, match: 'suffix' });
        break;
      }
    }
  }

  const byName = (a: LookupHit, b: LookupHit) =>
    (a.contact.name ?? '~').localeCompare(b.contact.name ?? '~');

  return {
    number: raw,
    matches: [...exact, ...suffix]
      .sort(byName)
      .slice(0, limit)
      .map((hit) => ({ ...hit.contact, matched_phone: hit.matched_phone, match: hit.match })),
  };
}
