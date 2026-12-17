/**
 * Provider: TruecallerJS, the library behind ni554n/truecallerjs_bot
 * (top result for the caller-id topic that provides a number lookup service).
 *
 *   login(phoneNumber)            -> requestId
 *   verifyOtp(phone, login, otp)  -> installationId
 *   search({ number, countryCode, installationId })
 */
import { CallerIdError } from './errors.js';
import { asString, requestJson } from './http.js';
import { normalizeIdentity, hasResultData } from './normalize.js';
import { parsePhone, defaultCountryCode } from './phone.js';
import { savePending, getPending, clearPending, saveCreds } from './store.js';
import { otpFailureMessage } from './otpMessages.js';
import type { CallerIdCreds, CallerIdentity, OtpRequestResult, OtpVerifyResult } from './types.js';

const PROVIDER = 'truecallerjs' as const;
const ACCOUNT_NONEU_URL = 'https://account-noneu.truecaller.com/v1/completeOnboarding';
const CLIENT_SECRET = 'lvc22mp3l1sfv6ujg83rd17btt';
const ACCOUNT_UA = 'Truecaller/11.75.5 (Android;10)';
const PENDING_TTL_MS = 10 * 60 * 1000;

type TcModule = {
  login: (phoneNumber: string) => Promise<any>;
  verifyOtp: (phoneNumber: string, loginResponse: any, otp: string) => Promise<any>;
  search: (data: { number: string; countryCode: string; installationId: string }) => Promise<any>;
};

let libPromise: Promise<TcModule> | null = null;

