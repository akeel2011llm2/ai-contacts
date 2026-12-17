import { CallerIdError } from './errors.js';

export interface JsonResponse {
  status: number;
  ok: boolean;
  body: any;
  text: string;
}

/** fetch + JSON parse with a timeout and friendly network error. */
export async function requestJson(url: string, init: RequestInit = {}, timeoutMs = 25000): Promise<JsonResponse> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const err = e as { name?: string; message?: string };
    const reason =
      err?.name === 'TimeoutError' || err?.name === 'AbortError'
        ? 'the request timed out'
        : err?.message || 'network error';
    throw new CallerIdError(`Could not reach Truecaller (${reason}).`, 502);
  }

  let text = '';
  try {
    text = await res.text();
  } catch {
    /* empty body */
  }
  let body: any = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  return { status: res.status, ok: res.ok, body, text };
}

export function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const s = value.trim();
    return s ? s : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}
