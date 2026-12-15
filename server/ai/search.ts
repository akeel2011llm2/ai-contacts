import { db } from '../db/db.js';
import { listContacts, type StoredContact } from '../db/contacts.js';
import { getProvider, effectiveChatModel, effectiveEmbedModel, type AiProvider } from './provider.js';
import { getVectorCache } from './embed.js';
import { normalizePhone } from '../db/lookup.js';

export interface SearchResult {
  g_id: string;
  name: string | null;
  phones: { value: string; type?: string }[];
  emails: { value: string; type?: string }[];
  photo_url: string | null;
  score: number;
  via: 'semantic' | 'keyword' | 'both' | 'structured';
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

// ── Structured filters: the vocabulary the LLM may request ───────────────
// Nothing topic-specific (countries, domains, people) is hard-coded here.
// The LLM interprets the question and maps it onto this generic vocabulary;
// the server then executes the resulting plan against the contact book.

export type FilterType =
  | 'phone_prefix'
  | 'phone_contains'
  | 'phone_end'
  | 'email_domain'
  | 'name_contains'
  | 'note_contains'
  | 'org_contains';

export interface StructuredFilter {
  type: FilterType;
  value: string;
}

const FILTER_TYPES: FilterType[] = [
  'phone_prefix',
  'phone_contains',
  'phone_end',
  'email_domain',
  'name_contains',
  'note_contains',
  'org_contains',
];

function sanitizeFilter(raw: unknown): StructuredFilter | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  const type = f.type;
  const value = typeof f.value === 'string' ? f.value.trim() : '';
  if (typeof type !== 'string' || !FILTER_TYPES.includes(type as FilterType)) return null;
  if (!value || value.length > 64) return null;
  return { type: type as FilterType, value };
}

function phoneDigits(v: string): string {
  return normalizePhone(v);
}

function matchesOne(contact: StoredContact, noteBodies: string[], f: StructuredFilter): boolean {
  switch (f.type) {
    case 'phone_prefix': {
      const d = phoneDigits(f.value);
      if (!d) return false;
      return contact.phones.some((p) => {
        const s = phoneDigits(p.value);
        if (!s) return false;
        if (s.startsWith(d)) return true;
        // International prefixes stored as digits: "00966…" (00) or "0966…"
        if (s.startsWith('00')) return s.slice(2).startsWith(d);
        if (s.startsWith('0')) return s.slice(1).startsWith(d);
        return false;
      });
    }
    case 'phone_contains': {
      const d = phoneDigits(f.value);
      if (!d) return false;
      return contact.phones.some((p) => phoneDigits(p.value).includes(d));
    }
    case 'phone_end': {
      const d = phoneDigits(f.value);
      if (!d) return false;
      return contact.phones.some((p) => phoneDigits(p.value).endsWith(d));
    }
    case 'email_domain': {
      const dom = f.value.toLowerCase().replace(/^@/, '');
      if (!dom) return false;
      return contact.emails.some((e) => {
        const host = e.value.split('@')[1]?.toLowerCase();
        return host !== undefined && host.endsWith(dom);
      });
    }
    case 'name_contains':
      return (contact.name ?? '').toLowerCase().includes(f.value.toLowerCase());
    case 'note_contains':
      return noteBodies.some((n) => n.toLowerCase().includes(f.value.toLowerCase()));
    case 'org_contains':
      return contact.orgs.some((o) =>
        `${o.name ?? ''} ${o.title ?? ''}`.toLowerCase().includes(f.value.toLowerCase()),
      );
    default:
      return false;
  }
}

function contactMatches(contact: StoredContact, noteBodies: string[], groups: Map<FilterType, StructuredFilter[]>): boolean {
  // AND across filter types, OR across values of the same type.
  for (const filters of groups.values()) {
    let ok = false;
    for (const f of filters) {
      if (matchesOne(contact, noteBodies, f)) {
        ok = true;
        break;
      }
    }
    if (!ok) return false;
  }
  return true;
}

/** Run the structured filters over the whole contact book. */
export function applyFilters(filters: StructuredFilter[], k = 100): { g_id: string; score: number }[] {
  const groups = new Map<FilterType, StructuredFilter[]>();
  for (const f of filters) {
    const arr = groups.get(f.type) ?? [];
    arr.push(f);
    groups.set(f.type, arr);
  }

  const { contacts } = listContacts({ limit: 100000, offset: 0 });
  const notes = db.prepare('SELECT g_id, body FROM notes').all() as { g_id: string; body: string }[];
  const notesBy = new Map<string, string[]>();
  for (const n of notes) {
    const arr = notesBy.get(n.g_id) ?? [];
    arr.push(n.body);
    notesBy.set(n.g_id, arr);
  }

  const out: { g_id: string; score: number }[] = [];
  for (const c of contacts) {
    if (contactMatches(c, notesBy.get(c.g_id) ?? [], groups)) out.push({ g_id: c.g_id, score: 1 });
  }
  return out.slice(0, k);
}

