import { OAuth2Client } from 'google-auth-library';
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';

type Credentials = NonNullable<OAuth2Client['credentials']>;
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSetting, setSetting } from '../db/db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.resolve(here, '../../data');
mkdirSync(DATA_DIR, { recursive: true });
const TOKEN_PATH = path.join(DATA_DIR, 'google-token.json');

const SCOPES = [
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/contacts',
];

let client: OAuth2Client | null = null;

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

function getClient(): OAuth2Client {
  if (!client) {
    client = new OAuth2Client({
      clientId: clientId(),
      clientSecret: clientSecret(),
      redirectUri: redirectUri(),
    });
    if (existsSync(TOKEN_PATH)) {
      try {
        client.setCredentials(JSON.parse(readFileSync(TOKEN_PATH, 'utf8')));
      } catch {
        // corrupt token file — start fresh
      }
    }
  }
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
  writeFileSync(TOKEN_PATH, JSON.stringify(creds, null, 2), 'utf8');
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
  client = null;
  if (existsSync(TOKEN_PATH)) {
    try { unlinkSync(TOKEN_PATH); } catch { /* ignore */ }
  }
  setSetting('google_email', '');
}
