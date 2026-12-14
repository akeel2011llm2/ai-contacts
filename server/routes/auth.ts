import type { FastifyInstance } from 'fastify';
import {
  buildAuthUrl,
  exchangeCode,
  isConnected,
  connectedEmail,
  disconnect,
  hasCredentialsConfigured,
} from '../google/auth.js';

export default function authRoutes(app: FastifyInstance) {
  app.get('/auth/status', async () => {
    return {
      configured: hasCredentialsConfigured(),
      connected: hasCredentialsConfigured() && isConnected(),
      email: hasCredentialsConfigured() ? connectedEmail() : null,
    };
  });

  app.get('/auth/url', async (_req, reply) => {
    try {
      return { url: buildAuthUrl() };
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
  });

  app.get('/auth/callback', async (req, reply) => {
    const code = (req.query as Record<string, string>)?.code;
    const error = (req.query as Record<string, string>)?.error;
    if (error) {
      return reply.code(400).send({ error: `Google OAuth error: ${error}` });
    }
    if (!code) {
      return reply.code(400).send({ error: 'missing code in callback' });
    }
    try {
      await exchangeCode(code);
      // The server always serves the built client (see index.ts), so landing on
      // its own origin is correct in both dev and production.
      const appBase = new URL(
        process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:8787/api/auth/callback',
      ).origin;
      return reply.redirect(`${appBase}/`);
    } catch (e) {
      return reply.code(500).send({ error: (e as Error).message });
    }
  });

  app.post('/auth/disconnect', async () => {
    disconnect();
    return { ok: true };
  });
}