/** Cap on how many matched contacts we feed the LLM's answer prompt.
 *  The full matched list is still returned to the UI — this only bounds
 *  the context sent to the model (token budget, local-model latency). */
const LLM_CONTEXT_CAP = 25;

// ── Semantic/keyword retrieval ────────────────────────────────────────────
async function hybridScores(provider: AiProvider, termText: string, terms: string[], k: number) {
  const semantic = new Map<string, number>();
  const keyword = new Set<string>();
  const embedModel = effectiveEmbedModel(provider);

  let vecs: { ids: string[]; vectors: Float32Array[] } | null = null;
  try {
    vecs = getVectorCache(embedModel);
  } catch {
    vecs = null;
  }
  if (vecs && termText) {
    try {
      const qv = (await provider.embed([termText], embedModel))[0];
      const qf = Float32Array.from(qv);
      const scored: [string, number][] = vecs.ids.map((id, i) => [id, cosine(qf, vecs.vectors[i])]);
      scored.sort((a, b) => b[1] - a[1]);
      for (const [id, s] of scored.slice(0, k * 2)) semantic.set(id, s);
    } catch {
      // Embedding/API failure → still return keyword matches below instead of 502.
    }
  }

  for (const t of terms) {
    const term = t.trim();
    if (!term) continue;
    const rows = db
      .prepare(
        `SELECT c.g_id FROM contacts c
         WHERE c.name LIKE @like COLLATE NOCASE
            OR c.phones LIKE @like
            OR c.emails LIKE @like
            OR EXISTS (SELECT 1 FROM notes n WHERE n.g_id = c.g_id AND n.body LIKE @like)
         LIMIT ?`,
      )
      .all({ like: `%${term}%` }, k * 2) as { g_id: string }[];
    for (const r of rows) keyword.add(r.g_id);
  }

  return { semantic, keyword };
}

/** Hybrid search: semantic cosine ∪ keyword LIKE, union with dedupe. */
export async function hybridSearch(q: string, k = 20): Promise<SearchResult[]> {
  const provider = await getProvider();
  const { semantic, keyword } = await hybridScores(provider, q, [q], k);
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

// ── LLM query planning ────────────────────────────────────────────────────
export interface QueryPlan {
  filters: StructuredFilter[];
  searchTerms: string[];
}

const PLAN_SYSTEM = `You are a search planner for a personal contacts database.

Contact records have these fields:
- name (text)
- phones (texts such as "555123456", "+9665551234", "009665551234")
- emails (texts)
- orgs (organization name and optional title)
- birthday (date)
- notes (free-text notes about the person)

Given the user's question, work out how to retrieve the relevant contacts, then reply with ONLY a JSON object — no markdown, no commentary — in exactly this shape:

{
  "filters": [ { "type": "phone_prefix", "value": "966" } ],
  "search_terms": ["insurance"]
}

Available filter types:
- "phone_prefix": phone numbers that start with the given digit sequence, ignoring any leading "+", a leading "00", or a single leading "0". For example value "966" matches "9665551234", "+9665551234", and "009665551234".
- "phone_contains": phone numbers containing the given digit sequence anywhere.
- "phone_end": phone numbers whose final digits are the given digit sequence.
- "email_domain": email addresses whose domain ends with the given domain (no "@"). For example "gmail.com".
- "name_contains": contact name contains the given text (case-insensitive).
- "note_contains": one of the contact's notes contains the given text (case-insensitive).
- "org_contains": organization/company name contains the given text (case-insensitive).

Rules:
- "value" must always be a string.
- Derive concrete values yourself when the question refers to them indirectly — for example a country or region refers to its phone-number dialing code for "phone_prefix".
- Add a filter only when the question clearly points to a field: a person's name → "name_contains", an email domain → "email_domain", a country/region → "phone_prefix", "number ending in …" → "phone_end", a company → "org_contains".
- "search_terms": 0–5 short keywords that capture the intent for a semantic/keyword search. Use [] when structured filters fully capture the intent.
- If you cannot tell which field the question refers to, return { "filters": [], "search_terms": [ the key words of the question ] }.`;

function extractPlan(raw: string): QueryPlan | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const obj = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
    const rawFilters = Array.isArray(obj.filters) ? obj.filters : [];
    const filters = rawFilters
      .map(sanitizeFilter)
      .filter((f): f is StructuredFilter => f !== null)
      .slice(0, 8);
    const rawTerms = Array.isArray(obj.search_terms) ? obj.search_terms : [];
    const searchTerms = rawTerms
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && t.length <= 80)
      .slice(0, 5);
    return { filters, searchTerms };
  } catch {
    return null;
  }
}

/**
 * Let the LLM interpret the question and produce a structured retrieval plan.
 * No specific mapping (e.g. a country → a dialing code) lives in app code —
 * the model maps the question onto the generic filter vocabulary above.
 */
