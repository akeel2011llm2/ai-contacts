import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, type AiStatusPayload, type AuthStatus, type MePayload } from '../lib/api';
import { BrandMark } from './Brand';
import { Icon } from './Icon';

interface Props {
  me: MePayload;
  onDone: () => void;
}

function StepBadge({ n, done, active }: { n: number; done: boolean; active: boolean }) {
  return (
    <span className={`ob-badge ${done ? 'is-done' : active ? 'is-active' : ''}`}>
      {done ? <Icon name="check" /> : n}
    </span>
  );
}

function Step({
  n,
  done,
  active,
  title,
  text,
  children,
}: {
  n: number;
  done: boolean;
  active: boolean;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <section className={`ob-step ${done ? 'is-done' : ''}`}>
      <StepBadge n={n} done={done} active={active && !done} />
      <div className="ob-step__body">
        <h2 className="ob-step__title">{title}</h2>
        <p className="ob-step__text">{text}</p>
        {children}
      </div>
    </section>
  );
}

export function Onboarding({ me, onDone }: Props) {
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [ai, setAi] = useState<AiStatusPayload | null>(null);
  const [contactCount, setContactCount] = useState<number | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [embedding, setEmbedding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const connectTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [a, s, aiStatus] = await Promise.all([
        api.authStatus(),
        api.syncStatus(),
        api.aiStatus().catch(() => null),
      ]);
      setAuth(a);
      setContactCount(s.contactCount);
      setLastSyncAt(s.lastSyncAt);
      if (aiStatus) setAi(aiStatus);
      if (a.connected) setConnecting(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Keep statuses fresh (OAuth popup completion + background embedding after sync).
  useEffect(() => {
    const t = setInterval(() => {
      void refresh();
    }, 4000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    return () => {
      if (connectTimer.current) window.clearTimeout(connectTimer.current);
    };
  }, []);

  const connectGoogle = async () => {
    setError(null);
    setConnecting(true);
    try {
      const { url } = await api.authUrl();
      const w = window.open(url, 'google_oauth', 'width=620,height=720');
      if (!w) {
        setError('Popup was blocked. Allow popups for this site and try again.');
        setConnecting(false);
        return;
      }
      if (connectTimer.current) window.clearTimeout(connectTimer.current);
      connectTimer.current = window.setTimeout(() => setConnecting(false), 90000);
    } catch (e) {
      setError((e as Error).message);
      setConnecting(false);
    }
  };

  const syncNow = async () => {
    setSyncing(true);
    setError(null);
    try {
      await api.sync();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  const embedNow = async () => {
    setEmbedding(true);
    setError(null);
    try {
      await api.aiEmbed();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEmbedding(false);
    }
  };

  const connected = Boolean(auth?.connected);
  const synced = Boolean(lastSyncAt);
  const total = contactCount ?? ai?.totalContacts ?? 0;
  const embedded = ai?.embedded ?? 0;
  const needEmbed = total > 0 && embedded < total;
  const indexed = synced && (!needEmbed || total === 0);

  return (
    <div className="screen-scroll">
      <div className="auth-wrap">
        <div className="onboard-wrap">
          <div className="card onboard-card">
            <div className="brand" style={{ fontSize: 18 }}>
              <BrandMark />
              <span>AI <span className="mark">Contacts</span></span>
            </div>
            <span className="eyebrow">Welcome</span>
            <h1 className="auth-title" style={{ marginTop: 6 }}>Set up AI Contacts</h1>
            <p className="auth-text">
              Signed in as <strong>{me.email}</strong>. Follow these three steps to connect your Google
              Contacts, import them and build your private AI index.
            </p>

            {error && (
              <div className="callout callout--warn auth-error" style={{ marginBottom: 0 }}>
                <span className="callout__icon"><Icon name="alert" /></span>
                <div><div className="callout__title">Something went wrong</div><p>{error}</p></div>
              </div>
            )}

            <div className="onboard-steps">
              <Step
                n={1}
                done={connected}
                active={!connected}
                title="Connect your Google Contacts"
                text="Sign in with your Google account and grant access to your contacts. They are copied into your own private database on the server."
              >
                {connected ? (
                  <p className="ob-step__ok">✓ Connected{auth?.email ? ` as ${auth.email}` : ''}</p>
                ) : (
                  <div className="ob-step__actions">
                    <button
                      type="button"
                      onClick={() => void connectGoogle()}
                      disabled={connecting || !auth?.configured}
                      className="btn-pop btn-sm"
                    >
                      <Icon name="plus" /> {connecting ? 'Waiting for Google sign-in…' : 'Connect Google Contacts'}
                    </button>
                  </div>
                )}
                {connecting && (
                  <p className="ob-step__text" style={{ marginTop: 6 }}>
                    Complete the sign-in in the popup window, then come back here.
                  </p>
                )}
                {auth && !auth.configured && (
                  <p className="ob-step__text" style={{ marginTop: 6, color: 'var(--warn-ink)' }}>
                    Google sign-in isn't configured on the server yet.
                  </p>
                )}
              </Step>

              <Step
                n={2}
                done={synced}
                active={connected && !synced}
                title="Import (sync) your contacts"
                text="Pull your Google contacts into AI Contacts — names, phone numbers, emails, companies, birthdays and notes."
              >
                {synced && (
                  <p className="ob-step__ok">
                    ✓ Synced {contactCount ?? 0} contact{contactCount === 1 ? '' : 's'}
                    {lastSyncAt ? ` · ${new Date(lastSyncAt).toLocaleString()}` : ''}
                  </p>
                )}
                <div className="ob-step__actions">
                  <button
                    type="button"
                    onClick={() => void syncNow()}
                    disabled={!connected || syncing}
                    className={synced ? 'btn-ghost btn-sm' : 'btn-pop btn-sm'}
                  >
                    <Icon name="refresh" /> {syncing ? 'Syncing…' : synced ? 'Sync again' : 'Sync contacts now'}
                  </button>
                </div>
              </Step>

              <Step
                n={3}
                done={indexed}
                active={synced && !indexed}
                title="Build your AI index"
                text="Embed your contacts with the AI model so semantic search and Ask AI understand names, notes and relationships. This runs automatically after syncing."
              >
                {indexed ? (
                  <p className="ob-step__ok">
                    ✓ {total === 0 ? 'No contacts to index yet' : `${embedded} / ${total} contacts indexed`}
                  </p>
                ) : (
                  <p className="ob-step__text" style={{ marginTop: 6 }}>
                    {total > 0 ? `${embedded} / ${total} contacts indexed so far…` : 'Waiting for contacts…'}
                  </p>
                )}
                {synced && needEmbed && (
                  <div className="ob-step__actions">
                    <button
                      type="button"
                      onClick={() => void embedNow()}
                      disabled={embedding || syncing}
                      className="btn-ghost btn-sm"
                    >
                      <Icon name="spark" /> {embedding ? 'Indexing…' : 'Start / retry indexing'}
                    </button>
                  </div>
                )}
              </Step>
            </div>

            <div className="ob-foot">
              <button
                type="button"
                className="link-btn"
                onClick={onDone}
                title="You can finish setup later from the Workspace card"
              >
                Skip for now
              </button>
              <button
                type="button"
                onClick={onDone}
                disabled={!loaded || !connected || !synced}
                className="btn-pop"
              >
                Open AI Contacts <Icon name="arrow" className="flip-rtl" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
