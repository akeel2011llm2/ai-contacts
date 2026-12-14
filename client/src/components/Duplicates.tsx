import { useEffect, useState } from 'react';
import { api, type DuplicatesResponse } from '../lib/api';
import { Avatar } from './Avatar';

interface Props {
  onOpenContact: (gId: string) => void;
  selectedId: string | null;
}

export function Duplicates({ onOpenContact, selectedId }: Props) {
  const [data, setData] = useState<DuplicatesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .duplicates()
      .then(setData)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="p-4 text-sm text-stone-400">Scanning contacts…</p>;
  if (error) return <p className="p-4 text-sm text-red-600">{error}</p>;
  if (!data) return null;

  if (data.groups.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-1 p-6 text-center">
        <p className="text-sm font-medium text-stone-600">No duplicates found</p>
        <p className="px-4 text-xs text-stone-400">
          Contacts that share a phone number (last 6 digits) or an email address are grouped here.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <p className="border-b border-stone-200 px-3 py-2 text-xs text-stone-400">
        {data.groupCount} group{data.groupCount === 1 ? '' : 's'} · {data.contactCount} contacts
      </p>
      <ul className="divide-y divide-stone-100">
        {data.groups.map((g) => (
          <li key={g.key} className="px-3 py-2">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-amber-600">
              {g.kind === 'phone' ? '📞 same number' : '✉️ same email'}
            </p>
            <div className="flex flex-col gap-0.5">
              {g.members.map((m) => {
                const shared = g.kind === 'phone' ? m.phones[0] : m.emails[0];
                const active = m.contact.g_id === selectedId;
                return (
                  <button
                    key={m.contact.g_id}
                    onClick={() => onOpenContact(m.contact.g_id)}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition ${
                      active ? 'bg-indigo-50' : 'hover:bg-stone-50'
                    }`}
                  >
                    <Avatar name={m.contact.name} photo={m.contact.photo_url} size={24} />
                    <span className={`min-w-0 flex-1 truncate text-sm ${active ? 'font-semibold text-indigo-900' : 'text-stone-800'}`}>
                      {m.contact.name ?? '(unnamed)'}
                    </span>
                    {shared && <span className="shrink-0 truncate text-xs text-stone-400">{shared}</span>}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
