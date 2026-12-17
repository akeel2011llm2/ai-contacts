import type { FastifyInstance } from 'fastify';
import { deleteContact, deleteContacts, listContacts, getContact } from '../db/contacts.js';
import { listAllNotes, listNotes } from '../db/notes.js';
import { lookupByNumber } from '../db/lookup.js';
import { toVCard, toVCards } from '../vcard.js';
import { contactsToXlsx, xlsxFilename } from '../xlsx.js';
import { isConnected } from '../google/auth.js';
import { deleteGoogleContact } from '../google/peopleApi.js';
import { invalidateVectorCache } from '../ai/embed.js';
import { externalLookup, resolveLookupProvider } from '../callerid/service.js';
import { isExternalProvider } from '../callerid/store.js';
import { recordExternalSearch, recordLocalSearch } from '../callerid/recent.js';
import type { CallerIdProviderId } from '../callerid/types.js';

function safeFilename(base: string, fallback: string): string {
  const clean = base.replace(/[^\w.-]+/g, '_').slice(0, 60) || fallback;
  return `"${clean}.vcf"`;
}

export default function contactRoutes(app: FastifyInstance) {
  app.get('/contacts', async (req, reply) => {
    const q = (req.query as Record<string, string>)?.q;
    const limit = Number((req.query as Record<string, string>)?.limit ?? 100);
    const offset = Number((req.query as Record<string, string>)?.offset ?? 0);
    return listContacts({ q, limit, offset });
  });

  /**
   * Reverse number lookup: type an (unknown) phone number, get the owners.
   * Uses the saved identifier (or ?provider=local|benojir|truecallerjs).
   * Local contact matches are always returned; an external caller-ID result
   * is added as `external` when a Truecaller provider is selected.
   */
  app.get('/contacts/lookup', async (req, reply) => {
    const q = req.query as Record<string, string>;
    const number = String(q?.number ?? '').trim();
    if (!number) return reply.code(400).send({ error: 'number is required' });

    let provider: CallerIdProviderId;
    try {
      provider = resolveLookupProvider(q?.provider);
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }

    const local = lookupByNumber(number);
    recordLocalSearch(number, local.matches);
    if (!isExternalProvider(provider)) {
      return { number, provider, matches: local.matches };
    }

    const external = await externalLookup(provider, number);
    recordExternalSearch(number, external);
    return { number, provider, matches: local.matches, external };
  });

  /** vCard export — all contacts, or a subset via ?ids=g1,g2 */
  app.get('/contacts/vcard', async (req, reply) => {
    const ids = ((req.query as Record<string, string>)?.ids ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    let contacts;
    if (ids.length > 0) {
      contacts = ids
        .map((id) => getContact(id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c));
      if (contacts.length === 0) return reply.code(404).send({ error: 'no matching contacts' });
      const file = contacts.length === 1
        ? safeFilename(contacts[0].name ?? '', 'contact')
        : `contacts-${contacts.length}`;
      return reply
        .type('text/vcard; charset=utf-8')
        .header('Content-Disposition', `attachment; filename=${file}`)
        .send(toVCards(contacts));
    }

    const all = listContacts({ limit: 100000 }).contacts;
    return reply
      .type('text/vcard; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="ai-contacts-${all.length}"`)
      .send(toVCards(all));
  });

  /**
   * Excel export. With `ids`, exports exactly those contacts in that order
   * (used for Ask AI results); without `ids`, exports every contact.
   */
  app.post('/contacts/xlsx', async (req, reply) => {
    const body = (req.body ?? {}) as { ids?: unknown; query?: unknown };
    const ids = Array.isArray(body.ids)
      ? [...new Set(body.ids.filter((v): v is string => typeof v === 'string' && v.trim() !== ''))]
      : [];
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 300) : '';

    let contacts;
    let source: 'all' | 'ai-results';
    if (ids.length > 0) {
      contacts = ids
        .map((id) => getContact(id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c));
      if (contacts.length === 0) return reply.code(404).send({ error: 'no matching contacts' });
      source = 'ai-results';
    } else {
      contacts = listContacts({ limit: 100000 }).contacts;
      source = 'all';
    }

    const meta = { source, query: query || undefined };
    const buffer = await contactsToXlsx(contacts, listAllNotes(), meta);
    return reply
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename="${xlsxFilename(meta)}"`)
      .send(buffer);
  });

  /** Delete one contact (also from Google Contacts when connected). */
  app.delete('/contacts/:gId', async (req, reply) => {
    const { gId } = req.params as { gId: string };
    if (!getContact(gId)) return reply.code(404).send({ error: 'contact not found' });

    const connected = isConnected();
    if (connected) {
      try {
        await deleteGoogleContact(gId);
      } catch (e) {
        return reply.code(502).send({ error: `Google delete failed: ${(e as Error).message}` });
      }
    }

    const deleted = deleteContact(gId);
    invalidateVectorCache();
    return { ok: true, deleted, google: connected };
  });

  /** Bulk delete. Contacts Google refuses to delete stay in the local DB. */
  app.post('/contacts/delete', async (req, reply) => {
    const body = (req.body ?? {}) as { ids?: unknown };
    const ids = Array.isArray(body.ids)
      ? [...new Set(body.ids.filter((v): v is string => typeof v === 'string' && v.trim() !== ''))]
      : [];
    if (ids.length === 0) return reply.code(400).send({ error: 'ids is required' });
    if (ids.length > 500) return reply.code(400).send({ error: 'delete at most 500 contacts at once' });

    const connected = isConnected();
    const failed: { gId: string; error: string }[] = [];
    const removable: string[] = [];
    for (const gId of ids) {
      if (!getContact(gId)) continue;
      if (!connected) {
        removable.push(gId);
        continue;
      }
      try {
        await deleteGoogleContact(gId);
        removable.push(gId);
      } catch (e) {
        failed.push({ gId, error: (e as Error).message });
      }
    }

    const deleted = deleteContacts(removable);
    if (deleted > 0) invalidateVectorCache();
    return { ok: true, deleted, failed, google: connected };
  });

  app.get('/contacts/:gId', async (req, reply) => {
    const { gId } = req.params as { gId: string };
    const contact = getContact(gId);
    if (!contact) return reply.code(404).send({ error: 'contact not found' });
    return { ...contact, notes: listNotes(gId) };
  });

  /** vCard export for a single contact. */
  app.get('/contacts/:gId/vcard', async (req, reply) => {
    const { gId } = req.params as { gId: string };
    const contact = getContact(gId);
    if (!contact) return reply.code(404).send({ error: 'contact not found' });
    return reply
      .type('text/vcard; charset=utf-8')
      .header('Content-Disposition', `attachment; filename=${safeFilename(contact.name ?? '', 'contact')}`)
      .send(toVCard(contact));
  });
}
