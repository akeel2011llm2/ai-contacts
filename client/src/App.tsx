import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  api,
  type AiStatusPayload,
  type AuthStatus,
  type CallerIdProviderId,
  type CallerIdStatus,
  type Contact,
  type ContactWithNotes,
  type ExternalLookup,
  type ExternalProviderId,
  type LookupResult,
  type MePayload,
  type RecentSearch,
  type ViewedNumber,
} from './lib/api';
import { contactLabel, toast, useLayoutMode, type Tab } from './lib/ui';
import { TopBar } from './components/TopBar';
import { ContactList } from './components/ContactList';
import { ContactDetail } from './components/ContactDetail';
import { Duplicates } from './components/Duplicates';
import { AiPanel } from './components/AiPanel';
import { AccountMenu } from './components/AccountMenu';
import { DeleteConfirmModal, SelectionBar, type DeleteTarget } from './components/DeleteFlow';
import {
  DeniedAccessScreen,
  PendingApprovalScreen,
  RequestAccessScreen,
} from './components/AccessScreens';
import { Onboarding } from './components/Onboarding';
import { AdminUsers } from './components/AdminUsers';
import { CallerIdPanel } from './components/CallerIdPanel';
import { RecentLookups } from './components/RecentLookups';
import { CallerIdSettingsModal } from './components/CallerIdSettingsModal';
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
  const [externalLookup, setExternalLookup] = useState<ExternalLookup | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);
  const [callerId, setCallerId] = useState<CallerIdStatus | null>(null);
  const [recentSearched, setRecentSearched] = useState<RecentSearch[]>([]);
  const [recentViewed, setRecentViewed] = useState<ViewedNumber[]>([]);
  const [callerIdRevision, setCallerIdRevision] = useState(0);
  const [showCallerId, setShowCallerId] = useState(false);
  const [callerIdFocus, setCallerIdFocus] = useState<ExternalProviderId | undefined>(undefined);
  const [pendingCount, setPendingCount] = useState(0);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selection, setSelection] = useState<Record<string, string | null>>({});
  const [deletedContactIds, setDeletedContactIds] = useState<Set<string>>(() => new Set());
  const [pendingDelete, setPendingDelete] = useState<DeleteTarget[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [duplicatesVersion, setDuplicatesVersion] = useState(0);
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

  const refreshCallerId = useCallback(async () => {
    try {
      const status = await api.callerIdStatus();
      setCallerId(status);
      return status;
    } catch {
      return null;
    }
  }, []);

  const refreshRecent = useCallback(async () => {
    try {
      const res = await api.callerIdRecent();
      setRecentSearched(res.searched);
      setRecentViewed(res.viewed);
    } catch {
      /* non-fatal */
    }
  }, []);

  const recordViewed = useCallback(
    async (input: {
      number: string;
      name?: string | null;
      contactId?: string | null;
      source: 'explored' | 'dialed';
    }) => {
      try {
        const res = await api.recordViewedNumber(input);
        setRecentViewed(res.entries);
      } catch {
        /* non-fatal */
      }
    },
    [],
  );

  const applyCallerIdStatus = useCallback((next: CallerIdStatus) => {
    setCallerId(next);
    // Re-run any active number lookup when connection state changes.
    setCallerIdRevision((v) => v + 1);
  }, []);

  const handleSelectProvider = useCallback(
    async (provider: CallerIdProviderId) => {
      try {
        const next = await api.setCallerIdProvider(provider);
        applyCallerIdStatus(next);
        const label = next.providers.find((p) => p.id === provider)?.label ?? provider;
        toast(`Caller ID provider: ${label}`);
        return next;
      } catch (e) {
        toast((e as Error).message);
        return null;
      }
    },
    [applyCallerIdStatus],
  );

  useEffect(() => {
    return () => {
      if (connectPoll.current) window.clearInterval(connectPoll.current);
    };
  }, []);

  const approved = me?.status === 'approved';
  const isAdmin = Boolean(me?.isAdmin);

  // Load the user's recent number searches once they are approved.
  useEffect(() => {
    if (!approved) return;
    void refreshRecent();
  }, [approved, refreshRecent]);

  // Refresh the recent list shortly after a lookup resolves (the server records
  // each lookup as it runs).
  useEffect(() => {
    if (!approved || (!lookup && !externalLookup)) return;
    const t = window.setTimeout(() => void refreshRecent(), 250);
    return () => window.clearTimeout(t);
  }, [lookup, externalLookup, approved, refreshRecent]);

  // Track numbers the user taps to dial (tel: links in contacts and caller ID).
  useEffect(() => {
    if (!approved) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href^="tel:"]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href') ?? '';
      const number = decodeURIComponent(href.slice(4)).trim();
      if (!number) return;
      const holder = anchor.closest('[data-contact-name]') as HTMLElement | null;
      const name = holder?.getAttribute('data-contact-name')?.trim() || null;
      void recordViewed({ number, name, source: 'dialed' });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [approved, recordViewed]);

  const handleClearRecent = async (kind: 'searched' | 'viewed') => {
    try {
      await api.clearCallerIdRecent(kind);
      if (kind === 'searched') setRecentSearched([]);
      else setRecentViewed([]);
      toast(kind === 'searched' ? 'Recent searches cleared' : 'Viewed numbers cleared');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  // After approval, load identity, sync state, AI index status and setup progress.
  useEffect(() => {
    if (!approved || !me) return;
    let cancelled = false;
    (async () => {
      await Promise.all([refreshAuth(), refreshSyncStatus(), refreshAi(), refreshCallerId()]);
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
  }, [approved, me, isAdmin, refreshAuth, refreshSyncStatus, refreshAi, refreshCallerId, refreshPending]);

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

  // Reverse number lookup. Local saved-contact matches run immediately; when a
  // Truecaller identifier is selected, external Caller ID runs separately after
  // a longer debounce so local results never wait on the network.
  const numberLike = query.replace(/\D+/g, '').length >= 5;
  const selectedProvider = callerId?.selected;

  useEffect(() => {
    if (!numberLike) {
      setLookup(null);
      setLookupLoading(false);
      setLookupError(null);
      return;
    }
    let cancelled = false;
    setLookup(null);
    setLookupError(null);
    setLookupLoading(true);
    const t = setTimeout(() => {
      api
        .lookupNumber(query.trim(), 'local')
        .then((res) => {
          if (!cancelled) setLookup(res);
        })
        .catch((e) => {
          if (cancelled) return;
          setLookup(null);
          setLookupError((e as Error).message);
        })
        .finally(() => {
          if (!cancelled) setLookupLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, numberLike]);

  const externalProvider =
    selectedProvider === 'benojir' || selectedProvider === 'truecallerjs'
      ? selectedProvider
      : null;

  useEffect(() => {
    if (!numberLike || !externalProvider) {
      setExternalLookup(null);
      setExternalLoading(false);
      setExternalError(null);
      return;
    }
    let cancelled = false;
    setExternalLookup(null);
    setExternalError(null);
    setExternalLoading(true);
    const t = setTimeout(() => {
      api
        .callerIdLookup(externalProvider, query.trim())
        .then((res) => {
          if (!cancelled) setExternalLookup(res);
        })
        .catch((e) => {
          if (cancelled) return;
          setExternalLookup(null);
          setExternalError((e as Error).message);
        })
        .finally(() => {
          if (!cancelled) setExternalLoading(false);
        });
    }, 700);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, numberLike, externalProvider, callerIdRevision]);

  const scrollTop = () => {
    window.requestAnimationFrame(() => {
      document.querySelector('.app__body')?.scrollTo({ top: 0 });
      document.querySelector('.sheet')?.scrollTo({ top: 0 });
    });
  };

  const handleGoTab = (next: Tab) => {
    setTab(next);
    if (selectionMode) {
      setSelectionMode(false);
      setSelection({});
    }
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
    if (selectionMode) {
      setSelectionMode(false);
      setSelection({});
    }
    if (tab !== 'contacts') setTab('contacts');
  };

  const openContact = async (gId: string, options: { recordView?: boolean } = {}) => {
    try {
      const c = await api.getContact(gId);
      setSelected(c);
      setTab('contacts');
      scrollTop();
      const primaryPhone = c.phones[0]?.value?.trim();
      if (options.recordView !== false && primaryPhone) {
        void recordViewed({
          number: primaryPhone,
          name: c.name,
          contactId: c.g_id,
          source: 'explored',
        });
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const deselect = () => {
    setSelected(null);
    scrollTop();
  };

  // ── Selection + deletion ───────────────────────────────────────────────────
  const selectedIds = new Set(Object.keys(selection));

  const startSelection = () => {
    setSelection({});
    setSelectionMode(true);
  };

  const cancelSelection = () => {
    setSelectionMode(false);
    setSelection({});
  };

  const toggleSelect = (gId: string, name: string | null) => {
    setSelection((prev) => {
      const next = { ...prev };
      if (gId in next) delete next[gId];
      else next[gId] = name;
      return next;
    });
  };

  const requestDelete = (targets: DeleteTarget[]) => {
    if (targets.length === 0) return;
    setDeleteError(null);
    setPendingDelete(targets);
  };

  const confirmDelete = async () => {
    if (!pendingDelete || pendingDelete.length === 0) return;
    const ids = pendingDelete.map((t) => t.gId);
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await api.deleteContacts(ids);
      const failedIds = new Set(res.failed.map((f) => f.gId));
      const removedIds = ids.filter((id) => !failedIds.has(id));
      if (removedIds.length > 0) {
        setDeletedContactIds((prev) => {
          const next = new Set(prev);
          for (const id of removedIds) next.add(id);
          return next;
        });
      }
      if (res.deleted === 0 && res.failed.length === 0) {
        setPendingDelete(null);
        cancelSelection();
        toast('Those contacts were already removed');
        await Promise.all([loadContacts(query), refreshSyncStatus(), refreshAi()]);
        return;
      }
      if (selected && ids.includes(selected.g_id)) setSelected(null);
      if (res.deleted > 0) {
        toast(
          `Deleted ${res.deleted} contact${res.deleted === 1 ? '' : 's'}${
            res.google ? ' from Google Contacts' : ''
          }`,
        );
      }
      if (res.failed.length > 0) {
        setPendingDelete((prev) => (prev ? prev.filter((t) => failedIds.has(t.gId)) : null));
        setDeleteError(
          `${res.deleted} deleted, ${res.failed.length} could not be deleted: ${res.failed[0].error}`,
        );
      } else {
        setPendingDelete(null);
      }
      cancelSelection();
      await Promise.all([loadContacts(query), refreshSyncStatus(), refreshAi()]);
      setDuplicatesVersion((v) => v + 1);
    } catch (e) {
      setDeleteError((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const notesChanged = () => {
    if (selected) void openContact(selected.g_id, { recordView: false });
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
          void refreshCallerId();
          void loadContacts(query);
          scrollTop();
        }}
      />
    );
  }

  // ── Shared contacts list data ──────────────────────────────────────────────
  const lookupDigits = query.replace(/\D+/g, '');
  const showLookup = numberLike;
  const lookupMatches = lookup?.matches ?? [];
  const shownContacts = showLookup ? lookupMatches : contacts;
  const lookupLabel = showLookup
    ? lookupLoading
      ? `Searching for “${lookupDigits}”…`
      : `${lookupMatches.length} match${lookupMatches.length === 1 ? '' : 'es'} for “${lookupDigits}”`
    : '';

  const listEmpty = !connected ? (
    <EmptyHint title="Not connected" body="Connect your Google account to pull your contacts into this private workspace." />
  ) : total === 0 ? (
    <EmptyHint title="No contacts yet" body="Click Sync to import contacts from Google Contacts." />
  ) : (
    <EmptyHint title="No matches" body={`Nothing found for “${query}”.`} />
  );

  const lookupEmpty = lookupLoading ? (
    <EmptyHint title="Looking up…" body="Checking your saved contacts for this number." />
  ) : lookupError ? (
    <EmptyHint title="Lookup failed" body={lookupError} />
  ) : (
    <EmptyHint title="No local match" body={`No contact has a number matching “${query.trim()}”. Try more digits.`} />
  );

  const aiTotal = ai?.totalContacts ?? total;
  const aiEmbedded = ai?.embedded ?? 0;
  const indexed = aiTotal > 0 && aiEmbedded >= aiTotal;

  const openCallerIdSettings = (provider?: ExternalProviderId) => {
    setCallerIdFocus(provider);
    setShowCallerId(true);
    if (!callerId) void refreshCallerId();
  };

  const currentCallerLabel =
    callerId?.selected === 'benojir'
      ? 'Truecaller Lite'
      : callerId?.selected === 'truecallerjs'
        ? 'TruecallerJS'
        : 'My contacts';

  const callerIdPanel = (
    <CallerIdPanel
      status={callerId}
      external={externalLookup}
      loading={Boolean(externalProvider) && externalLoading}
      error={externalError}
      onSelect={(provider) => void handleSelectProvider(provider)}
      onOpenSettings={openCallerIdSettings}
    />
  );

  const recentCard = (
    <RecentLookups
      searched={recentSearched}
      viewed={recentViewed}
      onPick={(number) => handleQueryChange(number)}
      onClear={(kind) => void handleClearRecent(kind)}
    />
  );

  // ── Desktop sidebar ────────────────────────────────────────────────────────
  const sidebar = (
    <aside className="sidebar" aria-label="Contacts list">
      <div className="sidebar__head">
        <span className="eyebrow">{showLookup ? 'Reverse lookup' : 'Contacts'}</span>
        <div className="sidebar__head-actions">
          <span className="muted" style={{ fontSize: 11 }}>
            {showLookup ? lookupLabel : `${total}`}
          </span>
          {shownContacts.length > 0 && (
            <button
              type="button"
              className="sidebar-select"
              onClick={selectionMode ? cancelSelection : startSelection}
            >
              {selectionMode ? 'Cancel' : 'Select'}
            </button>
          )}
        </div>
      </div>
      <div className="contact-scroll">
        <ContactList
          contacts={shownContacts}
          selectedId={selected?.g_id}
          onSelect={(gId) => void openContact(gId)}
          empty={showLookup ? lookupEmpty : listEmpty}
          selectMode={selectionMode}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
        />
      </div>
    </aside>
  );

  // ── Mobile / stack contacts list ───────────────────────────────────────────
  const mobileContacts = (
    <>
      <div className="page-head is-fresh">
        <div className="page-head__row">
          <h1 className="page-title">Contacts</h1>
          {shownContacts.length > 0 && (
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={selectionMode ? cancelSelection : startSelection}
            >
              <Icon name={selectionMode ? 'x' : 'check'} /> {selectionMode ? 'Cancel' : 'Select'}
            </button>
          )}
        </div>
        <p className="page-sub">
          {selectionMode
            ? 'Tap contacts to select, then use the bar below to delete.'
            : `${total} contact${total === 1 ? '' : 's'}${
                aiTotal > 0 ? ` · ${indexed ? 'AI index ready' : `${aiEmbedded}/${aiTotal} indexed`}` : ''
              }`}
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

      {showLookup ? (
        <div className="callerid-mobile-wrap">
          {callerIdPanel}
          {recentCard}
        </div>
      ) : (
        <div className="recent-mobile">{recentCard}</div>
      )}

      <section className={`card contacts-list-card ${selectionMode ? 'is-selecting' : ''}`}>
        {showLookup && <p className="contacts-count">{lookupLabel}</p>}
        <ContactList
          contacts={shownContacts}
          selectedId={selected?.g_id}
          onSelect={(gId) => void openContact(gId)}
          empty={showLookup ? lookupEmpty : listEmpty}
          selectMode={selectionMode}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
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
        deletedIds={deletedContactIds}
        selectionMode={selectionMode}
        selectedIds={selectedIds}
        onToggleSelectionMode={selectionMode ? cancelSelection : startSelection}
        onToggleSelect={toggleSelect}
        onCancelSelection={cancelSelection}
      />
    );
  } else if (tab === 'duplicates') {
    sheetContent = (
      <Duplicates
        key={duplicatesVersion}
        onOpenContact={(gId) => void openContact(gId)}
        selectedId={selected?.g_id ?? null}
        selectionMode={selectionMode}
        selectedIds={selectedIds}
        onToggleSelectionMode={selectionMode ? cancelSelection : startSelection}
        onToggleSelect={toggleSelect}
      />
    );
  } else if (selected) {
    sheetContent = (
      <ContactDetail
        key={selected.g_id}
        contact={selected}
        onChange={notesChanged}
        onDelete={() => requestDelete([{ gId: selected.g_id, name: contactLabel(selected) }])}
        showBack={!isDesktop}
        onBack={deselect}
      />
    );
  } else if (isDesktop) {
    sheetContent = numberLike ? (
      <>
        <div className="page-head is-fresh">
          <span className="eyebrow">Reverse lookup</span>
          <h1 className="page-title">Caller ID</h1>
          <p className="page-sub">
            {lookupLoading
              ? `Looking up ${lookupDigits}…`
              : `Results for ${lookupDigits}. Saved-contact matches are listed in the sidebar.`}
          </p>
        </div>
        <div className="sheet-stack">
          {callerIdPanel}
          {recentCard}
        </div>
      </>
    ) : (
      <ContactsOverview
        total={total}
        aiEmbedded={aiEmbedded}
        aiTotal={aiTotal}
        connected={connected}
        lastSyncAt={lastSyncAt}
        recentCard={recentCard}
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
      {selectionMode && (
        <SelectionBar
          count={selectedIds.size}
          onCancel={cancelSelection}
          onDelete={() =>
            requestDelete(Object.entries(selection).map(([gId, name]) => ({ gId, name })))
          }
        />
      )}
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
          callerIdLabel={currentCallerLabel}
          onClose={() => setShowAccount(false)}
          onOpenAdmin={() => {
            setShowAccount(false);
            setShowAdmin(true);
          }}
          onOpenCallerId={() => {
            setShowAccount(false);
            openCallerIdSettings();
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

      {showCallerId && (
        <CallerIdSettingsModal
          status={callerId}
          initialProvider={callerIdFocus}
          onClose={() => {
            setShowCallerId(false);
            setCallerIdFocus(undefined);
          }}
          onStatusChange={applyCallerIdStatus}
          onSelectProvider={handleSelectProvider}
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

      {pendingDelete && (
        <DeleteConfirmModal
          targets={pendingDelete}
          googleConnected={connected}
          busy={deleting}
          error={deleteError}
          onCancel={() => {
            if (deleting) return;
            setPendingDelete(null);
            setDeleteError(null);
          }}
          onConfirm={() => void confirmDelete()}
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
  recentCard,
}: {
  total: number;
  aiEmbedded: number;
  aiTotal: number;
  connected: boolean;
  lastSyncAt: string | null;
  recentCard: ReactNode;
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

        {recentCard}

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
