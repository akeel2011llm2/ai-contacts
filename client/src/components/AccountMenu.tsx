import { useEffect } from 'react';
import type { AiStatusPayload } from '../lib/api';
import { usePwaInstall } from '../lib/pwa';
import { toast, toggleTheme, useTheme } from '../lib/ui';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

interface Props {
  meEmail: string;
  isAdmin: boolean;
  pendingCount: number;
  connected: boolean;
  connectedEmail: string | null;
  contactCount: number;
  ai: AiStatusPayload | null;
  lastSyncAt: string | null;
  syncing: boolean;
  callerIdLabel: string;
  onClose: () => void;
  onOpenAdmin: () => void;
  onOpenCallerId: () => void;
  onOpenSetup: () => void;
  onSync: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onExportAll: () => void;
  onExportExcel: () => void;
}

export function AccountMenu({
  meEmail,
  isAdmin,
  pendingCount,
  connected,
  connectedEmail,
  contactCount,
  ai,
  lastSyncAt,
  syncing,
  callerIdLabel,
  onClose,
  onOpenAdmin,
  onOpenCallerId,
  onOpenSetup,
  onSync,
  onConnect,
  onDisconnect,
  onExportAll,
  onExportExcel,
}: Props) {
  const theme = useTheme();
  const { canInstall, isIOS, isStandalone, install } = usePwaInstall();
  const showInstall = canInstall || (isIOS && !isStandalone);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const total = ai?.totalContacts ?? contactCount;
  const embedded = ai?.embedded ?? 0;

  const handleInstall = async () => {
    if (canInstall) {
      const res = await install();
      if (res.prompted && res.outcome === 'accepted') toast('AI Contacts installed');
      else if (res.prompted) toast('Install dismissed');
      return;
    }
    toast('On iPhone: tap Share, then “Add to Home Screen”');
  };

  return (
    <div
      className="modal-backdrop account-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Account and settings"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal account-panel">
        <div className="modal__head">
          <div className="account-id">
            <Avatar name={meEmail} photo={null} size={40} />
            <div className="account-id__body">
              <div className="account-id__email">{meEmail}</div>
              <div className="account-id__tags">
                <span className={`status-pill ${isAdmin ? 'is-admin' : 'is-approved'}`}>
                  {isAdmin ? 'Admin' : 'Approved'}
                </span>
              </div>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close account menu">
            <Icon name="x" />
          </button>
        </div>

        <div className="modal__body account-body">
          <section className="account-section">
            <span className="eyebrow">Google contacts</span>
            <div className="account-lines">
              <div className="account-line">
                <span>Status</span>
                <strong>{connected ? connectedEmail ?? 'Connected' : 'Not connected'}</strong>
              </div>
              <div className="account-line">
                <span>Contacts</span>
                <strong>{contactCount} synced</strong>
              </div>
              <div className="account-line">
                <span>AI index</span>
                <strong>{total > 0 ? `${embedded}/${total}` : '—'}</strong>
              </div>
              <div className="account-line">
                <span>Last sync</span>
                <strong>{lastSyncAt ? new Date(lastSyncAt).toLocaleString() : 'Never'}</strong>
              </div>
            </div>
            <div className="account-actions">
              {connected ? (
                <button type="button" className="btn-pop btn-sm" onClick={onSync} disabled={syncing}>
                  <Icon name="refresh" /> {syncing ? 'Syncing…' : 'Sync contacts'}
                </button>
              ) : (
                <button type="button" className="btn-pop btn-sm" onClick={onConnect}>
                  <Icon name="plus" /> Connect Google
                </button>
              )}
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={onExportExcel}
                title="Download all contacts as an Excel workbook"
              >
                <Icon name="table" /> Excel
              </button>
              <button type="button" className="btn-ghost btn-sm" onClick={onExportAll}>
                <Icon name="download" /> vCard
              </button>
            </div>
            <div className="account-links">
              <button type="button" className="link-btn" onClick={onOpenSetup}>
                Open setup guide
              </button>
              {connected && (
                <button type="button" className="link-btn" onClick={onDisconnect}>
                  Disconnect Google
                </button>
              )}
            </div>
          </section>

          <section className="account-section">
            <span className="eyebrow">Preferences</span>
            <button type="button" className="account-row" onClick={onOpenCallerId}>
              <Icon name="phone" />
              <span>Caller ID</span>
              <span className="spacer" />
              <span className="account-row__value">{callerIdLabel}</span>
            </button>
            <button type="button" className="account-row" onClick={() => toggleTheme()}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
              <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
              <span className="spacer" />
              <span className="account-row__value">{theme === 'dark' ? 'On' : 'Off'}</span>
            </button>
            {showInstall && (
              <button type="button" className="account-row" onClick={() => void handleInstall()}>
                <Icon name="download" />
                <span>Install app</span>
                <span className="spacer" />
                <span className="account-row__value">Add to home screen</span>
              </button>
            )}
          </section>

          {isAdmin && (
            <section className="account-section">
              <span className="eyebrow">Admin</span>
              <button type="button" className="account-row" onClick={onOpenAdmin}>
                <Icon name="shield" />
                <span>Access approvals</span>
                <span className="spacer" />
                {pendingCount > 0 ? (
                  <span className="status-pill is-pending">{pendingCount} pending</span>
                ) : (
                  <span className="account-row__value">None pending</span>
                )}
              </button>
            </section>
          )}

          <p className="account-note">
            Contacts, notes and the AI index are private to your account. AI runs on Cloudflare Workers AI.
          </p>
        </div>
      </div>
    </div>
  );
}
