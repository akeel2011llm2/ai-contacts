import { useState, type ReactNode } from 'react';
import { api, type ContactWithNotes, type Note } from '../lib/api';
import { contactLabel, toast } from '../lib/ui';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

interface Props {
  contact: ContactWithNotes;
  onChange: () => void;
  onDelete: () => void;
  showBack?: boolean;
  onBack?: () => void;
}

export function ContactDetail({ contact, onChange, onDelete, showBack = false, onBack }: Props) {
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
      toast('Note added');
      onChange();
    } catch (e) {
      setNoteError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const deleteNote = async (id: number) => {
    if (!confirm('Delete this note?')) return;
    try {
      await api.deleteNote(id);
      toast('Note deleted');
      onChange();
    } catch (e) {
      setNoteError((e as Error).message);
    }
  };

  const pushToGoogle = async () => {
    if (!confirm('Push all notes to Google Contacts (biography field)?')) return;
    setBusy(true);
    setNoteError(null);
    try {
      await api.pushNotes(contact.g_id);
      toast('Notes pushed to Google');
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
      toast('vCard downloaded');
    } catch (e) {
      setNoteError((e as Error).message);
    }
  };

  const orgs = contact.orgs.filter(
    (o, i, all) =>
      all.findIndex((x) => x.name === o.name && (x.title ?? '') === (o.title ?? '')) === i,
  );
  const org = orgs[0];
  const title = contactLabel(contact);

  return (
    <>
      <div className="page-head is-fresh">
        {showBack && (
          <button type="button" className="btn-ghost btn-sm" onClick={onBack} style={{ marginBlockEnd: 10 }}>
            <Icon name="back" /> All contacts
          </button>
        )}
        <div className="contact-hero" data-contact-name={title}>
          <Avatar name={title} photo={contact.photo_url} size={58} active />
          <div className="contact-hero__meta">
            <h1 className="page-title">{title}</h1>
            {org?.name && (
              <p className="page-sub">
                {org.title ? `${org.title}, ` : ''}{org.name}
              </p>
            )}
            <div className="contact-actions">
              {contact.phones[0] && (
                <a className="btn-ghost" href={`tel:${contact.phones[0].value}`}>
                  <Icon name="phone" /> Call
                </a>
              )}
              {contact.phones[0] && (
                <a className="btn-ghost" href={`sms:${contact.phones[0].value}`}>
                  <Icon name="msg" /> Message
                </a>
              )}
              {contact.emails[0] && (
                <a className="btn-ghost" href={`mailto:${contact.emails[0].value}`}>
                  <Icon name="mail" /> Email
                </a>
              )}
              <button type="button" className="btn-ghost" onClick={exportVCard} title="Export vCard">
                <Icon name="download" /> vCard
              </button>
              <button
                type="button"
                className="btn-ghost btn-ghost--danger"
                onClick={onDelete}
                title="Delete this contact"
              >
                <Icon name="trash" /> Delete
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="sheet-stack">
        <section className="card card-pad">
          <div className="section-head">
            <h2 className="section-title">Contact details</h2>
            <span className="muted" style={{ fontSize: 10.5 }}>
              {contact.phones.length + contact.emails.length + orgs.length} saved
            </span>
          </div>
          <div className="detail-grid" data-contact-name={title}>
            <FieldRow
              label="Phone"
              items={contact.phones}
              copyValue={(p) => p.value}
              render={(p) => (
                <>
                  <a href={`tel:${p.value}`}>{p.value}</a>
                  {p.type && <span className="field-type">{p.type}</span>}
                </>
              )}
              empty="No phone number"
            />
            <FieldRow
              label="Email"
              items={contact.emails}
              copyValue={(e) => e.value}
              render={(e) => (
                <>
                  <a href={`mailto:${e.value}`}>{e.value}</a>
                  {e.type && <span className="field-type">{e.type}</span>}
                </>
              )}
              empty="No email address"
            />
            <FieldRow
              label="Company"
              items={orgs}
              render={(o) => <span>{[o.name, o.title].filter(Boolean).join(' · ')}</span>}
              empty="No company"
            />
            <FieldRow
              label="Birthday"
              items={contact.birthday ? [{ value: contact.birthday }] : []}
              render={(b) => <span>{b.value}</span>}
              empty="No birthday"
            />
          </div>
        </section>

        {contact.biography && (
          <section className="card card-pad bio-card">
            <span className="eyebrow">Notes in Google Contacts</span>
            <p className="bio-text">{contact.biography}</p>
          </section>
        )}

        <section className="card card-pad">
          <div className="section-head">
            <h2 className="section-title">Notes</h2>
            {contact.notes.length > 0 && (
              <button
                type="button"
                onClick={pushToGoogle}
                disabled={busy}
                className="btn-ghost btn-sm"
              >
                <Icon name="download" /> Push all to Google
              </button>
            )}
          </div>
          <p className="ai-hint" style={{ marginTop: 4 }}>
            Notes are stored privately and searched by AI. Push them to Google to keep them on your phone.
          </p>

          <div className="note-compose">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') void addNote();
              }}
              rows={3}
              placeholder="Add a note… (Ctrl+Enter to save)"
              className="field"
              aria-label="New note"
            />
            <div className="note-compose__foot">
              {noteError ? (
                <span style={{ fontSize: 11.5, color: 'var(--warn-ink)' }}>{noteError}</span>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>Private to your account</span>
              )}
              <button
                type="button"
                onClick={addNote}
                disabled={busy || !draft.trim()}
                className="btn-pop btn-sm"
              >
                <Icon name="plus" /> Add note
              </button>
            </div>
          </div>

          <div className="note-list">
            {contact.notes.length === 0 && (
              <p className="empty-note">
                No notes yet. Write the first one — notes are searchable by AI and can be pushed to Google.
              </p>
            )}
            {contact.notes.map((n) => (
              <NoteCard key={n.id} note={n} onDelete={() => void deleteNote(n.id)} />
            ))}
          </div>
        </section>
      </div>
    </>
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
    void navigator.clipboard
      .writeText(text)
      .then(() => toast('Copied'))
      .catch(() => {});
    setCopied(text);
    window.setTimeout(() => setCopied((c) => (c === text ? null : c)), 1500);
  };

  return (
    <div>
      <h3 className="field-label">{label}</h3>
      <div className="field-values">
        {items.length === 0 && <span className="field-row field-empty">{empty}</span>}
        {items.map((item, i) => {
          const value = copyValue ? copyValue(item) : null;
          return (
            <div key={i} className="field-row">
              <span>{render(item)}</span>
              {value && (
                <button type="button" onClick={() => copy(value)} title="Copy" className="copy-btn">
                  <Icon name={copied === value ? 'check' : 'copy'} />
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
    <div className="note-card">
      <p className="note-card__body">{note.body}</p>
      <div className="note-card__meta">
        <span>{new Date(note.created_at).toLocaleDateString()}</span>
        {note.tags.map((t) => (
          <span key={t} className="tag tag--sky tag--sm">#{t}</span>
        ))}
        {note.pushed_to_google === 1 && (
          <span className="tag tag--mint tag--sm">In Google</span>
        )}
        <button type="button" onClick={onDelete} className="note-delete">delete</button>
      </div>
    </div>
  );
}
