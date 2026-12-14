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
    <ul className="flex-1 divide-y divide-stone-100 overflow-y-auto">
      {contacts.map((c) => {
        const active = c.g_id === selectedId;
        const primary = c.phones[0]?.value ?? c.emails[0]?.value ?? '';
        return (
          <li key={c.g_id}>
            <button
              onClick={() => onSelect(c.g_id)}
              className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${
                active ? 'bg-indigo-50' : 'hover:bg-stone-50'
              }`}
            >
              <Avatar name={c.name} photo={c.photo_url} size={36} active={active} />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm ${active ? 'font-semibold text-indigo-900' : 'font-medium text-stone-800'}`}>
                  {c.name ?? '(unnamed)'}
                </p>
                <p className="truncate text-xs text-stone-400">
                  {c.orgs[0]?.name || primary || c.emails[0]?.value || '—'}
                </p>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

