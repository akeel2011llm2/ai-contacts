import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  api,
  type AiStatusPayload,
  type AuthStatus,
  type Contact,
  type ContactWithNotes,
  type LookupResult,
  type MePayload,
} from './lib/api';
import { toast, useLayoutMode, type Tab } from './lib/ui';
import { TopBar } from './components/TopBar';
import { ContactList } from './components/ContactList';
import { ContactDetail } from './components/ContactDetail';
import { Duplicates } from './components/Duplicates';
import { AiPanel } from './components/AiPanel';
import { AccountMenu } from './components/AccountMenu';
import {
  DeniedAccessScreen,
  PendingApprovalScreen,
  RequestAccessScreen,
} from './components/AccessScreens';
import { Onboarding } from './components/Onboarding';
import { AdminUsers } from './components/AdminUsers';
import { Icon } from './components/Icon';

export function App() {
  const layout = useLayoutMode();
  const isDesktop = layout === 'desktop';

  const [me, setMe] = useState<MePayload | null>(null);
  const [meError, setMeError] = useState<string | null>(null);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [ai, setAi] = useState<AiStatusPayload | null>(null);
  const [tab, setTab] = useState<Tab>(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('tab');
    return fromUrl === 'ai' || fromUrl === 'duplicates' ? fromUrl : 'contacts';
  });
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ContactWithNotes | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const connectPoll = useRef<number | null>(null);

  const refreshMe = useCallback(async () => {
    try {
      const res = await api.me();
      setMe(res);
      setMeError(null);
      return res;
    } catch (e) {
      setMeError((e as Error).message);
      return null;
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const refreshAuth = useCallback(() => api.authStatus().then(setAuth).catch(() => {}), []);

  const refreshPending = useCallback(async () => {
    try {
      const res = await api.adminUsers();
      setPendingCount(res.pendingCount);
    } catch {
      /* non-admin or offline */
    }
  }, []);

  const refreshSyncStatus = useCallback(async () => {
    try {
      const s = await api.syncStatus();
      setLastSyncAt(s.lastSyncAt);
      setTotal(s.contactCount);
    } catch {
      /* ignore */
    }
  }, []);

  const refreshAi = useCallback(async () => {
    try {
      setAi(await api.aiStatus());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    return () => {
      if (connectPoll.current) window.clearInterval(connectPoll.current);
    };
  }, []);

  const approved = me?.status === 'approved';
  const isAdmin = Boolean(me?.isAdmin);

  // After approval, load identity, sync state, AI index status and setup progress.
  useEffect(() => {
    if (!approved || !me) return;
    let cancelled = false;
    (async () => {
      await Promise.all([refreshAuth(), refreshSyncStatus(), refreshAi()]);
      if (isAdmin) void refreshPending();
      if (cancelled) return;
      const onboardKey = `ai-contacts:onboarded:${me.email.toLowerCase()}`;
      let skipped = false;
      try {
        skipped = localStorage.getItem(onboardKey) === '1';
      } catch {
        /* ignore */
      }
      try {
        const [a, s] = await Promise.all([api.authStatus(), api.syncStatus()]);
        if (cancelled) return;
        const isFreshUser = !a.connected && s.contactCount === 0 && !s.lastSyncAt;
        setShowOnboarding(isFreshUser && !skipped);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [approved, me, isAdmin, refreshAuth, refreshSyncStatus, refreshAi, refreshPending]);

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
    if (!approved) return;
    const t = setTimeout(() => loadContacts(query), 250);
    return () => clearTimeout(t);
  }, [query, loadContacts, approved]);

  // While the AI index is being built (after a sync/embed) keep the progress fresh.
  useEffect(() => {
    if (!approved || !ai || ai.totalContacts === 0 || ai.embedded >= ai.totalContacts) return;
    const t = window.setInterval(() => {
      void refreshAi();
      void refreshSyncStatus();
    }, 6000);
    return () => window.clearInterval(t);
  }, [approved, ai, refreshAi, refreshSyncStatus]);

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

  const scrollTop = () => {
    window.requestAnimationFrame(() => {
      document.querySelector('.app__body')?.scrollTo({ top: 0 });
      document.querySelector('.sheet')?.scrollTo({ top: 0 });
    });
  };

  const handleGoTab = (next: Tab) => {
    setTab(next);
    try {
      const url = new URL(window.location.href);
      if (next === 'contacts') url.searchParams.delete('tab');
      else url.searchParams.set('tab', next);
      window.history.replaceState(null, '', url.toString());
    } catch {
      /* ignore */
    }
    scrollTop();
  };

  const handleQueryChange = (value: string) => {
    setQuery(value);
    if (tab !== 'contacts') setTab('contacts');
  };

  const openContact = async (gId: string) => {
    try {
      const c = await api.getContact(gId);
      setSelected(c);
      setTab('contacts');
      scrollTop();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const deselect = () => {
    setSelected(null);
    scrollTop();
  };

  const notesChanged = () => {
    if (selected) void openContact(selected.g_id);
  };

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      const res = await api.sync();
      setLastSyncAt(res.syncedAt);
      await loadContacts(query);
      await refreshAuth();
      await refreshSyncStatus();
      await refreshAi();
      toast(`Synced ${res.imported} contact${res.imported === 1 ? '' : 's'}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  const handleConnect = async () => {
    if (!auth?.configured) {
      toast('Google sign-in is not configured on the server yet');
      return;
    }
    try {
      const { url } = await api.authUrl();
      const w = window.open(url, 'google_oauth', 'width=620,height=720');
      if (!w) {
        toast('Popup blocked — allow popups for this site and try again');
        return;
      }
      const started = Date.now();
      if (connectPoll.current) window.clearInterval(connectPoll.current);
      connectPoll.current = window.setInterval(async () => {
        try {
          const a = await api.authStatus();
          if (a.connected) {
            if (connectPoll.current) window.clearInterval(connectPoll.current);
            connectPoll.current = null;
            setAuth(a);
            await Promise.all([refreshSyncStatus(), refreshAi()]);
            toast('Google connected — click Sync');
          } else if (Date.now() - started > 90000) {
            if (connectPoll.current) window.clearInterval(connectPoll.current);
            connectPoll.current = null;
          }
        } catch {
          /* keep polling until timeout */
        }
      }, 2000);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm('Disconnect Google? Your synced contacts and notes stay on the server.')) return;
    try {
      await api.disconnect();
      await refreshAuth();
      toast('Google disconnected');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const handleExportAll = async () => {
    try {
      await api.exportVCard();
      toast('Contacts exported as vCard');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const handleExportExcel = async () => {
    try {
      await api.exportContactsXlsx();
      toast('All contacts exported to Excel');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const connected = auth?.connected ?? false;

  // ── Gate screens ───────────────────────────────────────────────────────────
  if (!me) {
    return (
      <div className="screen-scroll">
        <div className="auth-wrap">
          <div className="card auth-card" style={{ textAlign: 'center' }}>
            {meError ? (
              <>
                <span className="tag tag--peach" style={{ marginBottom: 10 }}><Icon name="alert" /> Sign-in check failed</span>
                <h1 className="auth-title">Could not verify your sign-in</h1>
                <p className="auth-text">{meError}</p>
                <div className="auth-actions">
                  <button
                    type="button"
                    className="btn-pop"
                    onClick={() => {
                      setMeError(null);
                      void refreshMe();
                    }}
                  >
                    Try again
                  </button>
                </div>
              </>
            ) : (
              <p className="auth-text" style={{ marginTop: 0 }}>Checking your access…</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (me.status === 'none') {
    return (
      <RequestAccessScreen
        me={me}
        onRequested={async () => {
          await refreshMe();
        }}
      />
    );
  }
  if (me.status === 'pending') {
    return (
      <PendingApprovalScreen
        me={me}
        onRefresh={async () => {
          await refreshMe();
        }}
      />
    );
  }
  if (me.status === 'denied') {
    return <DeniedAccessScreen me={me} />;
  }

  if (showOnboarding) {
    return (
      <Onboarding
        me={me}
        onDone={() => {
          try {
            localStorage.setItem(`ai-contacts:onboarded:${me.email.toLowerCase()}`, '1');
          } catch {
            /* ignore */
          }
          setShowOnboarding(false);
          void refreshAuth();
          void refreshSyncStatus();
          void refreshAi();
          void loadContacts(query);
          scrollTop();
        }}
      />
    );
  }

  // ── Shared contacts list data ──────────────────────────────────────────────
  const showLookup = numberLike && lookup;
  const shownContacts = showLookup ? lookup.matches : contacts;
  const lookupLabel = showLookup
    ? `${lookup.matches.length} match${lookup.matches.length === 1 ? '' : 'es'} for “${query.replace(/\D+/g, '')}”`
    : '';

  const listEmpty = !connected ? (
    <EmptyHint title="Not connected" body="Connect your Google account to pull your contacts into this private workspace." />
  ) : total === 0 ? (
    <EmptyHint title="No contacts yet" body="Click Sync to import contacts from Google Contacts." />
  ) : (
    <EmptyHint title="No matches" body={`Nothing found for “${query}”.`} />
  );

  const lookupEmpty = (
    <EmptyHint title="No match" body={`No contact has a number matching “${query.trim()}”. Try more digits.`} />
  );

  const aiTotal = ai?.totalContacts ?? total;
  const aiEmbedded = ai?.embedded ?? 0;
  const indexed = aiTotal > 0 && aiEmbedded >= aiTotal;

  // ── Desktop sidebar ────────────────────────────────────────────────────────
  const sidebar = (
    <aside className="sidebar" aria-label="Contacts list">
      <div className="sidebar__head">
        <span className="eyebrow">{showLookup ? 'Reverse lookup' : 'Contacts'}</span>
        <span className="muted" style={{ fontSize: 11 }}>
          {showLookup ? lookupLabel : `${total}`}
        </span>
      </div>
      <div className="contact-scroll">
        <ContactList
          contacts={shownContacts}
          selectedId={selected?.g_id}
          onSelect={(gId) => void openContact(gId)}
          empty={showLookup ? lookupEmpty : listEmpty}
        />
      </div>
    </aside>
  );

  // ── Mobile / stack contacts list ───────────────────────────────────────────
  const mobileContacts = (
    <>
      <div className="page-head is-fresh">
        <h1 className="page-title">Contacts</h1>
        <p className="page-sub">
          {total} contact{total === 1 ? '' : 's'}
          {aiTotal > 0 ? ` · ${indexed ? 'AI index ready' : `${aiEmbedded}/${aiTotal} indexed`}` : ''}
        </p>
        {!connected && (
          <button
            type="button"
            className="btn-pop btn-sm mobile-connect"
            onClick={() => void handleConnect()}
          >
            <Icon name="plus" /> Connect Google
          </button>
        )}
      </div>

      <div className="mobile-search">
        <label className="search-field" htmlFor="mobile-contact-search">
          <Icon name="search" />
          <input
            id="mobile-contact-search"
            type="search"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Search name, phone, notes…"
            aria-label="Search contacts"
            autoComplete="off"
          />
        </label>
      </div>

      <section className="card contacts-list-card">
        {showLookup && <p className="contacts-count">{lookupLabel}</p>}
        <ContactList
          contacts={shownContacts}
          selectedId={selected?.g_id}
          onSelect={(gId) => void openContact(gId)}
          empty={showLookup ? lookupEmpty : listEmpty}
        />
      </section>
    </>
  );

  // ── Main sheet content ─────────────────────────────────────────────────────
  let sheetContent: ReactNode;
  if (tab === 'ai') {
    sheetContent = (
      <AiPanel
        onOpenContact={(gId) => void openContact(gId)}
        selectedId={selected?.g_id ?? null}
        status={ai}
        onRefreshStatus={refreshAi}
        onSetStatus={setAi}
      />
    );
  } else if (tab === 'duplicates') {
    sheetContent = (
      <Duplicates onOpenContact={(gId) => void openContact(gId)} selectedId={selected?.g_id ?? null} />
    );
  } else if (selected) {
    sheetContent = (
      <ContactDetail
        key={selected.g_id}
        contact={selected}
        onChange={notesChanged}
        showBack={!isDesktop}
        onBack={deselect}
      />
    );
  } else if (isDesktop) {
    sheetContent = (
      <ContactsOverview
        total={total}
        aiEmbedded={aiEmbedded}
        aiTotal={aiTotal}
        connected={connected}
        lastSyncAt={lastSyncAt}
      />
    );
  } else {
    sheetContent = mobileContacts;
  }

  const sheet = (
    <main className="sheet">
      {error && (
        <div className="callout callout--warn sheet-error">
          <span className="callout__icon"><Icon name="alert" /></span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="callout__title">Something went wrong</div>
            <p style={{ overflowWrap: 'anywhere' }}>{error}</p>
          </div>
          <button type="button" className="copy-btn" onClick={() => setError(null)} aria-label="Dismiss error">
            <Icon name="x" />
          </button>
        </div>
      )}
      {sheetContent}
    </main>
  );

  const bottomNav = !isDesktop && (
    <nav className="bottom-nav" aria-label="Main navigation">
      <BottomNavItem
        label="Contacts"
        icon="users"
        active={tab === 'contacts'}
        onClick={() => handleGoTab('contacts')}
        dataAction="go-contacts"
      />
      <BottomNavItem label="Ask AI" icon="spark" active={tab === 'ai'} onClick={() => handleGoTab('ai')} />
      <BottomNavItem
        label="Duplicates"
        icon="copy"
        active={tab === 'duplicates'}
        onClick={() => handleGoTab('duplicates')}
      />
      <BottomNavItem
        label="Account"
        icon="user"
        active={showAccount}
        badge={isAdmin && pendingCount > 0 ? pendingCount : undefined}
        onClick={() => setShowAccount(true)}
      />
    </nav>
  );

  return (
    <div className="app">
      <TopBar
        meEmail={me.email}
        isAdmin={isAdmin}
        pendingCount={pendingCount}
        onOpenAdmin={() => setShowAdmin(true)}
        onOpenAccount={() => setShowAccount(true)}
        activeTab={tab}
        query={query}
        onQueryChange={handleQueryChange}
        onGoTab={handleGoTab}
      />

      <div className="app__body">
        {isDesktop && sidebar}
        {sheet}
      </div>

      {bottomNav}

      {showAccount && (
        <AccountMenu
          meEmail={me.email}
          isAdmin={isAdmin}
          pendingCount={pendingCount}
          connected={connected}
          connectedEmail={auth?.email ?? null}
          contactCount={total}
          ai={ai}
          lastSyncAt={lastSyncAt}
          syncing={syncing}
          onClose={() => setShowAccount(false)}
          onOpenAdmin={() => {
            setShowAccount(false);
            setShowAdmin(true);
          }}
          onOpenSetup={() => {
            setShowAccount(false);
            setShowOnboarding(true);
          }}
          onSync={() => void handleSync()}
          onConnect={() => void handleConnect()}
          onDisconnect={() => void handleDisconnect()}
          onExportAll={() => void handleExportAll()}
          onExportExcel={() => void handleExportExcel()}
        />
      )}

      {showAdmin && isAdmin && (
        <AdminUsers
          adminEmail={me.adminEmail}
          onClose={() => {
            setShowAdmin(false);
            void refreshPending();
          }}
          onChanged={setPendingCount}
        />
      )}
    </div>
  );
}

function BottomNavItem({
  label,
  icon,
  active,
  badge,
  onClick,
  dataAction,
}: {
  label: string;
  icon: string;
  active: boolean;
  badge?: number;
  onClick: () => void;
  dataAction?: string;
}) {
  return (
    <button
      type="button"
      className={`bottom-nav__item ${active ? 'is-active' : ''}`}
      onClick={onClick}
      data-action={dataAction}
      aria-current={active ? 'page' : undefined}
    >
      <Icon name={icon} />
      <span>{label}</span>
      {badge !== undefined && <span className="bottom-nav__badge">{badge}</span>}
    </button>
  );
}

function EmptyHint({ title, body }: { title: string; body: string }) {
  return (
    <div className="contact-empty">
      <p className="contact-empty__title">{title}</p>
      <p className="contact-empty__body">{body}</p>
    </div>
  );
}

function ContactsOverview({
  total,
  aiEmbedded,
  aiTotal,
  connected,
  lastSyncAt,
}: {
  total: number;
  aiEmbedded: number;
  aiTotal: number;
  connected: boolean;
  lastSyncAt: string | null;
}) {
  return (
    <>
      <div className="page-head is-fresh">
        <h1 className="page-title">Your contacts</h1>
        <p className="page-sub">Pick someone from the list, or search by name, number, company or note.</p>
      </div>

      <div className="sheet-stack">
        <section className="card overview-card">
          <div className="overview-stats">
            <div className="overview-stat">
              <span>Contacts</span>
              <strong>{total}</strong>
            </div>
            <div className="overview-stat">
              <span>AI index</span>
              <strong>{aiTotal > 0 ? `${aiEmbedded}/${aiTotal}` : '—'}</strong>
            </div>
            <div className="overview-stat">
              <span>Google</span>
              <strong>{connected ? 'Connected' : 'Not connected'}</strong>
            </div>
            <div className="overview-stat">
              <span>Last sync</span>
              <strong>{lastSyncAt ? new Date(lastSyncAt).toLocaleDateString() : 'Never'}</strong>
            </div>
          </div>
        </section>

        <section className="overview-hint">
          <span className="overview-hint__icon"><Icon name="search" /></span>
          <h2>Start with a search</h2>
          <p>
            Press <kbd>Ctrl K</kbd> to jump to search, or choose a name from the list. For topic
            questions like “who is my car mechanic?”, open <b>Ask AI</b>.
          </p>
        </section>
      </div>
    </>
  );
}
