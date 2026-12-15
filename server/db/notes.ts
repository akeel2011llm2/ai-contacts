import { db, nowIso } from './db.js';

export interface Note {
  id: number;
  g_id: string;
  body: string;
  tags: string[];
  pushed_to_google: 0 | 1;
  created_at: string;
  updated_at: string;
}

interface NoteRow {
  id: number;
  g_id: string;
  body: string;
  tags: string;
  pushed_to_google: number;
  created_at: string;
  updated_at: string;
}

function parseRow(row: NoteRow): Note {
  return {
    id: row.id,
    g_id: row.g_id,
    body: row.body,
    tags: JSON.parse(row.tags ?? '[]'),
    pushed_to_google: row.pushed_to_google as 0 | 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createNote(gId: string, body: string, tags: string[] = []): Note {
  const ts = nowIso();
  const info = db
    .prepare('INSERT INTO notes (g_id, body, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(gId, body, JSON.stringify(tags), ts, ts);
  return getNote(Number(info.lastInsertRowid))!;
}

export function updateNote(id: number, body?: string, tags?: string[]): Note | null {
  const existing = getNote(id);
  if (!existing) return null;
  db.prepare('UPDATE notes SET body = ?, tags = ?, updated_at = ? WHERE id = ?').run(
    body ?? existing.body,
    JSON.stringify(tags ?? existing.tags),
    nowIso(),
    id,
  );
  return getNote(id);
}

/** Returns the affected contact's g_id (or null if the note didn't exist). */
export function deleteNote(id: number): string | null {
  const gId = (db.prepare('SELECT g_id FROM notes WHERE id = ?').get(id) as { g_id: string } | undefined)?.g_id ?? null;
  db.prepare('DELETE FROM notes WHERE id = ?').run(id);
  return gId;
}

export function getNote(id: number): Note | null {
  const row = db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as NoteRow | undefined;
  return row ? parseRow(row) : null;
}

export function listNotes(gId: string): Note[] {
  const rows = db.prepare('SELECT * FROM notes WHERE g_id = ? ORDER BY created_at DESC').all(gId) as NoteRow[];
  return rows.map(parseRow);
}

/** Every note for the current user, oldest first (used by spreadsheet export). */
export function listAllNotes(): Note[] {
  const rows = db.prepare('SELECT * FROM notes ORDER BY created_at ASC').all() as NoteRow[];
  return rows.map(parseRow);
}

export function setPushed(id: number, pushed: boolean): void {
  db.prepare('UPDATE notes SET pushed_to_google = ? WHERE id = ?').run(pushed ? 1 : 0, id);
}

/** All notes for a contact, oldest first (for composing the biography push). */
export function notesForPush(gId: string): Note[] {
  const rows = db.prepare('SELECT * FROM notes WHERE g_id = ? ORDER BY created_at ASC').all(gId) as NoteRow[];
  return rows.map(parseRow);
}
