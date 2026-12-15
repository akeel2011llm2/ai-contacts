import { ADMIN_EMAIL, normalizeEmail } from './db/db.js';

/**
 * Resolve the current user's email.
 *
 * Behind Cloudflare Tunnel + Access, Cloudflare overwrites
 * `Cf-Access-Authenticated-User-Email` with the verified login email.
 * Requests arriving directly on localhost (local dev / scripts) fall back to
 * the configured admin so the desktop copy keeps working. Any non-local
 * request without the Access header is treated as unauthenticated.
 */
export function resolveRequestEmail(headers: Record<string, unknown>): string | null {
  const raw = headers['cf-access-authenticated-user-email'];
  const rawStr = Array.isArray(raw) ? String(raw[0] ?? '') : raw == null ? '' : String(raw);
  const headerEmail = normalizeEmail(rawStr);
  if (headerEmail) {
    return headerEmail.includes('@') ? headerEmail : null;
  }

  const host = String(headers.host ?? '').toLowerCase();
  const hostname = host.split(':')[0].replace(/^\[|\]$/g, '');
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') {
    return ADMIN_EMAIL;
  }
  return null;
}
