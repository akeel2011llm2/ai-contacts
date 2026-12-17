import { parsePhoneNumber } from 'awesome-phonenumber';

export interface ParsedPhone {
  e164: string;
  /** National significant number, e.g. 9876543210 for +91 98765 43210. */
  significant: string;
  /** ISO-3166 alpha-2 region, e.g. IN. */
  regionCode: string;
  /** International dialing code without +, e.g. 91. */
  countryCode: number;
}

export function defaultCountryCode(): string {
  return (process.env.CALLERID_COUNTRY_CODE || process.env.TRUECALLER_COUNTRY_CODE || 'IN')
    .trim()
    .toUpperCase();
}

/** Parse a phone number that may or may not include its +country code. */
export function parsePhone(raw: string, defaultRegion = defaultCountryCode()): ParsedPhone | null {
  const input = (raw || '').trim();
  if (!input) return null;
  try {
    const region = /^[A-Za-z]{2}$/.test(defaultRegion) ? defaultRegion.toUpperCase() : 'IN';
    const pn = parsePhoneNumber(input, { regionCode: region });
    if (!pn.valid || !pn.number) return null;
    return {
      e164: pn.number.e164,
      significant: pn.number.significant,
      regionCode: pn.regionCode,
      countryCode: pn.countryCode,
    };
  } catch {
    return null;
  }
}

export function digitsOnly(raw: string): string {
  return (raw || '').replace(/\D+/g, '');
}
