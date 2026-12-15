import type { Tab } from '../lib/ui';
import { Avatar } from './Avatar';
import { BrandMark } from './Brand';
import { Icon } from './Icon';

interface Props {
  meEmail: string;
  isAdmin: boolean;
  pendingCount: number;
  onOpenAdmin: () => void;
  onOpenAccount: () => void;
  activeTab: Tab;
  query: string;
  onQueryChange: (value: string) => void;
  onGoTab: (tab: Tab) => void;
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'contacts', label: 'Contacts', icon: 'users' },
  { id: 'ai', label: 'Ask AI', icon: 'spark' },
  { id: 'duplicates', label: 'Duplicates', icon: 'copy' },
];

export function TopBar({
  meEmail,
  isAdmin,
  pendingCount,
  onOpenAdmin,
  onOpenAccount,
  activeTab,
  query,
  onQueryChange,
  onGoTab,
}: Props) {
  return (
    <header className="topbar">
      <button type="button" className="brand" onClick={() => onGoTab('contacts')} title="AI Contacts home">
        <BrandMark />
        <span className="brand__text">AI <span className="mark">Contacts</span></span>
      </button>

      <nav className="nav" aria-label="Main navigation">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onGoTab(t.id)}
            data-action={t.id === 'contacts' ? 'go-contacts' : undefined}
            className={`nav__item ${activeTab === t.id ? 'btn-pop is-active' : ''}`}
            aria-current={activeTab === t.id ? 'page' : undefined}
          >
            <Icon name={t.icon} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      <label className="search" htmlFor="global-search">
        <Icon name="search" />
        <input
          id="global-search"
          className="search__input"
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onFocus={() => onGoTab('contacts')}
          placeholder="Search name, phone, notes…"
          aria-label="Search contacts"
          autoComplete="off"
        />
        <kbd>Ctrl K</kbd>
      </label>

      {isAdmin && pendingCount > 0 && (
        <button type="button" className="btn-pop approvals-btn hide-sm" onClick={onOpenAdmin}>
          <Icon name="users" />
          <span>Approvals</span>
          <span className="status-pill is-pending" style={{ height: 19 }}>{pendingCount}</span>
        </button>
      )}

      <button
        type="button"
        className="acct-btn"
        onClick={onOpenAccount}
        title={`${meEmail} — account & settings`}
        aria-label="Account and settings"
      >
        <Avatar name={meEmail} photo={null} size={28} />
        {isAdmin && pendingCount > 0 && <span className="acct-btn__dot" aria-hidden="true" />}
      </button>
    </header>
  );
}
