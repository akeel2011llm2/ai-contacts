import { useState, type ReactNode } from 'react';
import { api, type ContactWithNotes, type Note } from '../lib/api';

interface Props {
  contact: ContactWithNotes;
  onChange: () => void;
}

export function ContactDetail({ contact, onChange }: Props) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const addNote = async () => {
    if (!draft.trim()) return;
    setBusy(true);
    setNoteError(null);
    try {
      await api.createNote(contact.g_id, draft);
      setDraft('');
      onChange();
    } catch (e) {
      setNoteError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const deleteNote = async (id: number) => {
    if (!confirm('Delete this note?')) return;
    await api.deleteNote(id);
    onChange();
  };

  const pushToGoogle = async () => {
    if (!confirm('Push all notes to Google Contacts (biography field)?')) return;
    setBusy(true);
    setNoteError(null);
    try {
      await api.pushNotes(contact.g_id);
      onChange();
    } catch (e) {
      setNoteError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const exportVCard = async () => {
    try {
      await api.exportVCard(contact.g_id);
    } catch (e) {
      setNoteError((e as Error).message);
    }
  };

  return (
    <div className="p-6">
      <ContactHeader contact={contact} onExport={exportVCard} />

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FieldRow label="Phone" items={contact.phones} copyValue={(p) => p.value} render={(p) => (
          <a key={p.value} href={`tel:${p.value}`} className="hover:underline">
            {p.value}
          </a>
        )} empty="—" />
        <FieldRow label="Email" items={contact.emails} copyValue={(e) => e.value} render={(e) => (
          <a key={e.value} href={`mailto:${e.value}`} className="hover:underline">
            {e.value}
          </a>
        )} empty="—" />
        <FieldRow
          label="Company"
          items={contact.orgs}
          render={(o) => <span key={o.name}>{[o.name, o.title].filter(Boolean).join(' · ')}</span>}
          empty="—"
        />
        <FieldRow
          label="Birthday"
          items={contact.birthday ? [{ value: contact.birthday }] : []}
          render={(b) => <span key={b.value}>{b.value}</span>}
          empty="—"
        />
      </div>

      {contact.biography && (
        <div className="mt-6 rounded-lg border border-stone-200 bg-stone-50 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-400">
            Notes in Google Contacts
          </h3>
          <p className="mt-1 whitespace-pre-wrap text-sm text-stone-600">{contact.biography}</p>
        </div>
      )}

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Notes</h2>
          {contact.notes.length > 0 && (
            <button
              onClick={pushToGoogle}
              disabled={busy}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
            >
              Push all to Google
            </button>
          )}
        </div>

        <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') void addNote();
            }}
            rows={3}
            placeholder="Add a note… (Ctrl+Enter to save)"
            className="w-full resize-y rounded-md border border-stone-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
          />
          <div className="mt-2 flex items-center justify-between">
            {noteError ? (
              <span className="text-xs text-red-600">{noteError}</span>
            ) : (
              <span className="text-xs text-stone-400">Stored locally on this machine</span>
            )}
            <button
              onClick={addNote}
              disabled={busy || !draft.trim()}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-40"
            >
              Add note
            </button>
          </div>
        </div>

        <ul className="mt-3 space-y-2">
          {contact.notes.length === 0 && (
            <li className="rounded-lg border border-dashed border-stone-300 p-4 text-center text-sm text-stone-400">
              No notes yet. Write the first one — notes are searchable by the AI and can be
              pushed to Google.
            </li>
          )}
          {contact.notes.map((n) => (
            <NoteCard key={n.id} note={n} onDelete={() => deleteNote(n.id)} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function ContactHeader({ contact, onExport }: { contact: ContactWithNotes; onExport: () => void }) {
  const actions = [
    contact.phones[0] ? { label: 'Call', href: `tel:${contact.phones[0].value}`, icon: '📞' } : null,
    contact.phones[0] ? { label: 'Message', href: `sms:${contact.phones[0].value}`, icon: '💬' } : null,
    contact.emails[0] ? { label: 'Email', href: `mailto:${contact.emails[0].value}`, icon: '✉️' } : null,
  ].filter(Boolean) as { label: string; href: string; icon: string }[];

  return (
    <div className="flex items-start gap-4">
      {contact.photo_url ? (
        <img src={contact.photo_url} alt="" className="h-16 w-16 rounded-2xl object-cover shadow-sm" />
      ) : (
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-100 text-xl font-bold text-indigo-700">
          {(contact.name ?? '?')
            .split(/\s+/)
            .map((w) => w[0])
            .slice(0, 2)
            .join('')
            .toUpperCase()}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-bold">{contact.name ?? '(unnamed)'}</h1>
        {contact.orgs[0]?.name && (
          <p className="text-sm text-stone-500">
            {contact.orgs[0].title ? `${contact.orgs[0].title}, ` : ''}
            {contact.orgs[0].name}
          </p>
        )}
      </div>
      <div className="flex gap-2">
        {actions.map((a) => (
          <a
            key={a.label}
            href={a.href}
            title={a.label}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-base transition hover:bg-stone-50"
          >
            {a.icon}
          </a>
        ))}
        <button
          onClick={onExport}
          title="Export vCard"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-base transition hover:bg-stone-50"
        >
          ⬇
        </button>
      </div>
    </div>
  );
}

function FieldRow<T>({
  label,
  items,
  render,
  empty,
  copyValue,
}: {
  label: string;
  items: T[];
  render: (item: T) => ReactNode;
  empty: string;
  copyValue?: (item: T) => string;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (text: string) => {
    void navigator.clipboard.writeText(text).catch(() => {});
    setCopied(text);
    window.setTimeout(() => setCopied((c) => (c === text ? null : c)), 1500);
  };

  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-400">{label}</h3>
      <div className="mt-1 space-y-0.5">
        {items.length === 0 && <span className="text-sm text-stone-400">{empty}</span>}
        {items.map((item, i) => {
          const value = copyValue ? copyValue(item) : null;
          return (
            <div key={i} className="flex items-center gap-1 text-sm text-stone-700">
              <span className="min-w-0 flex-1">{render(item)}</span>
              {value && (
                <button
                  onClick={() => copy(value)}
                  title="Copy"
                  className="shrink-0 rounded px-1 text-xs text-stone-300 transition hover:bg-stone-100 hover:text-stone-600"
                >
                  {copied === value ? '✓' : '⧉'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NoteCard({ note, onDelete }: { note: Note; onDelete: () => void }) {
  return (
    <li className="group rounded-lg border border-stone-200 bg-white p-3 transition hover:border-stone-300">
      <p className="whitespace-pre-wrap text-sm text-stone-700">{note.body}</p>
      <div className="mt-2 flex items-center gap-3 text-xs text-stone-400">
        <span>{new Date(note.created_at).toLocaleDateString()}</span>
        {note.tags.map((t) => (
          <span key={t} className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-500">
            #{t}
          </span>
        ))}
        {note.pushed_to_google === 1 && (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-600">in Google</span>
        )}
        <button
          onClick={onDelete}
          className="ml-auto text-stone-300 opacity-0 transition group-hover:opacity-100 hover:text-red-500"
        >
          delete
        </button>
      </div>
    </li>
  );
}
