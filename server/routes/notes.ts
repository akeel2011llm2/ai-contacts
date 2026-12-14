import type { FastifyInstance } from 'fastify';
import { getContact } from '../db/contacts.js';
import {
  createNote,
  updateNote,
  deleteNote,
  listNotes,
  notesForPush,
  setPushed,
} from '../db/notes.js';
import { pushBiography } from '../google/peopleApi.js';
import { reembedContactBackground } from '../ai/embed.js';

export default function noteRoutes(app: FastifyInstance) {
  app.get('/contacts/:gId/notes', async (req, reply) => {
    const { gId } = req.params as { gId: string };
    if (!getContact(gId)) return reply.code(404).send({ error: 'contact not found' });
    return listNotes(gId);
  });

  app.post('/contacts/:gId/notes', async (req, reply) => {
    const { gId } = req.params as { gId: string };
    const body = (req.body ?? {}) as { body?: string; tags?: string[] };
    if (!getContact(gId)) return reply.code(404).send({ error: 'contact not found' });
    if (!body.body?.trim()) return reply.code(400).send({ error: 'note body is required' });
    const note = createNote(gId, body.body.trim(), body.tags ?? []);
    reembedContactBackground(gId);
    return note;
  });

  app.patch('/notes/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { body?: string; tags?: string[] };
    const note = updateNote(Number(id), body.body, body.tags);
    if (!note) return reply.code(404).send({ error: 'note not found' });
    reembedContactBackground(note.g_id);
    return note;
  });

  app.delete('/notes/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const gId = deleteNote(Number(id));
    if (gId) reembedContactBackground(gId);
    return { ok: true };
  });

  /**
   * Push all notes for a contact into Google's native biography field
   * (one entry per note, oldest first). Best-effort: marks each pushed.
   */
  app.post('/contacts/:gId/notes/push', async (req, reply) => {
    const { gId } = req.params as { gId: string };
    if (!getContact(gId)) return reply.code(404).send({ error: 'contact not found' });
    const notes = notesForPush(gId);
    if (notes.length === 0) return reply.code(400).send({ error: 'no notes to push' });

    const text = notes
      .map((n, i) => `${i + 1}. [${n.created_at.slice(0, 10)}] ${n.body}`)
      .join('\n');

    try {
      await pushBiography(gId, text);
    } catch (e) {
      return reply.code(502).send({ error: (e as Error).message });
    }

    for (const n of notes) setPushed(n.id, true);
    reembedContactBackground(gId);
    return { ok: true, pushed: notes.length };
  });
}
