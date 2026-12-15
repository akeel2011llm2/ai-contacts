import ExcelJS from 'exceljs';
import type { StoredContact } from './db/contacts.js';
import type { Note } from './db/notes.js';

export interface XlsxMeta {
  /** Search question or phrase that produced this list. */
  query?: string;
  /** Where the contacts came from. */
  source: 'all' | 'ai-results';
}

function notesFor(contact: StoredContact, notesByContact: Map<string, Note[]>): string {
  const personal = notesByContact.get(contact.g_id) ?? [];
  return personal.map((n) => n.body).join('\n\n');
}

function phoneCells(contact: StoredContact, count: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    out[`phone${i + 1}`] = contact.phones[i]?.value ?? '';
  }
  return out;
}

function emailCells(contact: StoredContact, count: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    out[`email${i + 1}`] = contact.emails[i]?.value ?? '';
  }
  return out;
}

export async function contactsToXlsx(
  contacts: StoredContact[],
  notes: Note[],
  meta: XlsxMeta,
): Promise<Buffer> {
  const notesByContact = new Map<string, Note[]>();
  for (const note of notes) {
    const list = notesByContact.get(note.g_id);
    if (list) list.push(note);
    else notesByContact.set(note.g_id, [note]);
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'AI Contacts';
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheet = workbook.addWorksheet('Contacts', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  // Size the phone/email columns to the data, so nothing is silently dropped.
  const phoneCount = Math.max(1, ...contacts.map((c) => c.phones.length));
  const emailCount = Math.max(1, ...contacts.map((c) => c.emails.length));

  const columns: Partial<ExcelJS.Column>[] = [
    { header: 'Name', key: 'name', width: 30 },
    ...Array.from({ length: phoneCount }, (_, i) => ({
      header: `Phone ${i + 1}`,
      key: `phone${i + 1}`,
      width: 18,
    })),
    ...Array.from({ length: emailCount }, (_, i) => ({
      header: `Email ${i + 1}`,
      key: `email${i + 1}`,
      width: 30,
    })),
    { header: 'Company', key: 'company', width: 26 },
    { header: 'Job title', key: 'title', width: 22 },
    { header: 'Birthday', key: 'birthday', width: 14 },
    { header: 'Google notes', key: 'googleNotes', width: 42 },
    { header: 'Personal notes', key: 'personalNotes', width: 48 },
  ];
  sheet.columns = columns;

  for (const contact of contacts) {
    const org = contact.orgs[0];
    sheet.addRow({
      name: contact.name ?? '',
      ...phoneCells(contact, phoneCount),
      ...emailCells(contact, emailCount),
      company: org?.name ?? '',
      title: org?.title ?? '',
      birthday: contact.birthday ?? '',
      googleNotes: contact.biography ?? '',
      personalNotes: notesFor(contact, notesByContact),
    });
  }

  const header = sheet.getRow(1);
  header.height = 24;
  header.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  header.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1C1A17' },
  };
  header.alignment = { vertical: 'middle', horizontal: 'left' };

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, contacts.length + 1), column: columns.length },
  };

  for (let row = 2; row <= contacts.length + 1; row++) {
    sheet.getRow(row).alignment = { vertical: 'top', wrapText: true };
  }

  // Keep long notes readable without making every row enormous.
  sheet.getColumn('googleNotes').alignment = { vertical: 'top', wrapText: true };
  sheet.getColumn('personalNotes').alignment = { vertical: 'top', wrapText: true };

  const info = workbook.addWorksheet('Export info');
  info.columns = [
    { header: 'Item', key: 'item', width: 22 },
    { header: 'Value', key: 'value', width: 56 },
  ];
  info.addRows([
    { item: 'Exported', value: new Date().toLocaleString() },
    { item: 'Source', value: meta.source === 'ai-results' ? 'Ask AI results' : 'All contacts' },
    { item: 'Contacts', value: contacts.length },
    ...(meta.query ? [{ item: 'Query', value: meta.query }] : []),
    { item: 'Account', value: 'Private AI Contacts workspace' },
  ]);
  info.getRow(1).font = { bold: true };
  info.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF3ECE2' },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function xlsxFilename(meta: XlsxMeta): string {
  const stamp = new Date().toISOString().slice(0, 10);
  return meta.source === 'ai-results'
    ? `ai-contacts-results-${stamp}.xlsx`
    : `ai-contacts-all-${stamp}.xlsx`;
}
