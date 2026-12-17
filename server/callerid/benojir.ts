/**
 * Provider: Truecaller Lite, modelled on github.com/Benojir/Caller-ID.
 *
 * Uses the same account onboarding + search endpoints as the Android app:
 *   POST account-asia-south1.truecaller.com/v2/sendOnboardingOtp
 *   POST account-asia-south1.truecaller.com/v1/verifyOnboardingOtp
 *   POST account-noneu.truecaller.com/v1/completeOnboarding   (status 17)
 *   GET  search5-noneu.truecaller.com/v2/search
 */
import { CallerIdError } from './errors.js';
import { asString, requestJson } from './http.js';
import { normalizeIdentity, hasResultData } from './normalize.js';
import { parsePhone, defaultCountryCode, type ParsedPhone } from './phone.js';
import { savePending, getPending, clearPending, saveCreds } from './store.js';
import { otpFailureMessage } from './otpMessages.js';
import type { CallerIdCreds, CallerIdentity, OtpRequestResult, OtpVerifyResult } from './types.js';

const PROVIDER = 'benojir' as const;
const ACCOUNT_URL = 'https://account-asia-south1.truecaller.com';
const ACCOUNT_NONEU_URL = 'https://account-noneu.truecaller.com';
const SEARCH_URL = 'https://search5-noneu.truecaller.com/v2/search';

const CLIENT_SECRET = 'lvc22mp3l1sfv6ujg83rd17btt';
const ACCOUNT_UA = 'Truecaller/11.75.5 (Android;10)';
const SEARCH_UA = 'Truecaller/14.16.6 (Android;14)';
const PENDING_TTL_MS = 10 * 60 * 1000;

interface PendingLogin {
  requestId: string;
  phoneNumber: string;
  dialingCode: number;
  countryCode: string;
  e164: string;
  expiresAt: number;
}

function accountHeaders(): Record<string, string> {
  return {
    'content-type': 'application/json; charset=UTF-8',
    'accept-encoding': 'gzip',
    'user-agent': ACCOUNT_UA,
    clientsecret: CLIENT_SECRET,
  };
}

function randomDeviceId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 16; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function readError(body: any, fallback: string): string {
  const message = asString(body?.message);
  if (message) return message;
  const error = asString(body?.error);
  if (error) return error;
  const status = asNumberLike(body?.status);
  return status !== null ? `${fallback} (status ${status})` : fallback;
}

