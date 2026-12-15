import type { FastifyInstance } from 'fastify';
import { aiStatus, applySettings } from '../ai/settings.js';
import { embedAllContacts } from '../ai/embed.js';
import { hybridSearch, askContacts } from '../ai/search.js';

export default function aiRoutes(app: FastifyInstance) {
  app.get('/ai/status', async () => {
    return aiStatus();
  });

  app.post('/ai/settings', async (req, reply) => {
    const body = (req.body ?? {}) as { provider?: string; chatModel?: string; embedModel?: string };
    try {
      return await applySettings(body);
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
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
      const contacts = await hybridSearch(q, 200);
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
