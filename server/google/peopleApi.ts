import { getAuthedClient } from './auth.js';

const BASE = 'https://people.googleapis.com/v1';
// NOTE: People API (2025+) renamed mask paths to plural and moved listing to
// people.connections.list. Response keys follow the same plural convention.
const PERSON_FIELDS = 'names,phoneNumbers,emailAddresses,organizations,biographies,birthdays,photos';

interface PeopleListResponse {
  connections?: PeoplePerson[];
  nextPageToken?: string;
}

interface PeoplePerson {
  resourceName: string;
  names?: { displayName?: string; familyName?: string; givenName?: string; metadata?: { primary?: boolean } }[];
  phoneNumbers?: { value: string; type?: string; canonicalForm?: string }[];
  emailAddresses?: { value: string; type?: string }[];
  emails?: { value: string; type?: string }[]; // legacy fallback
  organizations?: { name?: string; title?: string }[];
  biography?: string;
  birthdays?: { year?: number; month?: number; day?: number }[];
  birthday?: { year?: number; month?: number; day?: number }; // legacy fallback
  photos?: { url?: string }[];
}

interface PeopleError {
  status?: string;
  message?: string;
  error?: { message?: string; status?: string };
}

async function getAccessToken(): Promise<string> {
  const client = await getAuthedClient();
  const { token } = await client.getAccessToken();
  if (!token) throw new Error('NOT_CONNECTED');
  return token;
}

async function request<T>(
  method: 'GET' | 'PATCH' | 'POST' | 'DELETE',
  url: string,
  params?: Record<string, string>,
  body?: unknown,
): Promise<T> {
  const token = await getAccessToken();
  const qs = params ? `?${new URLSearchParams(params).toString()}` : '';
  const res = await fetch(url + qs, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);

  if (res.status === 401) throw new Error('Google token rejected — click "Connect Google" again');
  if (res.status === 429) throw new Error('Google API rate limit hit — wait a moment and retry');
  if (!res.ok) {
    const msg =
      (data as PeopleError | null)?.error?.message ??
      (data as PeopleError | null)?.message ??
      res.statusText;
    throw new Error(`Google API ${res.status}: ${msg}`);
  }
  return data as T;
}

export interface GoogleContact {
  g_id: string;
  name: string | null;
  phones: { value: string; type?: string }[];
  emails: { value: string; type?: string }[];
  orgs: { name: string; title?: string }[];
  photo_url: string | null;
  birthday: string | null;
  biography: string | null;
  raw_updated_at: string | null;
}

function mapPerson(p: PeoplePerson): GoogleContact {
  const b = p.birthdays?.[0] ?? p.birthday;
  const birthday = b
    ? [b.year, b.month?.toString().padStart(2, '0'), b.day?.toString().padStart(2, '0')]
        .filter(Boolean)
        .join('-')
    : null;
  const primaryName = p.names?.find((n) => n.metadata?.primary) ?? p.names?.[0];
  return {
    g_id: p.resourceName.replace(/^people\//, ''),
    name: primaryName?.displayName ?? null,
    phones: (p.phoneNumbers ?? []).map((x) => ({ value: x.value, type: x.type })),
    emails: (p.emailAddresses ?? p.emails ?? []).map((x) => ({ value: x.value, type: x.type })),
    orgs: (p.organizations ?? []).map((o) => ({ name: o.name ?? '', title: o.title })),
    photo_url: p.photos?.[0]?.url ?? null,
    birthday,
    biography: p.biography ?? null,
    raw_updated_at: null,
  };
}

export async function listAllContacts(): Promise<GoogleContact[]> {
  const all: GoogleContact[] = [];
  let pageToken: string | undefined;
  do {
    const data = await request<PeopleListResponse>('GET', `${BASE}/people/me/connections`, {
      pageSize: '100',
      personFields: PERSON_FIELDS,
      ...(pageToken ? { pageToken } : {}),
    });
    all.push(...(data.connections ?? []).map(mapPerson));
    pageToken = data.nextPageToken;
  } while (pageToken);
  return all;
}

interface MeResponse {
  emailAddresses?: { value: string }[];
  email?: string; // legacy fallback
}

/** Fetch the signed-in user's email and store it for display. */
export async function fetchMyEmail(): Promise<string | null> {
  const data = await request<MeResponse>('GET', `${BASE}/people/me`, {
    personFields: 'emailAddresses',
  });
  return data.emailAddresses?.[0]?.value ?? data.email ?? null;
}

/**
 * Permanently delete a contact from Google Contacts.
 * A 404 means it is already gone, which is fine for our purposes.
 */
export async function deleteGoogleContact(gId: string): Promise<void> {
  try {
    await request('DELETE', `${BASE}/people/${encodeURIComponent(gId)}:deleteContact`);
  } catch (e) {
    const msg = (e as Error).message.toLowerCase();
    if (msg.includes('404') || msg.includes('not found')) return;
    throw e;
  }
}

/**
 * Push combined notes text into Google's native biography field.
 * PATCH people/{id}/personFields
 */
export async function pushBiography(gId: string, text: string): Promise<void> {
  await request(
    'PATCH',
    `${BASE}/people/${encodeURIComponent(gId)}/personFields`,
    { personFields: 'biographies' },
    { personFields: { biography: text } },
  );
}
