import { OAuth2Client } from 'google-auth-library';
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';

type Credentials = NonNullable<OAuth2Client['credentials']>;
import path from 'node:path';
import { currentUserEmail, getSetting, setSetting, userDataDir } from '../db/db.js';

const SCOPES = [
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/contacts',
];

// One OAuth client per app user; each user's token lives in their own data dir.
const clients = new Map<string, OAuth2Client>();

function clientId(): string {
  const id = process.env.GOOGLE_CLIENT_ID;
  if (!id) throw new Error('MISSING_CREDENTIALS: set GOOGLE_CLIENT_ID in .env');
  return id;
}

function clientSecret(): string {
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!secret) throw new Error('MISSING_CREDENTIALS: set GOOGLE_CLIENT_SECRET in .env');
  return secret;
}

function redirectUri(): string {
  return process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:8787/api/auth/callback';
}

function requireEmail(): string {
  const email = currentUserEmail();
  if (!email) throw new Error('No user context for Google auth');
  return email;
}

function tokenPath(): string {
  const dir = userDataDir(requireEmail());
  mkdirSync(dir, { recursive: true });
  return path.join(dir, 'google-token.json');
}

function getClient(): OAuth2Client {
  const email = requireEmail();
  const existing = clients.get(email);
  if (existing) return existing;
  const client = new OAuth2Client({
    clientId: clientId(),
    clientSecret: clientSecret(),
    redirectUri: redirectUri(),
  });
  const tp = tokenPath();
  if (existsSync(tp)) {
    try {
      client.setCredentials(JSON.parse(readFileSync(tp, 'utf8')));
    } catch {
      // corrupt token file — start fresh
    }
  }
  clients.set(email, client);
  return client;
}

export function hasCredentialsConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function buildAuthUrl(): string {
  return getClient().generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
  });
}

export async function exchangeCode(code: string): Promise<void> {
  const c = getClient();
  // NB: v9's getToken() returns the tokens but does NOT set them on the client,
  // so we must set + persist them ourselves.
  const { tokens } = await c.getToken(code);
  if (!tokens?.access_token) throw new Error('OAuth exchange failed: no access token');
  c.setCredentials(tokens);
  persistToken(tokens);
}

function persistToken(creds: Credentials): void {
  writeFileSync(tokenPath(), JSON.stringify(creds, null, 2), 'utf8');
}

export function isConnected(): boolean {
  try {
    return Boolean(getClient().credentials?.access_token);
  } catch {
    return false;
  }
}

/** Email was fetched from /people/me during the first sync; stored in settings. */
export function connectedEmail(): string | null {
  return getSetting('google_email');
}

export async function getAuthedClient(): Promise<OAuth2Client> {
  const c = getClient();
  if (!c.credentials?.access_token && !c.credentials?.refresh_token) {
    throw new Error('NOT_CONNECTED');
  }
  return c;
}

export function disconnect(): void {
  const email = currentUserEmail();
  if (email) clients.delete(email);
  const tp = tokenPath();
  if (existsSync(tp)) {
    try { unlinkSync(tp); } catch { /* ignore */ }
  }
  setSetting('google_email', '');
}
