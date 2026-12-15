import type { FastifyInstance } from 'fastify';
import { listAllContacts, fetchMyEmail } from '../google/peopleApi.js';
import { countContacts, pruneMissing } from '../db/contacts.js';
import { embedAllContacts } from '../ai/embed.js';
import { db, getSetting, setSetting, nowIso, runWithUser } from '../db/db.js';
import { resolveRequestEmail } from '../userContext.js';

export default function syncRoutes(app: FastifyInstance) {
  app.get('/sync/status', async () => {
    return {
      contactCount: countContacts(),
      lastSyncAt: getSetting('last_sync_at'),
    };
  });

  app.post('/sync', async (_req, reply) => {
    let contacts: Awaited<ReturnType<typeof listAllContacts>>;
    try {
      contacts = await listAllContacts();
    } catch (e) {
      const msg = (e as Error).message;
      if (msg === 'NOT_CONNECTED') {
        return reply.code(401).send({ error: 'Not connected to Google. Click "Connect Google" first.' });
      }
      return reply.code(502).send({ error: msg });
    }

    const keep = new Set(contacts.map((c) => c.g_id));
    const pruned = pruneMissing(keep);
    const upsertMany = contacts.map((c) => ({
      g_id: c.g_id,
      name: c.name,
      phones: c.phones,
      emails: c.emails,
      orgs: c.orgs,
      photo_url: c.photo_url,
      birthday: c.birthday,
      biography: c.biography,
      raw_updated_at: c.raw_updated_at,
    }));

    const stmt = db.prepare(`
      INSERT INTO contacts (g_id, name, phones, emails, orgs, photo_url, birthday, biography, raw_updated_at, synced_at)
      VALUES (@g_id, @name, @phones, @emails, @orgs, @photo_url, @birthday, @biography, @raw_updated_at, @synced_at)
      ON CONFLICT(g_id) DO UPDATE SET
        name = excluded.name, phones = excluded.phones, emails = excluded.emails,
        orgs = excluded.orgs, photo_url = excluded.photo_url, birthday = excluded.birthday,
        biography = excluded.biography, raw_updated_at = excluded.raw_updated_at,
        synced_at = excluded.synced_at
    `);
    const runMany = db.transaction((rows: typeof upsertMany) => {
      for (const r of rows) {
        stmt.run({ ...r, phones: JSON.stringify(r.phones), emails: JSON.stringify(r.emails), orgs: JSON.stringify(r.orgs), synced_at: nowIso() });
      }
    });
    runMany(upsertMany);

    // capture the connected email for display (best-effort)
    try {
      const email = await fetchMyEmail();
      if (email) setSetting('google_email', email);
    } catch {
      /* non-fatal */
    }

    setSetting('last_sync_at', nowIso());

    // Re-embed in the background so AI search stays fresh (non-fatal).
    // Bind the request's user explicitly so concurrent syncs never mix data.
    const email = resolveRequestEmail(_req.headers as Record<string, unknown>);
    if (email) void runWithUser(email, () => embedAllContacts()).catch(() => {});

    return {
      ok: true,
      imported: contacts.length,
      pruned,
      total: countContacts(),
      syncedAt: getSetting('last_sync_at'),
    };
  });
}
