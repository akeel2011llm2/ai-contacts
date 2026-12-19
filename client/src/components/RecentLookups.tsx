import { useState } from 'react';
import type { RecentSearch, ViewedNumber } from '../lib/api';
import { useCollapsed } from '../lib/ui';
import { Icon } from './Icon';

type Mode = 'searched' | 'viewed';

interface Props {
  searched: RecentSearch[];
  viewed: ViewedNumber[];
  onPick: (number: string) => void;
  onClear: (mode: Mode) => void;
}

function outcome(entry: RecentSearch): { label: string; tone: 'ok' | 'warn' | 'muted' } {
  if (entry.localMatchCount > 0) {
    let label = `Saved contact: ${entry.localName ?? 'Unnamed contact'}`;
    if (entry.localMatchCount > 1) label += ` +${entry.localMatchCount - 1} more`;
    if (
      entry.externalStatus === 'ok' &&
      entry.externalName &&
      entry.externalName.toLowerCase() !== (entry.localName ?? '').toLowerCase()
    ) {
      label += ` · ${entry.externalName} on ${entry.providerLabel}`;
    }
    return { label, tone: 'ok' };
  }
  if (entry.externalStatus === 'ok') {
    return entry.externalName
      ? { label: entry.externalName, tone: 'ok' }
      : { label: 'No name returned by Truecaller', tone: 'muted' };
  }
  if (entry.externalStatus === 'not_connected') {
    return { label: 'Truecaller not connected', tone: 'warn' };
  }
  if (entry.externalStatus === 'error') {
    return { label: entry.externalError || 'Caller ID lookup failed', tone: 'warn' };
  }
  return { label: 'No saved contact match', tone: 'muted' };
}

function timeAgo(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const seconds = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(t).toLocaleDateString();
}

export function RecentLookups({ searched, viewed, onPick, onClear }: Props) {
  const [mode, setMode] = useState<Mode>('searched');
  const [collapsed, toggleCollapsed] = useCollapsed('ui-recent-collapsed');
  const entries = mode === 'searched' ? searched : viewed;

  return (
    <section
      className={`card recent-card${collapsed ? ' is-collapsed' : ''}`}
      aria-label="Recent numbers"
    >
      <div className="recent-card__head">
        <div className="recent-card__title">
          <span className="eyebrow">Recent</span>
          <h2 className="section-title">Last 15 numbers</h2>
          {collapsed && (
            <span className="recent-card__summary">
              {searched.length} searched · {viewed.length} viewed
            </span>
          )}
        </div>
        <div className="recent-card__actions">
          {!collapsed && entries.length > 0 && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => onClear(mode)}>
              <Icon name="trash" /> Clear
            </button>
          )}
          <button
            type="button"
            className="collapse-btn"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand recent numbers' : 'Collapse recent numbers'}
            title={collapsed ? 'Expand' : 'Collapse'}
          >
            <Icon name="chev" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
      <div className="recent-tabs" role="tablist" aria-label="Recent number lists">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'searched'}
          className={`recent-tab${mode === 'searched' ? ' is-active' : ''}`}
          onClick={() => setMode('searched')}
        >
          Searched
          <span className="recent-tab__count">{searched.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'viewed'}
          className={`recent-tab${mode === 'viewed' ? ' is-active' : ''}`}
          onClick={() => setMode('viewed')}
        >
          Viewed
          <span className="recent-tab__count">{viewed.length}</span>
        </button>
      </div>

      {mode === 'searched' &&
        (searched.length === 0 ? (
          <p className="recent-empty">
            No searches yet. Type a phone number to look up who owns it — your last 15 searches
            will appear here.
          </p>
        ) : (
          <ul className="recent-list">
            {searched.map((entry) => {
              const result = outcome(entry);
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="recent-item"
                    onClick={() => onPick(entry.number)}
                    title={`Search ${entry.number} again`}
                  >
                    <span className="recent-item__icon" aria-hidden="true">
                      <Icon name="clock" />
                    </span>
                    <span className="recent-item__body">
                      <span className="recent-item__number">{entry.number}</span>
                      <span className={`recent-item__outcome is-${result.tone}`}>
                        {result.label}
                      </span>
                      <span className="recent-item__meta">
                        <span className="recent-provider">{entry.providerLabel}</span>
                        {entry.localMatchCount > 0 && entry.provider !== 'local' && (
                          <span className="recent-provider">My contacts</span>
                        )}
                        {entry.externalSpam && (
                          <span className="status-pill callerid-spam">Spam</span>
                        )}
                        <span className="recent-item__time">
                          <time
                            dateTime={entry.at}
                            title={new Date(entry.at).toLocaleString()}
                          >
                            {timeAgo(entry.at)}
                          </time>
                        </span>
                      </span>
                    </span>
                    <span className="recent-item__go" aria-hidden="true">
                      <Icon name="chev" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ))}

      {mode === 'viewed' &&
        (viewed.length === 0 ? (
          <p className="recent-empty">
            No viewed numbers yet. Open a contact or tap a phone number to dial — numbers you
            explore or dial will appear here.
          </p>
        ) : (
          <ul className="recent-list">
            {viewed.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className="recent-item"
                  onClick={() => onPick(entry.number)}
                  title={`Search ${entry.number}`}
                >
                  <span
                    className={`recent-item__icon is-${entry.source}`}
                    aria-hidden="true"
                  >
                    <Icon name={entry.source === 'dialed' ? 'phone' : 'user'} />
                  </span>
                  <span className="recent-item__body">
                    <span className="recent-item__number">{entry.number}</span>
                    <span
                      className={`recent-item__outcome${entry.name ? ' is-ok' : ' is-muted'}`}
                    >
                      {entry.name ?? 'Unknown name'}
                    </span>
                    <span className="recent-item__meta">
                      <span className={`recent-source is-${entry.source}`}>
                        {entry.source === 'dialed' ? 'Dialed' : 'Explored'}
                      </span>
                      <span className="recent-item__time">
                        <time dateTime={entry.at} title={new Date(entry.at).toLocaleString()}>
                          {timeAgo(entry.at)}
                        </time>
                      </span>
                    </span>
                  </span>
                  <span className="recent-item__go" aria-hidden="true">
                    <Icon name="chev" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ))}
        </>
      )}
    </section>
  );
}
