import { api, type AuthStatus } from '../lib/api';

interface Props {
  auth: AuthStatus | null;
  connected: boolean;
  lastSyncAt: string | null;
  syncing: boolean;
  total: number;
  onSync: () => void;
  onRefreshAuth: () => void;
}

export function TopBar({ auth, connected, lastSyncAt, syncing, total, onSync, onRefreshAuth }: Props) {
  const connect = async () => {
    if (!auth?.configured) {
      alert(
        'Google OAuth is not configured yet.\n\n' +
          '1) Create an OAuth client (Web) in Google Cloud Console with redirect URI http://localhost:8787/api/auth/callback\n' +
          '2) Put GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the .env file\n' +
          '3) Restart the server',
      );
      return;
    }
    const { url } = await fetch('/api/auth/url').then((r) => r.json());
    window.open(url, '_blank', 'width=600,height=700');
  };

  const disconnect = async () => {
    if (!confirm('Disconnect Google? (Local notes stay on this machine)')) return;
    await fetch('/api/auth/disconnect', { method: 'POST' });
    onRefreshAuth();
  };

  const exportAll = async () => {
    try {
      await api.exportVCard();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  return (
    <header className="flex items-center gap-4 border-b border-stone-200 bg-white px-4 py-3">
      <div className="flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-lg text-white shadow-sm">
          ✦
        </div>
        <div>
          <h1 className="text-sm font-bold leading-tight">AI Contacts</h1>
          <p className="text-xs leading-tight text-stone-400">
            {connected ? auth?.email ?? 'connected' : 'local-first'}
          </p>
        </div>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {lastSyncAt && (
          <span className="hidden text-xs text-stone-400 sm:inline">
            synced {new Date(lastSyncAt).toLocaleString()}
          </span>
        )}

        <button
          onClick={onSync}
          disabled={!connected || syncing}
          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {syncing ? 'Syncing…' : `Sync${total ? ` (${total})` : ''}`}
        </button>

        <button
          onClick={exportAll}
          title="Export all contacts as a vCard file"
          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50"
        >
          ⬇ Export
        </button>

        {connected ? (
          <button
            onClick={disconnect}
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-500 transition hover:bg-stone-50"
          >
            Disconnect
          </button>
        ) : (
          <button
            onClick={connect}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-500"
          >
            Connect Google
          </button>
        )}
      </div>
    </header>
  );
}
