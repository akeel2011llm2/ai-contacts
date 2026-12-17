import type { FastifyInstance } from 'fastify';
import {
  callerIdErrorStatus,
  callerIdStatus,
  externalLookup,
  logoutCallerId,
  requestCallerIdOtp,
  resolveLookupProvider,
  setCallerIdProvider,
  verifyCallerIdOtp,
} from '../callerid/service.js';
import { isExternalProvider } from '../callerid/store.js';
import { clearRecentSearches, getRecentSearches, recordExternalSearch } from '../callerid/recent.js';

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Caller ID request failed';
}

export default function callerIdRoutes(app: FastifyInstance) {
  /** Available identifiers, their connection state and the current selection. */
  app.get('/callerid/status', async () => callerIdStatus());

  /** Choose which identifier to use for phone-number lookups. */
  app.post('/callerid/settings', async (req, reply) => {
    const body = (req.body ?? {}) as { provider?: unknown };
    try {
      return setCallerIdProvider(body.provider);
    } catch (e) {
      return reply.code(callerIdErrorStatus(e)).send({ error: errorMessage(e) });
    }
  });

  /** External caller-ID lookup only (local matches have their own endpoint). */
  app.get('/callerid/lookup', async (req, reply) => {
    const q = req.query as Record<string, string>;
    const number = String(q?.number ?? '').trim();
    if (!number) return reply.code(400).send({ error: 'number is required' });
    let provider;
    try {
      provider = resolveLookupProvider(q?.provider);
    } catch (e) {
      return reply.code(400).send({ error: errorMessage(e) });
    }
    if (!isExternalProvider(provider)) {
      return reply.code(400).send({ error: 'Choose a Truecaller identifier provider for external lookup.' });
    }
    const result = await externalLookup(provider, number);
    recordExternalSearch(number, result);
    return result;
  });

  /** The current user's last 15 reverse-number searches. */
  app.get('/callerid/recent', async () => ({ entries: getRecentSearches() }));

  /** Forget the current user's recent searches. */
  app.delete('/callerid/recent', async () => {
    clearRecentSearches();
    return { ok: true };
  });

  /** Start Truecaller OTP login (phone number in international format). */
  app.post('/callerid/:provider/otp/request', async (req, reply) => {
    const { provider } = req.params as { provider: string };
    const body = (req.body ?? {}) as { phoneNumber?: unknown };
    const phoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : '';
    if (!phoneNumber) return reply.code(400).send({ error: 'phoneNumber is required' });
    try {
      const result = await requestCallerIdOtp(provider, phoneNumber);
      return { ok: true, ...result };
    } catch (e) {
      return reply.code(callerIdErrorStatus(e)).send({ error: errorMessage(e) });
    }
  });

  /** Finish login with the OTP Truecaller sent by SMS/WhatsApp. */
  app.post('/callerid/:provider/otp/verify', async (req, reply) => {
    const { provider } = req.params as { provider: string };
    const body = (req.body ?? {}) as { otp?: unknown };
    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
    if (!otp) return reply.code(400).send({ error: 'otp is required' });
    try {
      const result = await verifyCallerIdOtp(provider, otp);
      return { ok: true, ...result, status: callerIdStatus() };
    } catch (e) {
      return reply.code(callerIdErrorStatus(e)).send({ error: errorMessage(e) });
    }
  });

  /** Forget the stored installation token for a provider. */
  app.post('/callerid/:provider/logout', async (req, reply) => {
    const { provider } = req.params as { provider: string };
    try {
      return logoutCallerId(provider);
    } catch (e) {
      return reply.code(callerIdErrorStatus(e)).send({ error: errorMessage(e) });
    }
  });
}
