import { db } from '../db/db.js';
import { listContacts, type StoredContact } from '../db/contacts.js';
import { getProvider } from './provider.js';
import { getVectorCache } from './embed.js';

export interface SearchResult {
  g_id: string;
  name: string | null;
  phones: { value: string; type?: string }[];
  emails: { value: string; type?: string }[];
  photo_url: string | null;
  score: number;
  via: 'semantic' | 'keyword' | 'both';
}

function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

/** Hybrid search: semantic cosine ∪ keyword LIKE, union with dedupe. */
export async function hybridSearch(q: string, k = 20): Promise<SearchResult[]> {
  const provider = await getProvider();
  const semantic = new Map<string, number>();

  let vecs: { ids: string[]; vectors: Float32Array[] } | null = null;
  try {
    vecs = getVectorCache(provider.embedModel);
  } catch {
    vecs = null;
  }
  if (vecs) {
    const qv = (await provider.embed([q]))[0];
    const qf = Float32Array.from(qv);
    const scored: [string, number][] = vecs.ids.map((id, i) => [id, cosine(qf, vecs.vectors[i])]);
    scored.sort((a, b) => b[1] - a[1]);
    for (const [id, s] of scored.slice(0, k * 2)) semantic.set(id, s);
  }

  // Keyword side (existing LIKE search covers name/phones/emails/notes).
  const keyword = new Set<string>();
  if (q.trim()) {
    const rows = db
      .prepare(
        `SELECT c.g_id FROM contacts c
         WHERE c.name LIKE @like COLLATE NOCASE
            OR c.phones LIKE @like
            OR c.emails LIKE @like
            OR EXISTS (SELECT 1 FROM notes n WHERE n.g_id = c.g_id AND n.body LIKE @like)
         LIMIT ?`,
      )
      .all({ like: `%${q.trim()}%` }, k * 2) as { g_id: string }[];
    for (const r of rows) keyword.add(r.g_id);
  }

  const union = new Set([...semantic.keys(), ...keyword]);
  if (!union.size) return [];

  const byId = new Map<string, StoredContact>();
  const { contacts } = listContacts({ limit: 100000, offset: 0 });
  for (const c of contacts) byId.set(c.g_id, c);

  const results: SearchResult[] = [];
  for (const id of union) {
    const c = byId.get(id);
    if (!c) continue;
    const inSem = semantic.has(id);
    const inKw = keyword.has(id);
    // Semantic score wins ranking; keyword-only entries score 0.5 baseline.
    results.push({
      g_id: id,
      name: c.name,
      phones: c.phones,
      emails: c.emails,
      photo_url: c.photo_url,
      score: inSem ? (semantic.get(id) ?? 0) : 0.5,
      via: inSem && inKw ? 'both' : inSem ? 'semantic' : 'keyword',
    });
  }
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, k);
}

/** "Ask your contacts": retrieve top matches, let the LLM answer with citations. */
export async function askContacts(question: string): Promise<{ answer: string; contacts: SearchResult[] }> {
  const provider = await getProvider();
  const hits = await hybridSearch(question, 10);
  if (!hits.length) {
    return {
      answer: 'I could not find any matching contacts. Try a name, a phone number, or a topic from your notes.',
      contacts: [],
    };
  }

  const data = hits
    .map((h) => {
      const c = listContacts({ limit: 100000, offset: 0 }).contacts.find((x) => x.g_id === h.g_id);
      const notes = db.prepare('SELECT body FROM notes WHERE g_id = ?').all(h.g_id) as { body: string }[];
      return {
        name: c?.name ?? null,
        phones: c?.phones ?? [],
        emails: c?.emails ?? [],
        orgs: c?.orgs ?? [],
        birthday: c?.birthday ?? null,
        google_notes: c?.biography ?? null,
        my_notes: notes.map((n) => n.body),
      };
    })
    .map((h) => JSON.stringify(h));

  const answer = await provider.chat([
    {
      role: 'system',
      content:
        'You are a personal assistant with access to the user\'s contact list. ' +
        'Answer the user\'s question using ONLY the contact data provided. ' +
        'Name which contacts you are referring to. If the data does not contain the answer, say so clearly. ' +
        'Keep answers short and practical.',
    },
    {
      role: 'user',
      content: `Contact data:\n${data.join('\n')}\n\nQuestion: ${question}`,
    },
  ]);

  return { answer, contacts: hits };
}
