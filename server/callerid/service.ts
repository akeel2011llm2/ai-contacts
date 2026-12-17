import { currentUserEmail } from '../db/db.js';
import { CallerIdError } from './errors.js';
import { cacheKey, clearCacheFor, getCached, setCached } from './cache.js';
import * as benojir from './benojir.js';
import * as truecallerjs from './truecallerjs.js';
import { digitsOnly, parsePhone, defaultCountryCode } from './phone.js';
import {
  clearCreds,
  getCreds,
  getSelectedProvider,
  isExternalProvider,
  isProviderId,
  setSelectedProvider,
  PROVIDER_IDS,
} from './store.js';
import type {
  CallerIdProviderId,
  CallerIdStatus,
  ExternalLookup,
  ExternalProviderId,
  OtpRequestResult,
  OtpVerifyResult,
} from './types.js';

interface ProviderMeta {
  label: string;
  description: string;
  sourceUrl: string | null;
}

export const PROVIDER_META: Record<CallerIdProviderId, ProviderMeta> = {
  local: {
    label: 'My contacts',
    description: 'Search names and numbers already saved in your own contact list.',
    sourceUrl: null,
  },
  benojir: {
    label: 'Truecaller Lite (Benojir/Caller-ID)',
    description: 'OTP login + the direct Truecaller search API from the Benojir/Caller-ID Android app.',
    sourceUrl: 'https://github.com/Benojir/Caller-ID',
  },
  truecallerjs: {
    label: 'TruecallerJS (caller-id topic)',
    description: 'OTP login + the truecallerjs library used by the caller-id topic’s Telegram lookup bot.',
    sourceUrl: 'https://github.com/ni554n/truecallerjs_bot',
  },
};

const EXTERNAL: Record<ExternalProviderId, { requestOtp: (phone: string) => Promise<OtpRequestResult>; verifyOtp: (otp: string) => Promise<OtpVerifyResult>; search: typeof benojir.search }> = {
  benojir,
  truecallerjs,
};

function maskPhone(phone: string | null): string | null {
  if (!phone) return 'Environment token';
  const clean = phone.trim();
  if (clean.length <= 6) return '••••';
  return `${clean.slice(0, 3)}••••${clean.slice(-3)}`;
}

export function callerIdStatus(): CallerIdStatus {
  const selected = getSelectedProvider();
  return {
    selected,
    providers: PROVIDER_IDS.map((id) => {
      const meta = PROVIDER_META[id];
      if (id === 'local') {
        return {
          id,
          ...meta,
          requiresLogin: false,
          connected: true,
          account: null,
          selected: selected === id,
        };
      }
      const creds = getCreds(id);
      return {
        id,
        ...meta,
        requiresLogin: true,
        connected: Boolean(creds),
        account: creds ? maskPhone(creds.phoneNumber) : null,
        selected: selected === id,
      };
    }),
  };
}

function requireProviderId(input: unknown): CallerIdProviderId {
  const value = typeof input === 'string' ? input.trim().toLowerCase() : '';
  if (!isProviderId(value)) {
    throw new CallerIdError(`Unknown caller ID provider "${String(input ?? '')}". Use local, benojir or truecallerjs.`, 400);
  }
  return value;
}

function requireExternal(input: unknown): ExternalProviderId {
  const provider = requireProviderId(input);
  if (!isExternalProvider(provider)) {
    throw new CallerIdError('Choose Truecaller Lite or TruecallerJS for this action.', 400);
  }
  return provider;
}

export function setCallerIdProvider(input: unknown): CallerIdStatus {
  const provider = requireProviderId(input);
  setSelectedProvider(provider);
  return callerIdStatus();
}

/** Resolve the provider for a lookup query param (?provider=...) or the saved selection. */
export function resolveLookupProvider(input: unknown): CallerIdProviderId {
  if (input === undefined || input === null || input === '') return getSelectedProvider();
  return requireProviderId(input);
}

export async function requestCallerIdOtp(providerInput: unknown, phoneNumber: string): Promise<OtpRequestResult> {
  const provider = requireExternal(providerInput);
  const result = await EXTERNAL[provider].requestOtp(phoneNumber);
  if (result.alreadyLoggedIn) clearCacheFor(currentUserEmail() ?? '', provider);
  return result;
}

export async function verifyCallerIdOtp(providerInput: unknown, otp: string): Promise<OtpVerifyResult> {
  const provider = requireExternal(providerInput);
  const result = await EXTERNAL[provider].verifyOtp(otp);
  clearCacheFor(currentUserEmail() ?? '', provider);
  return result;
}

export function logoutCallerId(providerInput: unknown): CallerIdStatus {
  const provider = requireExternal(providerInput);
  clearCreds(provider);
  clearCacheFor(currentUserEmail() ?? '', provider);
  return callerIdStatus();
}

/** Run an external lookup; never throws — returns a status the UI can render. */
export async function externalLookup(provider: ExternalProviderId, number: string): Promise<ExternalLookup> {
  const providerLabel = PROVIDER_META[provider].label;
  const creds = getCreds(provider);
  if (!creds) {
    return {
      provider,
      providerLabel,
      status: 'not_connected',
      error: `Connect your Truecaller account to use ${providerLabel}.`,
    };
  }

  const parsed = parsePhone(number, creds.countryCode || defaultCountryCode());
  if (!parsed || digitsOnly(parsed.e164).length < 7) {
    return {
      provider,
      providerLabel,
      status: 'error',
      error: 'Enter a complete phone number (7+ digits; include the country code if needed).',
    };
  }

  const key = cacheKey(currentUserEmail() ?? '', provider, parsed.e164);
  const cached = getCached(key);
  if (cached) {
    return { provider, providerLabel, status: 'ok', identity: cached };
  }

  try {
    const identity = await EXTERNAL[provider].search(number, creds);
    setCached(key, identity);
    return { provider, providerLabel, status: 'ok', identity };
  } catch (e) {
    return {
      provider,
      providerLabel,
      status: 'error',
      error: e instanceof Error ? e.message : 'Caller ID lookup failed.',
    };
  }
}

export function callerIdErrorStatus(error: unknown): number {
  if (error instanceof CallerIdError) return error.statusCode;
  if (error && typeof error === 'object' && typeof (error as { statusCode?: unknown }).statusCode === 'number') {
    return (error as { statusCode: number }).statusCode;
  }
  return 502;
}
