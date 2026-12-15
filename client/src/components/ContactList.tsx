import type { ReactNode } from 'react';
import type { Contact } from '../lib/api';
import { Avatar } from './Avatar';

interface Props {
  contacts: Contact[];
  selectedId?: string;
  onSelect: (gId: string) => void;
  empty: ReactNode;
}

export function ContactList({ contacts, selectedId, onSelect, empty }: Props) {
  if (contacts.length === 0) return <>{empty}</>;

  return (
    <>
      {contacts.map((c) => {
        const active = c.g_id === selectedId;
        const primary = c.phones[0]?.value ?? c.emails[0]?.value ?? '';
        const sub = c.orgs[0]?.name || primary || c.emails[0]?.value || '—';
        return (
          <button
            key={c.g_id}
            type="button"
            onClick={() => onSelect(c.g_id)}
            className={`contact-item ${active ? 'is-active' : ''}`}
            aria-pressed={active}
            title={c.name ?? '(unnamed)'}
          >
            <Avatar name={c.name} photo={c.photo_url} size={32} active={active} />
            <span className="contact-item__body">
              <span className="contact-item__name" style={{ display: 'block' }}>{c.name ?? '(unnamed)'}</span>
              <span className="contact-item__sub" style={{ display: 'block' }}>{sub}</span>
            </span>
          </button>
        );
      })}
    </>
  );
}