/** Lazy-load the ESM library (its typings use `export =`, so keep it untyped here). */
function loadLib(): Promise<TcModule> {
  if (!libPromise) {
    libPromise = import('truecallerjs').then((mod: any) => (mod.default ?? mod) as TcModule);
  }
  return libPromise;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new CallerIdError(message, 504)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function describeAxiosError(error: any): { message: string; statusCode: number } {
  const data = error?.response?.data ?? {};
  const status = Number(data.status ?? error?.response?.status ?? 0);
  const apiMessage = asString(data.message);
  const timeoutSeconds = Number(data.timeoutSeconds ?? data.retryAfter ?? 0);

  if (status === 401 || status === 40101 || status === 42601) {
    return {
      message: 'Truecaller rejected this session. Reconnect your Truecaller account in Caller ID settings.',
      statusCode: 502,
    };
  }
  if (status === 429) {
    return {
      message: timeoutSeconds > 0
        ? `Truecaller rate limit reached. Try again in ${Math.ceil(timeoutSeconds / 60)} minute(s).`
        : 'Truecaller rate limit reached. Try again later.',
      statusCode: 429,
    };
  }
  if (status === 451 || status === 45101) {
    return { message: 'Truecaller is unavailable for this region/account (EU restrictions).', statusCode: 502 };
  }
  if (status === 500 || status === 503) {
    return { message: 'Truecaller service is down. Please try again later.', statusCode: 502 };
  }
  if (status === 504) {
    return { message: 'Truecaller did not respond in time. Please try again later.', statusCode: 504 };
  }
  if (status === 40003) {
    return {
      message: apiMessage || 'This phone number cannot be used for Truecaller login.',
      statusCode: 400,
    };
  }
  return {
    message: apiMessage || asString(error?.message) || 'Truecaller request failed.',
    statusCode: 502,
  };
}

function wrapError(error: unknown, fallback: string): CallerIdError {
  if (error instanceof CallerIdError) return error;
  const info = describeAxiosError(error);
  return new CallerIdError(info.message || fallback, info.statusCode);
}

interface PendingLogin {
  phoneNumber: string;
  regionCode: string;
  dialingCode: number;
  significant: string;
  loginResponse: any;
  expiresAt: number;
}

export async function requestOtp(rawPhone: string): Promise<OtpRequestResult> {
  const parsed = parsePhone(rawPhone, defaultCountryCode());
  if (!parsed) {
    throw new CallerIdError('Enter a valid phone number in international format (e.g. +919876543210).', 400);
  }

  const tc = await loadLib();
  let response: any;
  try {
    response = await withTimeout(tc.login(parsed.e164), 25000, 'Truecaller login timed out.');
  } catch (error) {
    throw wrapError(error, 'Could not request a Truecaller OTP.');
  }

  const status = Number(response?.status);
  const message = asString(response?.message);

  // Some accounts are already logged in and return their token directly.
  if (asString(response?.installationId)) {
    saveCreds(PROVIDER, {
      installationId: asString(response.installationId)!,
      phoneNumber: parsed.e164,
      countryCode: parsed.regionCode,
    });
    clearPending(PROVIDER);
    return { alreadyLoggedIn: true, message: 'Already signed in to Truecaller.' };
  }

  if (status === 5 || status === 6) {
    throw new CallerIdError(
      message || 'You have exceeded the limit of verification attempts. Try again later (up to 24h).',
      429,
    );
  }

  if ((status === 1 || status === 9) && asString(response?.requestId)) {
    savePending(PROVIDER, {
      phoneNumber: parsed.e164,
      regionCode: parsed.regionCode,
      dialingCode: parsed.countryCode,
      significant: parsed.significant,
      loginResponse: response,
      expiresAt: Date.now() + PENDING_TTL_MS,
    } satisfies PendingLogin);
    return { alreadyLoggedIn: false, message: 'OTP sent. Enter the code Truecaller sent you.' };
  }

  throw new CallerIdError(otpFailureMessage(status, message, 'request'), 400);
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

  const tc = await loadLib();
  let response: any;
  try {
    response = await withTimeout(
      tc.verifyOtp(pending.phoneNumber, pending.loginResponse, otp),
      25000,
      'Truecaller OTP verification timed out.',
    );
  } catch (error) {
    throw wrapError(error, 'Truecaller could not verify that OTP.');
  }

  if (response?.suspended === true) {
    throw new CallerIdError('This Truecaller account is suspended.', 403);
  }

  const status = Number(response?.status);
  const installationId = asString(response?.installationId);

  if (installationId) {
    saveCreds(PROVIDER, {
      installationId,
      phoneNumber: pending.phoneNumber,
      countryCode: pending.regionCode,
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

  // The library does not implement onboarding completion for brand-new accounts;
  // do it with the same endpoint as the Benojir/Caller-ID flow.
  if (status === 17) {
    const payload = {
      countryCode: pending.regionCode,
      dialingCode: pending.dialingCode,
      phoneNumber: pending.significant,
      requestId: pending.loginResponse?.requestId,
      token: otp,
    };
    const done = await requestJson(`${ACCOUNT_NONEU_URL}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json; charset=UTF-8',
        'accept-encoding': 'gzip',
        'user-agent': ACCOUNT_UA,
        clientsecret: CLIENT_SECRET,
      },
      body: JSON.stringify(payload),
    });
    const doneBody = done.body ?? {};
    const id = asString(doneBody.installationId);
    if (!done.ok || !id) {
      throw new CallerIdError(
        asString(doneBody.message) || 'Truecaller could not finish onboarding.',
        502,
      );
    }
    saveCreds(PROVIDER, {
      installationId: id,
      phoneNumber: pending.phoneNumber,
      countryCode: pending.regionCode,
    });
    clearPending(PROVIDER);
    return { message: 'Connected to Truecaller.' };
  }

  throw new CallerIdError(otpFailureMessage(status, asString(response?.message), 'verify'), 400);
}

export async function search(rawNumber: string, creds: CallerIdCreds): Promise<CallerIdentity> {
  const parsed = parsePhone(rawNumber, creds.countryCode || defaultCountryCode());
  if (!parsed) {
    throw new CallerIdError('Enter a valid phone number to look up.', 400);
  }

  const tc = await loadLib();
  let format: any;
  try {
    format = await withTimeout(
      tc.search({
        number: parsed.e164,
        countryCode: parsed.regionCode,
        installationId: creds.installationId,
      }),
      25000,
      'Truecaller search timed out.',
    );
  } catch (error) {
    throw wrapError(error, 'Truecaller search failed.');
  }

  // truecallerjs wraps failures into the returned Format object instead of throwing.
  let data: any;
  try {
    data = format?.json?.();
  } catch {
    data = format;
  }
  if (data instanceof Error) {
    throw wrapError(data, 'Truecaller search failed.');
  }
  // On HTTP errors truecallerjs wraps the axios error itself in a Format.
  if (data && typeof data === 'object' && (data as any).isAxiosError) {
    throw wrapError(data, 'Truecaller search failed.');
  }
  if (!data) {
    throw new CallerIdError('Truecaller returned an unexpected response.', 502);
  }
  if (!hasResultData(data)) {
    const message = asString(data?.message);
    throw new CallerIdError(message || 'No caller ID match found for this number.', 404);
  }
  return normalizeIdentity(data, PROVIDER);
}
