import { currentUserEmail, db, nowIso } from '../db/db.js';
import { listContacts, type StoredContact } from '../db/contacts.js';
import { getProvider, effectiveEmbedModel } from './provider.js';

/** One searchable text blob per contact: identity + data + all notes. */
export function contactText(c: StoredContact, noteBodies: string[]): string {
  const parts: string[] = [];
  if (c.name) parts.push(`Name: ${c.name}`);
  const phones = (c.phones ?? []).map((p: { value: string; type?: string }) => p.value);
  if (phones.length) parts.push(`Phone: ${phones.join(', ')}`);
  const emails = (c.emails ?? []).map((e: { value: string; type?: string }) => e.value);
  if (emails.length) parts.push(`Email: ${emails.join(', ')}`);
  const orgs = (c.orgs ?? []).map((o: { name: string; title?: string }) =>
    o.title ? `${o.name} (${o.title})` : o.name,
  );
  if (orgs.length) parts.push(`Work: ${orgs.join(', ')}`);
  if (c.birthday) parts.push(`Birthday: ${c.birthday}`);
  if (c.biography) parts.push(`Google notes: ${c.biography}`);
  for (const n of noteBodies) parts.push(`Note: ${n}`);
  // Cloudflare Workers AI (and some other providers) reject empty embedding
  // inputs; contacts with no fields at all still need a non-empty placeholder.
  return parts.join('\n').trim() || '(contact with no details)';
}

// BLOBs in/out as Float32 bytes (better-sqlite3 hands us Buffers).
function toBuf(v: number[]): Buffer {
  return Buffer.from(new Float32Array(v).buffer);
}
function fromBuf(b: Buffer): Float32Array {
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 4));
}

export function upsertEmbedding(entity: string, entityId: string, model: string, vector: number[]): void {
  db.prepare(
    `INSERT INTO embeddings (entity, entity_id, model, vector, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(entity, entity_id) DO UPDATE SET model = excluded.model, vector = excluded.vector, created_at = excluded.created_at`,
  ).run(entity, entityId, model, toBuf(vector), nowIso());
}

export function deleteEmbedding(entity: string, entityId: string): void {
  db.prepare('DELETE FROM embeddings WHERE entity = ? AND entity_id = ?').run(entity, entityId);
}

export function embeddingCount(): number {
  const row = db.prepare("SELECT COUNT(*) AS n FROM embeddings WHERE entity = 'contact'").get() as { n: number };
  return row.n;
}

/** Count embeddings produced by a specific model (vectors are keyed by model). */
export function embeddingCountForModel(model: string): number {
  if (!model) return 0;
  const row = db.prepare("SELECT COUNT(*) AS n FROM embeddings WHERE entity = 'contact' AND model = ?").get(model) as { n: number };
  return row.n;
}

/** Re-embed a single contact (after note changes). Fire-and-forget safe. */
export function reembedContactBackground(gId: string): void {
  (async () => {
    const { contacts } = listContacts({ limit: 100000, offset: 0 });
    const c = contacts.find((x) => x.g_id === gId);
    if (!c) return;
    const notes = (db.prepare('SELECT body FROM notes WHERE g_id = ?').all(gId) as { body: string }[]).map((n) => n.body);
    const provider = await getProvider();
    const model = effectiveEmbedModel(provider);
    const [v] = await provider.embed([contactText(c, notes)], model);
    upsertEmbedding('contact', gId, model, v);
    invalidateVectorCache();
  })().catch(() => {
    /* best-effort: no provider or offline — search falls back to keyword */
  });
}

/** Embed every contact in batches; replaces vectors from any other model. */
export async function embedAllContacts(): Promise<{ embedded: number; model: string; tookMs: number }> {
  const t0 = Date.now();
  const provider = await getProvider();
  const model = effectiveEmbedModel(provider);
  const { contacts } = listContacts({ limit: 100000, offset: 0 });
  const notes = db.prepare('SELECT g_id, body FROM notes').all() as { g_id: string; body: string }[];
  const notesBy = new Map<string, string[]>();
  for (const n of notes) {
    const arr = notesBy.get(n.g_id) ?? [];
    arr.push(n.body);
    notesBy.set(n.g_id, arr);
  }

  const BATCH = 64;
  let embedded = 0;
  for (let i = 0; i < contacts.length; i += BATCH) {
    const slice = contacts.slice(i, i + BATCH);
    const vectors = await provider.embed(
      slice.map((c) => contactText(c, notesBy.get(c.g_id) ?? [])),
      model,
    );
    const tx = db.transaction(() => {
      for (let k = 0; k < slice.length; k++) {
        upsertEmbedding('contact', slice[k].g_id, model, vectors[k]);
        embedded++;
      }
    });
    tx();
  }
  db.prepare("DELETE FROM embeddings WHERE entity = 'contact' AND model != ?").run(model);
  invalidateVectorCache();
  return { embedded, model, tookMs: Date.now() - t0 };
}

// ── In-memory vector cache for fast cosine search ──────────────────────────
// Keyed per user + model so one user's vectors never leak into another's search.
interface VectorCacheEntry {
  model: string;
  ids: string[];
  vectors: Float32Array[];
}
const cache = new Map<string, VectorCacheEntry>();

function cacheKey(model: string): string {
  return `${currentUserEmail() ?? ''}::${model}`;
}

export function invalidateVectorCache(): void {
  cache.clear();
}

export function getVectorCache(model: string): { ids: string[]; vectors: Float32Array[] } | null {
  const key = cacheKey(model);
  const hit = cache.get(key);
  if (hit && hit.model === model) return hit;
  const rows = db
    .prepare("SELECT entity_id, vector FROM embeddings WHERE entity = 'contact' AND model = ?")
    .all(model) as { entity_id: string; vector: Buffer }[];
  if (!rows.length) return null;
  const entry: VectorCacheEntry = {
    model,
    ids: rows.map((r) => r.entity_id),
    vectors: rows.map((r) => fromBuf(r.vector)),
  };
  cache.set(key, entry);
  return entry;
}
