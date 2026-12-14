import './env.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import staticPlugin from '@fastify/static';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import authRoutes from './routes/auth.js';
import syncRoutes from './routes/sync.js';
import contactRoutes from './routes/contacts.js';
import noteRoutes from './routes/notes.js';
import aiRoutes from './routes/ai.js';
import duplicateRoutes from './routes/duplicates.js';

const here = path.dirname(fileURLToPath(import.meta.url));

const app = Fastify({
  logger: process.env.NODE_ENV !== 'production'
    ? { level: 'info', transport: undefined }
    : { level: 'info' },
});

await app.register(cors, {
  origin: true,
  credentials: true,
});

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';

app.register(authRoutes, { prefix: '/api' });
app.register(syncRoutes, { prefix: '/api' });
app.register(contactRoutes, { prefix: '/api' });
app.register(noteRoutes, { prefix: '/api' });
app.register(aiRoutes, { prefix: '/api' });
app.register(duplicateRoutes, { prefix: '/api' });

app.get('/api/health', async () => ({ ok: true, service: 'ai-contacts' }));

// Serve the built client whenever it exists (dev convenience + production).
// http://localhost:8787 then works as the single app URL.
const clientDist = path.resolve(here, '../client/dist');
if (existsSync(clientDist)) {
  await app.register(staticPlugin, { root: clientDist });
  app.setNotFoundHandler((req, reply) => {
    if (req.raw.url?.startsWith('/api/')) {
      return reply.code(404).send({ error: 'not found' });
    }
    return reply.sendFile('index.html');
  });
  app.log.info({ clientDist }, 'serving client build');
}

try {
  await app.listen({ port: PORT, host: HOST });
  app.log.info(`AI Contacts server listening on http://${HOST}:${PORT}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
