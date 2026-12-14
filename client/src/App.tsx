import { useCallback, useEffect, useState } from 'react';
import { api, type AuthStatus, type Contact, type ContactWithNotes, type LookupResult } from './lib/api';
import { TopBar } from './components/TopBar';
import { ContactList } from './components/ContactList';
import { ContactDetail } from './components/ContactDetail';
import { Duplicates } from './components/Duplicates';
import { AiPanel } from './components/AiPanel';

export function App() {
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [tab, setTab] = useState<'contacts' | 'duplicates' | 'ai'>('contacts');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ContactWithNotes | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lookup, setLookup] = useState<LookupResult | null>(null);

  const refreshAuth = useCallback(() => api.authStatus().then(setAuth).catch(() => {}), []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const loadContacts = useCallback(async (q: string) => {
    try {
      const res = await api.listContacts(q, 200, 0);
      setContacts(res.contacts);
      setTotal(res.total);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => loadContacts(query), 250);
    return () => clearTimeout(t);
  }, [query, loadContacts]);

  // Reverse number lookup: when the query looks like a phone number, find its owner(s).
  const numberLike = query.replace(/\D+/g, '').length >= 5;
  useEffect(() => {
    if (!numberLike) {
      setLookup(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      api
        .lookupNumber(query.trim())
        .then((res) => {
          if (!cancelled) setLookup(res);
        })
        .catch(() => {
          if (!cancelled) setLookup(null);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, numberLike]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      const res = await api.sync();
      setLastSyncAt(res.syncedAt);
      await loadContacts(query);
      await refreshAuth();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  const openContact = async (gId: string) => {
    try {
      const c = await api.getContact(gId);
      setSelected(c);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const notesChanged = () => {
    if (selected) void openContact(selected.g_id);
  };

  const connected = auth?.connected ?? false;

  return (
    <div className="flex h-full flex-col">
      <TopBar
        auth={auth}
        connected={connected}
        lastSyncAt={lastSyncAt}
        syncing={syncing}
        total={total}
        onSync={handleSync}
        onRefreshAuth={refreshAuth}
      />

      {error && (
        <div className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
          <button
            className="ml-3 text-red-500 underline hover:text-red-700"
            onClick={() => setError(null)}
          >
            dismiss
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-0 p-4">
        <div className="flex w-[380px] shrink-0 flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
          <div className="flex border-b border-stone-200 p-1">
            <button
              onClick={() => setTab('contacts')}
              className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === 'contacts' ? 'bg-indigo-600 text-white' : 'text-stone-500 hover:bg-stone-100'
              }`}
            >
              Contacts
            </button>
            <button
              onClick={() => setTab('duplicates')}
              className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === 'duplicates' ? 'bg-indigo-600 text-white' : 'text-stone-500 hover:bg-stone-100'
              }`}
            >
              Duplicates
            </button>
            <button
              onClick={() => setTab('ai')}
              className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === 'ai' ? 'bg-indigo-600 text-white' : 'text-stone-500 hover:bg-stone-100'
              }`}
            >
              Ask AI
            </button>
          </div>

          {tab === 'ai' ? (
            <AiPanel onOpenContact={(gId) => openContact(gId)} selectedId={selected?.g_id ?? null} />
          ) : tab === 'duplicates' ? (
            <Duplicates onOpenContact={(gId) => openContact(gId)} selectedId={selected?.g_id ?? null} />
          ) : (
          <>
          <div className="border-b border-stone-200 p-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, phone, email, notes…"
              className="w-full rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
            />
            <p className="mt-2 px-1 text-xs text-stone-400">
              {total} contact{total === 1 ? '' : 's'}
            </p>
          </div>
          {numberLike && lookup ? (
            <>
              <div className="border-b border-stone-200 px-3 py-2">
                <p className="text-xs font-semibold text-indigo-600">📞 Reverse lookup</p>
                <p className="text-xs text-stone-400">
                  {lookup.matches.length} match{lookup.matches.length === 1 ? '' : 'es'} for
                  “{query.replace(/\D+/g, '')}”
                </p>
              </div>
              <ContactList
                contacts={lookup.matches}
                selectedId={selected?.g_id}
                onSelect={(gId) => openContact(gId)}
                empty={
                  <EmptyHint
                    title="No match"
                    body={`No contact has a number matching “${query.trim()}”. Try more digits.`}
                  />
                }
              />
            </>
          ) : (
          <ContactList
            contacts={contacts}
            selectedId={selected?.g_id}
            onSelect={(gId) => openContact(gId)}
            empty={
              !connected ? (
                <EmptyHint
                  title="Not connected"
                  body="Connect your Google account above to pull your mobile contacts."
                />
              ) : total === 0 ? (
                <EmptyHint
                  title="No contacts yet"
                  body="Click “Sync contacts” to import from Google Contacts."
                />
              ) : (
                <EmptyHint title="No matches" body={`Nothing found for “${query}”.`} />
              )
            }
          />
          )}
          </>
          )}
        </div>

        <div className="ml-4 min-w-0 flex-1 overflow-y-auto rounded-xl border border-stone-200 bg-white shadow-sm">
          {selected ? (
            <ContactDetail key={selected.g_id} contact={selected} onChange={notesChanged} />
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center">
              <div>
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-2xl">
                  👤
                </div>
                <h2 className="text-lg font-semibold text-stone-700">Pick a contact</h2>
                <p className="mt-1 max-w-xs text-sm text-stone-500">
                  Select someone from the list to see their details and notes — or use the
                  “Ask AI” tab for semantic search over everything.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyHint({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 p-6 text-center">
      <p className="text-sm font-medium text-stone-600">{title}</p>
      <p className="text-xs text-stone-400">{body}</p>
    </div>
  );
}
