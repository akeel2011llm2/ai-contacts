import type { FastifyInstance } from 'fastify';
import { findDuplicateGroups } from '../db/duplicates.js';

export default function duplicateRoutes(app: FastifyInstance) {
  /** Contacts sharing a phone number (last 6 digits) or an email address. */
  app.get('/duplicates', async () => {
    const groups = findDuplicateGroups();
    return {
      groups,
      groupCount: groups.length,
      contactCount: groups.reduce((n, g) => n + g.members.length, 0),
    };
  });
}
