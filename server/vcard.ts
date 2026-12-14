import type { StoredContact } from './db/contacts.js';

function escape(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** RFC 2426 line folding: max 75 octets, continuation lines start with a space. */
function fold(line: string): string {
  if (line.length <= 74) return line;
  const parts = [line.slice(0, 74)];
  let rest = line.slice(74);
  while (rest.length > 73) {
    parts.push(' ' + rest.slice(0, 73));
    rest = rest.slice(73);
  }
  if (rest) parts.push(' ' + rest);
  return parts.join('\r\n');
}

const TEL_TYPE: Record<string, string> = { mobile: 'CELL', main: 'CELL', home: 'HOME', work: 'WORK' };
const EMAIL_TYPE: Record<string, string> = { work: 'WORK', home: 'HOME' };

export function toVCard(c: StoredContact): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];

  const name = (c.name ?? '').trim();
  if (name) {
    lines.push(`FN:${escape(name)}`);
    const parts = name.split(/\s+/);
    const last = parts.length > 1 ? parts[parts.length - 1] : '';
    const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : name;
    lines.push(`N:${escape(last)};${escape(first)};;;`);
  }
  if (c.orgs[0]?.name) lines.push(`ORG:${escape(c.orgs[0].name)}`);
  if (c.orgs[0]?.title) lines.push(`TITLE:${escape(c.orgs[0].title)}`);

  for (const p of c.phones) {
    const type = TEL_TYPE[(p.type ?? '').toLowerCase()] ?? 'CELL';
    lines.push(`TEL;TYPE=${type}:${escape(p.value)}`);
  }
  for (const e of c.emails) {
    const type = EMAIL_TYPE[(e.type ?? '').toLowerCase()] ?? 'INTERNET';
    lines.push(`EMAIL;TYPE=${type}:${escape(e.value)}`);
  }

  const b = (c.birthday ?? '').trim();
  if (/^\d{4}$/.test(b) || /^\d{8}$/.test(b) || /^\d{4}-\d{2}-\d{2}/.test(b)) {
    lines.push(`BDAY:${b.slice(0, 10)}`);
  }
  if (c.biography) lines.push(`NOTE:${escape(c.biography)}`);

  lines.push(`REV:${new Date().toISOString()}`);
  lines.push('END:VCARD');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function toVCards(contacts: StoredContact[]): string {
  return contacts.map(toVCard).join('');
}
