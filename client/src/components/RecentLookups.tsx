import type { RecentSearch } from '../lib/api';
import { Icon } from './Icon';

interface Props {
  entries: RecentSearch[];
  onPick: (number: string) => void;
  onClear: () => void;
  compact?: boolean;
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

export function RecentLookups({ entries, onPick, onClear, compact = false }: Props) {
  return (
    <section
      className={`card recent-card${compact ? ' is-compact' : ''}`}
      aria-label="Recent searches"
    >
      <div className="recent-card__head">
        <div>
          <span className="eyebrow">Recent</span>
          <h2 className="section-title">Last 15 searches</h2>
        </div>
        {entries.length > 0 && (
          <button type="button" className="btn-ghost btn-sm" onClick={onClear}>
            <Icon name="trash" /> Clear
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <p className="recent-empty">
          No searches yet. Type a phone number to look up who owns it — your last 15 lookups
          will appear here.
        </p>
      ) : (
        <ul className="recent-list">
          {entries.map((entry) => {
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
      )}
    </section>
  );
}