function asNumberLike(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function requestOtp(rawPhone: string): Promise<OtpRequestResult> {
  const parsed: ParsedPhone | null = parsePhone(rawPhone, defaultCountryCode());
  if (!parsed) {
    throw new CallerIdError('Enter a valid phone number in international format (e.g. +919876543210).', 400);
  }

  const payload = {
    countryCode: parsed.regionCode,
    dialingCode: parsed.countryCode,
    installationDetails: {
      app: {
        buildVersion: 5,
        majorVersion: 11,
        minorVersion: 7,
        store: 'GOOGLE_PLAY',
      },
      device: {
        deviceId: randomDeviceId(),
        language: 'en',
        manufacturer: 'Google',
        model: 'Pixel 7',
        osName: 'Android',
        osVersion: '10',
        mobileServices: ['GMS'],
      },
      language: 'en',
    },
    phoneNumber: parsed.significant,
    region: 'region-2',
    sequenceNo: 2,
  };

  const res = await requestJson(`${ACCOUNT_URL}/v2/sendOnboardingOtp`, {
    method: 'POST',
    headers: accountHeaders(),
    body: JSON.stringify(payload),
  });
  const body = res.body ?? {};

  if (!res.ok) {
    if (res.status === 429) {
      throw new CallerIdError(readError(body, 'Too many OTP requests. Try again later.'), 429);
    }
    throw new CallerIdError(otpFailureMessage(res.status, asString(body?.message), 'request'), 400);
  }

  const status = asNumberLike(body.status);

  // Already signed in on this installation id (see LoginHelper in the repo).
  if (status === 3 && asString(body.installationId)) {
    saveCreds(PROVIDER, {
      installationId: asString(body.installationId)!,
      phoneNumber: parsed.e164,
      countryCode: parsed.regionCode,
    });
    clearPending(PROVIDER);
    return { alreadyLoggedIn: true, message: 'Already signed in to Truecaller.' };
  }

  if (status === 1 || status === 9) {
    const requestId = asString(body.requestId);
    if (!requestId) {
      throw new CallerIdError('Truecaller did not return an OTP request id.', 502);
    }
    savePending(PROVIDER, {
      requestId,
      phoneNumber: parsed.significant,
      dialingCode: parsed.countryCode,
      countryCode: parsed.regionCode,
      e164: parsed.e164,
      expiresAt: Date.now() + PENDING_TTL_MS,
    } satisfies PendingLogin);
    return { alreadyLoggedIn: false, message: 'OTP sent. Enter the code Truecaller sent you.' };
  }

  if (status === 5 || status === 6) {
    throw new CallerIdError(
      asString(body.message) || 'Too many OTP attempts. Try again later (up to 24 hours).',
      429,
    );
  }

  throw new CallerIdError(otpFailureMessage(status, asString(body?.message), 'request'), 400);
}

export async function verifyOtp(otpInput: string): Promise<OtpVerifyResult> {
  const pending = getPending<PendingLogin>(PROVIDER);
  if (!pending) {
    throw new CallerIdError('Request an OTP first — the previous login attempt expired.', 400);
  }
  const otp = (otpInput || '').trim();
  if (!/^\d{4,10}$/.test(otp)) {
    throw new CallerIdError('Enter the numeric OTP from Truecaller.', 400);
  }

  const payload = {
    token: otp,
    requestId: pending.requestId,
    phoneNumber: pending.phoneNumber,
    dialingCode: pending.dialingCode,
    countryCode: pending.countryCode,
  };

  const res = await requestJson(`${ACCOUNT_URL}/v1/verifyOnboardingOtp`, {
    method: 'POST',
    headers: accountHeaders(),
    body: JSON.stringify(payload),
  });
  const body = res.body ?? {};

  if (!res.ok) {
    if (res.status === 429) {
      throw new CallerIdError(readError(body, 'Too many attempts. Try again later.'), 429);
    }
    throw new CallerIdError(otpFailureMessage(res.status, asString(body?.message), 'verify'), 400);
  }

  const status = asNumberLike(body.status);
  const suspended = body.suspended === true;

  if (status === 2) {
    if (suspended) throw new CallerIdError('This Truecaller account is suspended.', 403);
    const installationId = asString(body.installationId);
    if (!installationId) {
      throw new CallerIdError(readError(body, 'Truecaller did not return an installation ID.'), 502);
    }
    saveCreds(PROVIDER, {
      installationId,
      phoneNumber: pending.e164,
      countryCode: pending.countryCode,
    });
    clearPending(PROVIDER);
    return { message: 'Connected to Truecaller.' };
  }

  // Newer accounts need onboarding completed after the first OTP verification.
  if (status === 17) {
    const done = await requestJson(`${ACCOUNT_NONEU_URL}/v1/completeOnboarding`, {
      method: 'POST',
      headers: accountHeaders(),
      body: JSON.stringify(payload),
    });
    const doneBody = done.body ?? {};
    const installationId = asString(doneBody.installationId);
    if (!done.ok || !installationId) {
      throw new CallerIdError(readError(doneBody, 'Truecaller could not finish onboarding.'), 502);
    }
    saveCreds(PROVIDER, {
      installationId,
      phoneNumber: pending.e164,
      countryCode: pending.countryCode,
    });
    clearPending(PROVIDER);
    return { message: 'Connected to Truecaller.' };
  }

  if (status === 11 || status === 40101) {
    throw new CallerIdError('Invalid OTP. Check the code and try again.', 400);
  }
  if (status === 7) {
    throw new CallerIdError('OTP retry limit exceeded. Request a new code later.', 429);
  }
  if (suspended) {
    throw new CallerIdError('This Truecaller account is suspended.', 403);
  }
  throw new CallerIdError(otpFailureMessage(status, asString(body?.message), 'verify'), 400);
}

function searchError(status: number, body: any, timeoutSeconds?: number): CallerIdError {
  const apiStatus = asNumberLike(body?.status);
  const message = asString(body?.message);
  if (status === 401 || apiStatus === 401 || apiStatus === 40101 || apiStatus === 42601) {
    return new CallerIdError(
      'Truecaller rejected this session. Reconnect your Truecaller account in Caller ID settings.',
      502,
    );
  }
  if (status === 429 || apiStatus === 429) {
    const wait = timeoutSeconds ?? asNumberLike(body?.timeoutSeconds);
    return new CallerIdError(
      wait
        ? `Truecaller rate limit reached. Try again in ${Math.ceil(wait / 60)} minute(s).`
        : 'Truecaller rate limit reached. Try again later.',
      502,
    );
  }
  if (status === 451 || apiStatus === 45101) {
    return new CallerIdError('Truecaller is unavailable for this region/account (EU restrictions).', 502);
  }
  return new CallerIdError(message || `Truecaller search failed (HTTP ${status}).`, 502);
}

export async function search(rawNumber: string, creds: CallerIdCreds): Promise<CallerIdentity> {
  const parsed = parsePhone(rawNumber, creds.countryCode || defaultCountryCode());
  if (!parsed) {
    throw new CallerIdError('Enter a valid phone number to look up.', 400);
  }

  const params = new URLSearchParams({
    q: parsed.significant,
    countryCode: parsed.regionCode,
    type: '4',
    locAddr: '',
    encoding: 'json',
  });

  const res = await requestJson(`${SEARCH_URL}?${params.toString()}`, {
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${creds.installationId}`,
      'accept-encoding': 'gzip',
      'user-agent': SEARCH_UA,
    },
  }, 20000);

  if (!res.ok) {
    throw searchError(res.status, res.body, undefined);
  }
  if (!res.body) {
    throw new CallerIdError('Truecaller returned an unexpected response.', 502);
  }
  if (!hasResultData(res.body)) {
    const apiMessage = asString(res.body?.message);
    throw new CallerIdError(apiMessage || 'No caller ID match found for this number.', 404);
  }
  return normalizeIdentity(res.body, PROVIDER);
}
