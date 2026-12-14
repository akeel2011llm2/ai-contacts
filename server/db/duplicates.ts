import { listContacts, type StoredContact } from './contacts.js';
import { normalizePhone } from './lookup.js';

export interface DuplicateMember {
  contact: StoredContact;
  phones: string[]; // matched phone values (may be empty for email-only groups)
  emails: string[]; // matched email values
}

export interface DuplicateGroup {
  key: string; // primary normalized key that links the group
  kind: 'phone' | 'email';
  members: DuplicateMember[];
}

interface MemberInfo {
  contact: StoredContact;
  phones: Set<string>;
  emails: Set<string>;
}

function phoneKey(value: string): string | null {
  const d = normalizePhone(value);
  if (d.length < 6) return null; // too short to be a meaningful match
  return 'p:' + d.slice(-6); // last 6 digits absorbs formatting / country-code differences
}

function emailKey(value: string): string | null {
  const e = value.trim().toLowerCase();
  if (!e.includes('@')) return null;
  return 'e:' + e;
}

/**
 * Group contacts that share a phone number (last 6 digits) or an email address.
 * Groups whose membership is identical are merged (same people linked by both
 * a phone and an email), with all matched values combined.
 */
export function findDuplicateGroups(): DuplicateGroup[] {
  const { contacts } = listContacts({ limit: 100000 });

  const byKey = new Map<string, Map<string, MemberInfo>>();
  const touch = (key: string, c: StoredContact, phone?: string, email?: string) => {
    let m = byKey.get(key);
    if (!m) {
      m = new Map();
      byKey.set(key, m);
    }
    let info = m.get(c.g_id);
    if (!info) {
      info = { contact: c, phones: new Set(), emails: new Set() };
      m.set(c.g_id, info);
    }
    if (phone) info.phones.add(phone);
    if (email) info.emails.add(email);
  };

  for (const c of contacts) {
    for (const p of c.phones) {
      const k = phoneKey(p.value);
      if (k) touch(k, c, p.value);
    }
    for (const e of c.emails) {
      const k = emailKey(e.value);
      if (k) touch(k, c, undefined, e.value);
    }
  }

  interface Group {
    keys: string[];
    kind: 'phone' | 'email';
    infos: Map<string, MemberInfo>;
  }
  const groups = new Map<string, Group>();

  for (const [key, members] of byKey) {
    if (members.size < 2) continue;
    const kind: 'phone' | 'email' = key.startsWith('p:') ? 'phone' : 'email';
    const dedupeKey = [...members.keys()].sort().join('|');
    let g = groups.get(dedupeKey);
    if (!g) {
      g = { keys: [], kind, infos: new Map() };
      groups.set(dedupeKey, g);
    }
    g.keys.push(key);
    for (const [gid, info] of members) {
      const existing = g.infos.get(gid);
      if (existing) {
        for (const p of info.phones) existing.phones.add(p);
        for (const e of info.emails) existing.emails.add(e);
      } else {
        g.infos.set(gid, info);
      }
    }
  }

  const out: DuplicateGroup[] = [...groups.values()].map((g) => ({
    key: g.keys[0],
    kind: g.kind,
    members: [...g.infos.values()].map((i) => ({
      contact: i.contact,
      phones: [...i.phones],
      emails: [...i.emails],
    })),
  }));

  out.sort(
    (a, b) =>
      b.members.length - a.members.length ||
      (a.members[0].contact.name ?? '~').localeCompare(b.members[0].contact.name ?? '~'),
  );
  return out;
}
