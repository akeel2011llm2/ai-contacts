import type { FastifyInstance } from 'fastify';
import { getProvider, allProviders } from '../ai/provider.js';
import { embeddingCount, embedAllContacts } from '../ai/embed.js';
import { hybridSearch, askContacts } from '../ai/search.js';
import { countContacts } from '../db/contacts.js';

export default function aiRoutes(app: FastifyInstance) {
  app.get('/ai/status', async () => {
    let active: { id: string; label: string; chatModel: string; embedModel: string } | null = null;
    let error: string | null = null;
    try {
      const p = await getProvider();
      active = { id: p.id, label: p.label, chatModel: p.chatModel, embedModel: p.embedModel };
    } catch (e) {
      error = (e as Error).message;
    }
    return {
      active,
      error,
      providers: allProviders().map((p) => ({ id: p.id, label: p.label, chatModel: p.chatModel, embedModel: p.embedModel })),
      embedded: embeddingCount(),
      totalContacts: countContacts(),
    };
  });

  app.post('/ai/embed', async (_req, reply) => {
    try {
      const res = await embedAllContacts();
      return res;
    } catch (e) {
      return reply.code(502).send({ error: (e as Error).message });
    }
  });

  app.post('/ai/search', async (req, reply) => {
    const q = (req.body as { q?: string })?.q?.trim();
    if (!q) return reply.code(400).send({ error: 'q is required' });
    try {
      const contacts = await hybridSearch(q, 20);
      return { q, contacts };
    } catch (e) {
      return reply.code(502).send({ error: (e as Error).message });
    }
  });

  app.post('/ai/ask', async (req, reply) => {
    const question = (req.body as { question?: string })?.question?.trim();
    if (!question) return reply.code(400).send({ error: 'question is required' });
    try {
      const res = await askContacts(question);
      return res;
    } catch (e) {
      return reply.code(502).send({ error: (e as Error).message });
    }
  });
}