export async function planQuery(provider: AiProvider, question: string): Promise<QueryPlan | null> {
  const model = effectiveChatModel(provider);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await provider.chat(
        [
          { role: 'system', content: PLAN_SYSTEM },
          { role: 'user', content: `User question: ${question}` },
        ],
        model,
      );
      const plan = extractPlan(raw);
      if (plan) return plan;
    } catch {
      return null; // provider unavailable → plain hybrid-search fallback
    }
  }
  return null;
}

export interface AskResult {
  answer: string;
  contacts: SearchResult[];
  understood: QueryPlan | null;
}

async function answerWith(provider: AiProvider, question: string, top: SearchResult[], plan: QueryPlan | null): Promise<AskResult> {
  if (!top.length) {
    return {
      answer: 'I could not find any matching contacts. Try a name, a phone number, or a topic from your notes.',
      contacts: [],
      understood: plan,
    };
  }

  // Cap how much data goes into the LLM prompt; the full matched list
  // (`top`) is still returned to the UI.
  const ctx = top.slice(0, LLM_CONTEXT_CAP);
  const byId = new Map<string, StoredContact>();
  const { contacts } = listContacts({ limit: 100000, offset: 0 });
  for (const c of contacts) byId.set(c.g_id, c);

  const data = ctx
    .map((h) => {
      const c = byId.get(h.g_id);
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

  const filterNote =
    plan && plan.filters.length
      ? `Note: you retrieved these contacts by matching ${plan.filters
          .map((f) => `${f.type}="${f.value}"`)
          .join(', ')}. Mention that briefly if it helps.`
      : '';

  let answer: string;
  try {
    answer = await provider.chat(
      [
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
          content: `Contact data:\n${data.join('\n')}\n\nQuestion: ${question}\n${filterNote}`,
        },
      ],
      effectiveChatModel(provider),
    );
  } catch {
    // LLM timed out / quota exhausted → return a deterministic summary of the
    // matches so Ask AI still answers instead of failing with 502.
    answer = localAnswerSummary(top, plan);
  }

  return { answer, contacts: top, understood: plan };
}

/** Fallback answer built locally from the matched contacts (no LLM needed). */
function localAnswerSummary(top: SearchResult[], plan: QueryPlan | null): string {
  const lines = top.slice(0, 10).map((c) => {
    const parts: string[] = [];
    if (c.phones?.length) parts.push(`phone: ${c.phones.map((p) => p.value).join(', ')}`);
    if (c.emails?.length) parts.push(`email: ${c.emails.map((e) => e.value).join(', ')}`);
    return `- **${c.name ?? '(no name)'}**${parts.length ? ` — ${parts.join('; ')}` : ''}`;
  });
  const more = top.length > 10 ? `\n- …and ${top.length - 10} more.` : '';
  const how =
    plan && plan.filters.length
      ? `Matched by ${plan.filters.map((f) => `${f.type}="${f.value}"`).join(', ')}.`
      : 'AI answer is unavailable right now, so here are the matching contacts:';
  return `${how}\n\n${lines.join('\n')}${more}`;
}

/**
 * "Ask your contacts":
 * 1) the LLM reads the question and plans a retrieval (structured filters +
 *    semantic/keyword search terms);
 * 2) the server executes that plan against the contact book;
 * 3) the LLM answers from the matched records.
 */
export async function askContacts(question: string): Promise<AskResult> {
  const provider = await getProvider();
  const plan = await planQuery(provider, question);
  const filters = plan?.filters ?? [];
  const terms = plan?.searchTerms ?? [];

  let semantic: Map<string, number> = new Map();
  let keyword: Set<string> = new Set();

  if (filters.length || terms.length) {
    const hybrid = await hybridScores(provider, terms.join(' '), terms, 100);
    semantic = hybrid.semantic;
    keyword = hybrid.keyword;
  } else {
    // No interpretable plan → classic hybrid search on the raw question.
    const hits = await hybridSearch(question, 50);
    return answerWith(provider, question, hits, null);
  }

  const filteredIds = new Set(applyFilters(filters, 1000).map((f) => f.g_id));
  const union = new Set([...filteredIds, ...semantic.keys(), ...keyword]);
  if (!union.size) {
    return {
      answer: 'I could not find any matching contacts. Try a name, a phone number, or a topic from your notes.',
      contacts: [],
      understood: plan,
    };
  }

  const byId = new Map<string, StoredContact>();
  const { contacts } = listContacts({ limit: 100000, offset: 0 });
  for (const c of contacts) byId.set(c.g_id, c);

  const results: SearchResult[] = [];
  for (const id of union) {
    const c = byId.get(id);
    if (!c) continue;
    const inF = filteredIds.has(id);
    const inSem = semantic.has(id);
    const inKw = keyword.has(id);
    results.push({
      g_id: id,
      name: c.name,
      phones: c.phones,
      emails: c.emails,
      photo_url: c.photo_url,
      score: inF ? 1 : inSem ? (semantic.get(id) ?? 0) : 0.5,
      via: inF ? 'structured' : inSem && inKw ? 'both' : inSem ? 'semantic' : 'keyword',
    });
  }
  results.sort((a, b) => b.score - a.score);
  return answerWith(provider, question, results, plan);
}
