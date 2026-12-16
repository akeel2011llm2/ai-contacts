export interface PersonField {
  value: string;
  type?: string;
}

export interface Contact {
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

export interface ContactWithNotes extends Contact {
  notes: Note[];
}

export interface Note {
  id: number;
  g_id: string;
  body: string;
  tags: string[];
  pushed_to_google: 0 | 1;
  created_at: string;
  updated_at: string;
}

export interface AuthStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
}

export type AccessStatus = 'none' | 'pending' | 'approved' | 'denied';

export interface MePayload {
  email: string;
  status: AccessStatus;
  isAdmin: boolean;
  adminEmail: string;
}

export interface AppUser {
  email: string;
  status: 'pending' | 'approved' | 'denied';
  isAdmin: boolean;
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

export interface AdminUsersResponse {
  adminEmail: string;
  pendingCount: number;
  users: AppUser[];
}

export interface NumberMatch extends Contact {
  matched_phone: string;
  match: 'exact' | 'suffix';
}

export interface LookupResult {
  number: string;
  matches: NumberMatch[];
}

export interface DuplicateMember {
  contact: Contact;
  phones: string[];
  emails: string[];
}

export interface DuplicateGroup {
  key: string;
  kind: 'phone' | 'email';
  members: DuplicateMember[];
}

export interface DuplicatesResponse {
  groups: DuplicateGroup[];
  groupCount: number;
  contactCount: number;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  me: () => request<MePayload>('/me'),
  requestAccess: () =>
    request<{ email: string; status: 'pending' | 'approved' }>('/me/access-request', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  adminUsers: () => request<AdminUsersResponse>('/admin/users'),
  approveUser: (email: string) =>
    request<AppUser>(`/admin/users/${encodeURIComponent(email)}/approve`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  denyUser: (email: string) =>
    request<AppUser>(`/admin/users/${encodeURIComponent(email)}/deny`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  authStatus: () => request<AuthStatus>('/auth/status'),
  authUrl: () => request<{ url: string }>('/auth/url'),
  // No-payload POSTs must still send a JSON body: Fastify rejects empty
  // bodies when content-type is application/json (400 "Bad Request").
  disconnect: () =>
    request<{ ok: boolean }>('/auth/disconnect', { method: 'POST', body: JSON.stringify({}) }),

  syncStatus: () => request<{ contactCount: number; lastSyncAt: string | null }>('/sync/status'),
  sync: () =>
    request<{ ok: boolean; imported: number; pruned: number; total: number; syncedAt: string }>('/sync', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  listContacts: (q?: string, limit = 100, offset = 0) =>
    request<{ contacts: Contact[]; total: number }>(
      `/contacts?q=${encodeURIComponent(q ?? '')}&limit=${limit}&offset=${offset}`,
    ),
  lookupNumber: (number: string) =>
    request<LookupResult>(`/contacts/lookup?number=${encodeURIComponent(number)}`),
  duplicates: () => request<DuplicatesResponse>('/duplicates'),
  getContact: (gId: string) => request<ContactWithNotes>(`/contacts/${encodeURIComponent(gId)}`),
  deleteContact: (gId: string) =>
    request<{ ok: boolean; deleted: boolean; google: boolean }>(`/contacts/${encodeURIComponent(gId)}`, {
      method: 'DELETE',
    }),
  deleteContacts: (ids: string[]) =>
    request<{ ok: boolean; deleted: number; failed: { gId: string; error: string }[]; google: boolean }>(
      '/contacts/delete',
      { method: 'POST', body: JSON.stringify({ ids }) },
    ),

  listNotes: (gId: string) => request<Note[]>(`/contacts/${encodeURIComponent(gId)}/notes`),
  createNote: (gId: string, body: string, tags: string[] = []) =>
    request<Note>(`/contacts/${encodeURIComponent(gId)}/notes`, {
      method: 'POST',
      body: JSON.stringify({ body, tags }),
    }),
  updateNote: (id: number, body?: string, tags?: string[]) =>
    request<Note>(`/notes/${id}`, { method: 'PATCH', body: JSON.stringify({ body, tags }) }),
  deleteNote: (id: number) => request<{ ok: boolean }>(`/notes/${id}`, { method: 'DELETE' }),
  pushNotes: (gId: string) =>
    request<{ ok: boolean; pushed: number }>(`/contacts/${encodeURIComponent(gId)}/notes/push`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  aiStatus: () => request<AiStatusPayload>('/ai/status'),
  aiSettings: (provider: string, chatModel?: string, embedModel?: string) =>
    request<AiStatusPayload>('/ai/settings', {
      method: 'POST',
      body: JSON.stringify({ provider, chatModel, embedModel }),
    }),
  aiEmbed: () =>
    request<{ embedded: number; model: string; tookMs: number }>('/ai/embed', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  aiAsk: (question: string) =>
    request<{ answer: string; contacts: AiSearchHit[]; understood?: AiUnderstood }>('/ai/ask', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  /** Download a vCard file (one contact or all) and trigger the browser download. */
  exportVCard: (gId?: string) =>
    download(
      gId ? `/api/contacts/${encodeURIComponent(gId)}/vcard` : '/api/contacts/vcard',
      gId ? 'contact.vcf' : 'ai-contacts.vcf',
    ),

  /** Export every contact, or a specific list (Ask AI results) as an Excel workbook. */
  exportContactsXlsx: (opts: { ids?: string[]; query?: string } = {}) => {
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = opts.ids?.length
      ? `ai-contacts-results-${stamp}.xlsx`
      : `ai-contacts-all-${stamp}.xlsx`;
    return download('/api/contacts/xlsx', filename, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    });
  },
};

async function download(url: string, filename: string, init?: RequestInit): Promise<void> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
}

export interface AiSearchHit {
  g_id: string;
  name: string | null;
  phones: PersonField[];
  emails: PersonField[];
  photo_url: string | null;
  score: number;
  via: 'semantic' | 'keyword' | 'both' | 'structured';
}

export interface AiProviderInfo {
  id: string;
  label: string;
  available: boolean;
  chatModel: string;
  embedModel: string;
  chatModels: string[];
  embedModels: string[];
}

export interface AiStatusPayload {
  selectedProvider: string;
  active: { id: string; label: string; chatModel: string; embedModel: string } | null;
  error: string | null;
  embedded: number;
  totalContacts: number;
  providers: AiProviderInfo[];
}

/** How the AI interpreted the question (structured filters + search terms). */
export interface AiUnderstood {
  filters: { type: string; value: string }[];
  searchTerms: string[];
}
