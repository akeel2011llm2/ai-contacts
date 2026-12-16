import { db, nowIso } from './db.js';

export interface PersonField {
  value: string;
  type?: string;
}

export interface StoredContact {
  g_id: string;
  name: string | null;
  phones: PersonField[];
  emails: PersonField[];
  orgs: { name: string; title?: string }[];
  photo_url: string | null;
  birthday: string | null;
  biography: string | null;
  raw_updated_at: string | null;
  synced_at: string;
}

interface ContactRow {
  g_id: string;
  name: string | null;
  phones: string | null;
  emails: string | null;
  orgs: string | null;
  photo_url: string | null;
  birthday: string | null;
  biography: string | null;
  raw_updated_at: string | null;
  synced_at: string;
}

function parseRow(row: ContactRow): StoredContact {
  return {
    g_id: row.g_id,
    name: row.name,
    phones: JSON.parse(row.phones ?? '[]'),
    emails: JSON.parse(row.emails ?? '[]'),
    orgs: JSON.parse(row.orgs ?? '[]'),
    photo_url: row.photo_url,
    birthday: row.birthday,
    biography: row.biography,
    raw_updated_at: row.raw_updated_at,
    synced_at: row.synced_at,
  };
}

export interface UpsertInput {
  g_id: string;
  name: string | null;
  phones: PersonField[];
  emails: PersonField[];
  orgs: { name: string; title?: string }[];
  photo_url: string | null;
  birthday: string | null;
  biography: string | null;
  raw_updated_at: string | null;
}

export function upsertContact(c: UpsertInput): void {
  db.prepare(`
    INSERT INTO contacts (g_id, name, phones, emails, orgs, photo_url, birthday, biography, raw_updated_at, synced_at)
    VALUES (@g_id, @name, @phones, @emails, @orgs, @photo_url, @birthday, @biography, @raw_updated_at, @synced_at)
    ON CONFLICT(g_id) DO UPDATE SET
      name = excluded.name,
      phones = excluded.phones,
      emails = excluded.emails,
      orgs = excluded.orgs,
      photo_url = excluded.photo_url,
      birthday = excluded.birthday,
      biography = excluded.biography,
      raw_updated_at = excluded.raw_updated_at,
      synced_at = excluded.synced_at
  `).run({
    g_id: c.g_id,
    name: c.name,
    phones: JSON.stringify(c.phones),
    emails: JSON.stringify(c.emails),
    orgs: JSON.stringify(c.orgs),
    photo_url: c.photo_url,
    birthday: c.birthday,
    biography: c.biography,
    raw_updated_at: c.raw_updated_at,
    synced_at: nowIso(),
  });
}

export function countContacts(): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM contacts').get() as { n: number };
  return row.n;
}

export interface ListOptions {
  q?: string;
  limit?: number;
  offset?: number;
}

export function listContacts(opts: ListOptions = {}): { contacts: StoredContact[]; total: number } {
  const limit = opts.limit ?? 100;
  const offset = opts.offset ?? 0;
  const q = opts.q?.trim();

  let where = '';
  const params: Record<string, unknown> = {};
  if (q) {
    const like = `%${q.replace(/[%_]/g, (m) => `\\${m}`)}%`;
    where = `
      WHERE contacts.name LIKE @like COLLATE NOCASE
         OR contacts.phones LIKE @like
         OR contacts.emails LIKE @like
         OR EXISTS (SELECT 1 FROM notes WHERE notes.g_id = contacts.g_id AND notes.body LIKE @like)`;
    params.like = like;
  }

  const totalRow = db.prepare(`SELECT COUNT(*) AS n FROM contacts ${where}`).get(params) as { n: number };
  const rows = db.prepare(`
    SELECT contacts.*
    FROM contacts
    ${where}
    ORDER BY (contacts.name IS NULL OR contacts.name = ''), COALESCE(contacts.name, '') COLLATE NOCASE
    LIMIT @limit OFFSET @offset
  `).all({ ...params, limit, offset }) as ContactRow[];

  return { contacts: rows.map(parseRow), total: totalRow.n };
}

export function getContact(gId: string): StoredContact | null {
  const row = db.prepare('SELECT * FROM contacts WHERE g_id = ?').get(gId) as ContactRow | undefined;
  return row ? parseRow(row) : null;
}

/**
 * Delete contacts permanently. Notes are removed by the ON DELETE CASCADE
 * foreign key; embedding rows have no FK so they are cleared explicitly.
 */
export function deleteContacts(ids: string[]): number {
  if (ids.length === 0) return 0;
  const unique = [...new Set(ids)];
  const placeholders = unique.map(() => '?').join(',');
  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM embeddings WHERE entity = 'contact' AND entity_id IN (${placeholders})`).run(...unique);
    const info = db.prepare(`DELETE FROM contacts WHERE g_id IN (${placeholders})`).run(...unique);
    return info.changes;
  });
  return tx();
}

export function deleteContact(gId: string): boolean {
  return deleteContacts([gId]) > 0;
}

/** Delete contacts that vanished from Google (e.g. user deleted them on the phone). */
export function pruneMissing(keepIds: Set<string>): number {
  const deleteMany = db.prepare('DELETE FROM contacts WHERE g_id NOT IN (SELECT value FROM json_each(?) )');
  const all = JSON.stringify(Array.from(keepIds));
  const info = deleteMany.run(all);
  return info.changes;
}
