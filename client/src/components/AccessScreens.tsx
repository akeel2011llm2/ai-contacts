import { useEffect, useState, type ReactNode } from 'react';
import { api, type MePayload } from '../lib/api';
import { BrandMark } from './Brand';
import { Icon } from './Icon';

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="screen-scroll">
      <div className="auth-wrap">
        <div className="card auth-card">
          <div className="brand" style={{ fontSize: 18 }}>
            <BrandMark />
            <span>AI <span className="mark">Contacts</span></span>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

export function RequestAccessScreen({ me, onRequested }: { me: MePayload; onRequested: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.requestAccess();
      await onRequested();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <span className="eyebrow">Private workspace</span>
      <h1 className="auth-title" style={{ marginTop: 6 }}>Request access</h1>
      <p className="auth-text">
        You are signed in as <strong>{me.email}</strong>.
      </p>
      <p className="auth-text">
        AI Contacts is private and needs approval from <strong>{me.adminEmail}</strong>. Send a request
        and you'll be let in as soon as it's approved.
      </p>
      {error && (
        <div className="callout callout--warn auth-error" style={{ marginBottom: 0 }}>
          <span className="callout__icon"><Icon name="alert" /></span>
          <div><div className="callout__title">Request failed</div><p>{error}</p></div>
        </div>
      )}
      <div className="auth-actions">
        <button type="button" onClick={() => void request()} disabled={busy} className="btn-pop">
          {busy ? 'Sending request…' : 'Request access'}
        </button>
      </div>
      <p className="auth-note">
        After approval you'll connect your Google account, import your contacts and build your own
        private AI index.
      </p>
    </AuthShell>
  );
}

export function PendingApprovalScreen({ me, onRefresh }: { me: MePayload; onRefresh: () => Promise<void> | void }) {
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const t = setInterval(() => {
      void onRefresh();
    }, 10000);
    return () => clearInterval(t);
  }, [onRefresh]);

  const check = async () => {
    setChecking(true);
    try {
      await onRefresh();
    } finally {
      setChecking(false);
    }
  };

  return (
    <AuthShell>
      <span className="tag tag--sand"><Icon name="clock" /> Pending approval</span>
      <h1 className="auth-title" style={{ marginTop: 12 }}>Waiting for approval</h1>
      <p className="auth-text">
        Your access request for <strong>{me.email}</strong> was sent to <strong>{me.adminEmail}</strong>.
      </p>
      <p className="auth-text">
        Keep this page open — it checks automatically. Once approved, you'll see the steps to connect
        your Google contacts and start using the app.
      </p>
      <div className="auth-actions">
        <button type="button" onClick={() => void check()} disabled={checking} className="btn-ghost">
          <Icon name="refresh" /> {checking ? 'Checking…' : 'Check status now'}
        </button>
      </div>
      <p className="auth-note">You can safely close this page and come back later.</p>
    </AuthShell>
  );
}

export function DeniedAccessScreen({ me }: { me: MePayload }) {
  return (
    <AuthShell>
      <span className="status-pill is-denied">Access denied</span>
      <h1 className="auth-title" style={{ marginTop: 12 }}>Access not approved</h1>
      <p className="auth-text">
        Your request for <strong>{me.email}</strong> was not approved. Contact <strong>{me.adminEmail}</strong> if
        you think this is a mistake.
      </p>
    </AuthShell>
  );
}
