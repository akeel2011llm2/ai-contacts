import { useCallback, useEffect, useState } from 'react';
import { api, type AdminUsersResponse, type AppUser } from '../lib/api';
import { Icon } from './Icon';

interface Props {
  adminEmail: string;
  onClose: () => void;
  onChanged: (pendingCount: number) => void;
}

export function AdminUsers({ adminEmail, onClose, onChanged }: Props) {
  const [data, setData] = useState<AdminUsersResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.adminUsers();
      setData(res);
      onChanged(res.pendingCount);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [onChanged]);

  useEffect(() => {
    void load();
  }, [load]);

  // Close with Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const act = async (user: AppUser, action: 'approve' | 'deny') => {
    setBusy(user.email);
    setError(null);
    try {
      if (action === 'approve') await api.approveUser(user.email);
      else await api.denyUser(user.email);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const pending = data?.users.filter((u) => u.status === 'pending').length ?? 0;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Users and access requests" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal__head">
          <div style={{ minWidth: 0 }}>
            <h2 className="modal__title">Users &amp; access</h2>
            <p className="modal__sub">
              Signed in as <strong>{adminEmail}</strong>. New users sign in with an email code, then
              request access here for your approval.
            </p>
          </div>
          <button type="button" className="btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <Icon name="x" /> Close
          </button>
        </div>

        <div className="modal__bar">
          <span>
            {pending} pending · {data?.users.length ?? 0} user{data?.users.length === 1 ? '' : 's'}
          </span>
          <button type="button" className="btn-ghost btn-sm" onClick={() => void load()}>
            <Icon name="refresh" /> Refresh
          </button>
        </div>

        {error && (
          <div className="callout callout--warn" style={{ margin: '10px 18px 0' }}>
            <span className="callout__icon"><Icon name="alert" /></span>
            <div><div className="callout__title">Error</div><p>{error}</p></div>
          </div>
        )}

        <div className="modal__body">
          {!data ? (
            <p style={{ padding: '22px 0', textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>Loading…</p>
          ) : data.users.length === 0 ? (
            <p style={{ padding: '22px 0', textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>No users yet.</p>
          ) : (
            data.users.map((u) => (
              <div key={u.email} className="modal-row">
                <div className="modal-row__top">
                  <span className="modal-row__email">{u.email}</span>
                  <span className={`status-pill is-${u.status}`}>{u.status}</span>
                  {u.isAdmin && <span className="status-pill is-admin">admin</span>}
                </div>
                <p className="modal-row__meta">
                  Requested {new Date(u.requestedAt).toLocaleString()}
                  {u.decidedAt && u.decidedBy
                    ? ` · ${u.status} by ${u.decidedBy} ${new Date(u.decidedAt).toLocaleString()}`
                    : ''}
                </p>
                {!u.isAdmin && u.status !== 'approved' && (
                  <div className="modal-row__actions">
                    <button
                      type="button"
                      onClick={() => void act(u, 'approve')}
                      disabled={busy === u.email}
                      className="btn-pop btn-sm"
                    >
                      <Icon name="check" /> {busy === u.email ? 'Working…' : 'Approve'}
                    </button>
                    {u.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void act(u, 'deny')}
                        disabled={busy === u.email}
                        className="btn-ghost btn-sm btn-ghost--danger"
                      >
                        <Icon name="x" /> Deny
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
