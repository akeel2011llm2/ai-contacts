import Database from 'better-sqlite3';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Locate the server package root (walk up until package.json with the server
 * name). Relative depth differs between source (server/db/db.ts) and compiled
 * (server/dist/db/db.js), so a fixed "../.." would point at the wrong folder
 * in production mode.
 */
function findServerRoot(start: string): string {
  let dir = start;
  for (let i = 0; i < 6; i++) {
    const pkgPath = path.join(dir, 'package.json');
    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { name?: string };
        if (pkg.name === '@ai-contacts/server') return dir;
      } catch {
        /* keep walking */
      }
    }
    dir = path.dirname(dir);
  }
  throw new Error('Could not locate the server root to resolve DATA_DIR');
}

export const SERVER_ROOT = findServerRoot(here);
export const DATA_DIR = process.env.DATA_DIR || path.join(SERVER_ROOT, '..', 'data');
mkdirSync(DATA_DIR, { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'contacts.sqlite');

type Db = Database.Database;
const schema = readFileSync(path.join(here, 'schema.sql'), 'utf8');

// ── Multi-user context ──────────────────────────────────────────────────────
// Each request runs inside an AsyncLocalStorage context carrying the verified
// user's email. Every module that imports `db` transparently gets that user's
// own SQLite database, so contacts/notes/embeddings/settings are isolated.
// The original (admin) database keeps its existing path and data.
export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'akeel2011@gmail.com').trim().toLowerCase();

export function normalizeEmail(email: string | null | undefined): string {
  return (email || '').trim().toLowerCase();
}

const userStorage = new AsyncLocalStorage<{ email: string }>();

export function runWithUser<T>(email: string, fn: () => T): T {
  return userStorage.run({ email: normalizeEmail(email) }, fn);
}

export function currentUserEmail(): string | null {
  return userStorage.getStore()?.email ?? null;
}

/** Directory holding a user's private SQLite DB + Google OAuth token. */
export function userDataDir(emailInput: string): string {
  const email = normalizeEmail(emailInput);
  if (!email) throw new Error('Missing user email');
  if (email === ADMIN_EMAIL) return DATA_DIR;
  const hash = createHash('sha256').update(email).digest('hex').slice(0, 16);
  const dir = path.join(DATA_DIR, 'users', hash);
  mkdirSync(dir, { recursive: true });
  return dir;
}

const userDbs = new Map<string, Db>();

function openUserDb(emailInput: string): Db {
  const email = normalizeEmail(emailInput);
  const existing = userDbs.get(email);
  if (existing) return existing;
  const dir = userDataDir(email);
  const handle = new Database(path.join(dir, 'contacts.sqlite'));
  handle.pragma('journal_mode = WAL');
  handle.pragma('foreign_keys = ON');
  handle.exec(schema);
  userDbs.set(email, handle);
  return handle;
}

export function getUserDb(email: string): Db {
  return openUserDb(email);
}

function currentDb(): Db {
  const email = userStorage.getStore()?.email;
  if (!email) {
    throw new Error('No user context for database access');
  }
  return openUserDb(email);
}

// Open (and schema-init) the admin's existing database at startup.
openUserDb(ADMIN_EMAIL);

/** Proxy that always delegates to the current request user's database. */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = currentDb() as unknown as Record<PropertyKey, unknown>;
    const value = real[prop];
    return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(real) : value;
  },
});

export function nowIso(): string {
  return new Date().toISOString();
}

export function getSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

export function deleteSetting(key: string): void {
  db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}

// ── Global user registry (shared app.sqlite) ────────────────────────────────
export type UserStatus = 'pending' | 'approved' | 'denied';

export interface AppUser {
  email: string;
  status: UserStatus;
  isAdmin: boolean;
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

interface AppUserRow {
  email: string;
  status: UserStatus;
  is_admin: number;
  requested_at: string;
  decided_at: string | null;
  decided_by: string | null;
}

const appDb = new Database(path.join(DATA_DIR, 'app.sqlite'));
appDb.pragma('journal_mode = WAL');
appDb.exec(`
  CREATE TABLE IF NOT EXISTS users (
    email        TEXT PRIMARY KEY,
    status       TEXT NOT NULL DEFAULT 'pending',
    is_admin     INTEGER NOT NULL DEFAULT 0,
    requested_at TEXT NOT NULL,
    decided_at   TEXT,
    decided_by   TEXT
  )
`);

function parseUser(row: AppUserRow): AppUser {
  return {
    email: row.email,
    status: row.status,
    isAdmin: Boolean(row.is_admin),
    requestedAt: row.requested_at,
    decidedAt: row.decided_at,
    decidedBy: row.decided_by,
  };
}

/** Make sure the configured admin always exists and is approved. */
export function ensureAdmin(): void {
  const now = nowIso();
  appDb
    .prepare(
      `INSERT INTO users (email, status, is_admin, requested_at, decided_at, decided_by)
       VALUES (?, 'approved', 1, ?, ?, 'system')
       ON CONFLICT(email) DO UPDATE SET status = 'approved', is_admin = 1`,
    )
    .run(ADMIN_EMAIL, now, now);
}

ensureAdmin();

export function getAppUser(emailInput: string): AppUser | null {
  const email = normalizeEmail(emailInput);
  if (!email) return null;
  const row = appDb.prepare('SELECT * FROM users WHERE email = ?').get(email) as AppUserRow | undefined;
  return row ? parseUser(row) : null;
}

export function listAppUsers(): AppUser[] {
  const rows = appDb
    .prepare(
      `SELECT * FROM users
       ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
                requested_at DESC`,
    )
    .all() as AppUserRow[];
  return rows.map(parseUser);
}

/** Create a pending access request (or return the existing record). */
export function requestAppAccess(emailInput: string): AppUser {
  const email = normalizeEmail(emailInput);
  if (!email) throw new Error('Missing email');
  const existing = getAppUser(email);
  if (existing) return existing;
  const now = nowIso();
  appDb
    .prepare(
      `INSERT INTO users (email, status, is_admin, requested_at)
       VALUES (?, 'pending', 0, ?)`,
    )
    .run(email, now);
  return getAppUser(email)!;
}

export function decideAppUser(emailInput: string, status: 'approved' | 'denied', decidedBy: string): AppUser | null {
  const email = normalizeEmail(emailInput);
  if (!email) return null;
  const existing = getAppUser(email);
  if (!existing) return null;
  if (existing.isAdmin) {
    // Never lock out the admin account.
    return existing;
  }
  appDb
    .prepare('UPDATE users SET status = ?, decided_at = ?, decided_by = ? WHERE email = ?')
    .run(status, nowIso(), normalizeEmail(decidedBy), email);
  return getAppUser(email);
}
