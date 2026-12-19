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
import {
  clearRecentSearches,
  clearViewedNumbers,
  getRecentSearches,
  getViewedNumbers,
  recordExternalSearch,
  recordViewedNumber,
} from '../callerid/recent.js';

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

  /** The current user's last 15 searched and last 15 viewed/dialed numbers. */
  app.get('/callerid/recent', async () => ({
    searched: getRecentSearches(),
    viewed: getViewedNumbers(),
  }));

  /** Forget recent searches/viewed numbers: ?kind=searched|viewed (or both). */
  app.delete('/callerid/recent', async (req) => {
    const q = (req.query ?? {}) as Record<string, string>;
    const kind = String(q?.kind ?? '').trim().toLowerCase();
    if (kind === 'searched') clearRecentSearches();
    else if (kind === 'viewed') clearViewedNumbers();
    else {
      clearRecentSearches();
      clearViewedNumbers();
    }
    return { ok: true };
  });

  /** Record a number the user explored (opened) or dialed (tel: link). */
  app.post('/callerid/viewed', async (req, reply) => {
    const body = (req.body ?? {}) as {
      number?: unknown;
      name?: unknown;
      contactId?: unknown;
      source?: unknown;
    };
    const number = typeof body.number === 'string' ? body.number.trim() : '';
    if (!number) return reply.code(400).send({ error: 'number is required' });
    const entries = recordViewedNumber({
      number,
      name: typeof body.name === 'string' ? body.name : null,
      contactId: typeof body.contactId === 'string' ? body.contactId : null,
      source: body.source === 'dialed' ? 'dialed' : 'explored',
    });
    return { entries };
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
