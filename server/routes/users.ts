import type { FastifyInstance } from 'fastify';
import {
  ADMIN_EMAIL,
  decideAppUser,
  getAppUser,
  listAppUsers,
  normalizeEmail,
  requestAppAccess,
} from '../db/db.js';
import { resolveRequestEmail } from '../userContext.js';

interface MePayload {
  email: string;
  status: 'none' | 'pending' | 'approved' | 'denied';
  isAdmin: boolean;
  adminEmail: string;
}

function userEmail(req: { headers: Record<string, unknown> }): string {
  return normalizeEmail(resolveRequestEmail(req.headers) ?? '');
}

export default function userRoutes(app: FastifyInstance) {
  /** Identity + approval status for the current Access-authenticated user. */
  app.get('/me', async (req, reply) => {
    const email = userEmail(req);
    if (!email) return reply.code(401).send({ error: 'Not authenticated' });
    const user = getAppUser(email);
    const payload: MePayload = {
      email,
      status: user?.status ?? 'none',
      isAdmin: Boolean(user?.isAdmin) || email === ADMIN_EMAIL,
      adminEmail: ADMIN_EMAIL,
    };
    return payload;
  });

  /** A signed-in user asks the admin for access (creates a pending request). */
  app.post('/me/access-request', async (req, reply) => {
    const email = userEmail(req);
    if (!email) return reply.code(401).send({ error: 'Not authenticated' });
    const user = requestAppAccess(email);
    return { email: user.email, status: user.status };
  });

  /** Admin: list all users / access requests. */
  app.get('/admin/users', async (req, reply) => {
    const email = userEmail(req);
    const user = getAppUser(email);
    if (!user?.isAdmin) {
      return reply.code(403).send({ error: 'Admin access required' });
    }
    const users = listAppUsers();
    return {
      adminEmail: ADMIN_EMAIL,
      pendingCount: users.filter((u) => u.status === 'pending').length,
      users,
    };
  });

  app.post('/admin/users/:email/approve', async (req, reply) => {
    const actor = userEmail(req);
    const actorUser = getAppUser(actor);
    if (!actorUser?.isAdmin) return reply.code(403).send({ error: 'Admin access required' });
    const target = decodeURIComponent((req.params as { email: string }).email);
    const updated = decideAppUser(target, 'approved', actor);
    if (!updated) return reply.code(404).send({ error: 'user request not found' });
    return updated;
  });

  app.post('/admin/users/:email/deny', async (req, reply) => {
    const actor = userEmail(req);
    const actorUser = getAppUser(actor);
    if (!actorUser?.isAdmin) return reply.code(403).send({ error: 'Admin access required' });
    const target = decodeURIComponent((req.params as { email: string }).email);
    const updated = decideAppUser(target, 'denied', actor);
    if (!updated) return reply.code(404).send({ error: 'user request not found' });
    return updated;
  });
}
