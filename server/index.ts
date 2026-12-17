import './env.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import staticPlugin from '@fastify/static';
import path from 'node:path';
import { existsSync } from 'node:fs';

import authRoutes from './routes/auth.js';
import syncRoutes from './routes/sync.js';
import contactRoutes from './routes/contacts.js';
import noteRoutes from './routes/notes.js';
import aiRoutes from './routes/ai.js';
import duplicateRoutes from './routes/duplicates.js';
import userRoutes from './routes/users.js';
import callerIdRoutes from './routes/callerid.js';
import { ADMIN_EMAIL, SERVER_ROOT, getAppUser, runWithUser } from './db/db.js';
import { resolveRequestEmail } from './userContext.js';

// The built client lives at <repo-root>/client/dist. Depth differs between
// source (server/index.ts) and compiled (server/dist/index.js), so resolve
// the repo root from the server root rather than a fixed relative path.
const clientDist = path.join(SERVER_ROOT, '..', 'client', 'dist');

const app = Fastify({
  logger: process.env.NODE_ENV !== 'production'
    ? { level: 'info', transport: undefined }
    : { level: 'info' },
});

// Fastify rejects POSTs with an empty body when content-type is
// application/json (FST_ERR_CTP_EMPTY_JSON_BODY → 400 "Bad Request").
// Several endpoints are no-payload POSTs — treat an empty body as {}.
// (parseAs: 'string' — without it, the parser receives the raw request stream.)
app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
  const raw = body as string;
  if (!raw) {
    done(null, {});
    return;
  }
  try {
    done(null, JSON.parse(raw));
  } catch (e) {
    const err = new Error(e instanceof Error ? e.message : 'Invalid JSON body');
    (err as { statusCode?: number }).statusCode = 400;
    done(err);
  }
});

// Only allow the local dev origins and the public (Access-protected) hostname.
// The browser client calls relative `/api` URLs, so normal use is same-origin.
const allowedOrigins = new Set(
  [
    'https://contacts.gulfit.uk',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:8787',
    'http://127.0.0.1:8787',
    process.env.CLIENT_URL,
  ].filter((o): o is string => Boolean(o)),
);
await app.register(cors, {
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.has(origin)) return cb(null, true);
    return cb(null, false);
  },
  credentials: true,
});

// ── Per-request user context + approval gate ────────────────────────────────
// Every request runs inside the verified Access email's context so all DB
// access (via the `db` proxy) targets that user's isolated database. Data
// routes are only reachable by approved users; unapproved users can only hit
// /api/me and /api/me/access-request (used by the request/pending screens).
app.addHook('onRequest', (req, reply, done) => {
  const rawUrl = req.raw.url ?? '';
  const pathOnly = rawUrl.split('?')[0];
  const isApi = pathOnly.startsWith('/api/');
  const method = req.method.toUpperCase();
  const email = resolveRequestEmail(req.headers as Record<string, unknown>);

  if (!email) {
    if (isApi) {
      reply.code(401).send({ error: 'Not authenticated' });
      return;
    }
    done();
    return;
  }

  const isPublicApi =
    method === 'OPTIONS' ||
    pathOnly === '/api/health' ||
    pathOnly === '/api/me' ||
    pathOnly === '/api/me/access-request';

  if (isApi && !isPublicApi) {
    const user = getAppUser(email);
    if (email !== ADMIN_EMAIL && (!user || user.status !== 'approved')) {
      reply.code(403).send({
        error: 'Account is pending approval',
        status: user?.status ?? 'none',
      });
      return;
    }
  }

  // Keep the async context alive for the rest of the request lifecycle.
  runWithUser(email, () => done());
});

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';

app.register(userRoutes, { prefix: '/api' });
app.register(authRoutes, { prefix: '/api' });
app.register(syncRoutes, { prefix: '/api' });
app.register(contactRoutes, { prefix: '/api' });
app.register(noteRoutes, { prefix: '/api' });
app.register(aiRoutes, { prefix: '/api' });
app.register(duplicateRoutes, { prefix: '/api' });
app.register(callerIdRoutes, { prefix: '/api' });

app.get('/api/health', async () => ({ ok: true, service: 'ai-contacts' }));

// Serve the built client whenever it exists (dev convenience + production).
// http://localhost:8787 then works as the single app URL.
if (existsSync(clientDist)) {
  await app.register(staticPlugin, {
    root: clientDist,
    setHeaders(res, filePath) {
      if (filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Service-Worker-Allowed', '/');
      }
      if (filePath.endsWith('.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      }
    },
  });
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
