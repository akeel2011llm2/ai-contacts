import { useCollapsed } from '../lib/ui';
import type {
  CallerIdProviderId,
  CallerIdStatus,
  CallerIdentity,
  ExternalLookup,
  ExternalProviderId,
} from '../lib/api';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

const SHORT_LABEL: Record<CallerIdProviderId, string> = {
  local: 'My contacts',
  benojir: 'Truecaller Lite',
  truecallerjs: 'TruecallerJS',
};

interface PanelProps {
  status: CallerIdStatus | null;
  external: ExternalLookup | null;
  loading: boolean;
  error?: string | null;
  onSelect: (provider: CallerIdProviderId) => void;
  onOpenSettings: (provider?: ExternalProviderId) => void;
}

export function CallerIdPanel({
  status,
  external,
  loading,
  error,
  onSelect,
  onOpenSettings,
}: PanelProps) {
  const selected = status?.selected ?? 'local';
  const selectedInfo = status?.providers.find((p) => p.id === selected) ?? null;
  const isExternal = selected === 'benojir' || selected === 'truecallerjs';
  const [collapsed, toggleCollapsed] = useCollapsed('ui-callerid-collapsed');

  return (
    <section
      className={`card callerid-panel${collapsed ? ' is-collapsed' : ''}`}
      aria-label="Caller ID lookup"
    >
      <div className="callerid-panel__head">
        <div className="callerid-panel__title">
          <span className="eyebrow">Caller ID identifier</span>
          <h2 className="section-title">Who owns this number?</h2>
          {collapsed && status && (
            <span className="callerid-panel__summary">
              {SHORT_LABEL[selected]}
              {isExternal
                ? selectedInfo?.connected
                  ? ' · connected'
                  : ' · not connected'
                : ''}
            </span>
          )}
        </div>
        <div className="callerid-panel__actions">
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => onOpenSettings(isExternal ? selected : undefined)}
          >
            <Icon name="settings" /> Manage
          </button>
          <button
            type="button"
            className="collapse-btn"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand Caller ID panel' : 'Collapse Caller ID panel'}
            title={collapsed ? 'Expand' : 'Collapse'}
          >
            <Icon name="chev" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
      {status ? (
        <div className="provider-pills" role="radiogroup" aria-label="Identifier provider">
          {status.providers.map((p) => {
            const active = p.id === selected;
            const dotClass =
              p.id === 'local'
                ? 'is-connected'
                : p.connected
                  ? 'is-connected'
                  : 'is-off';
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`provider-pill ${active ? 'is-active' : ''}`}
                title={`${p.label} — ${p.description}`}
                onClick={() => {
                  if (!active) onSelect(p.id);
                }}
              >
                <span className={`provider-pill__dot ${dotClass}`} aria-hidden="true" />
                {SHORT_LABEL[p.id]}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="callerid-state">
          <Icon name="refresh" className="spin" /> Loading identifier providers…
        </div>
      )}

      {selectedInfo?.description && (
        <p className="callerid-provider-desc">
          {selectedInfo.description}
          {selectedInfo.sourceUrl && (
            <>
              {' '}
              <a href={selectedInfo.sourceUrl} target="_blank" rel="noreferrer">
                View source
              </a>
            </>
          )}
        </p>
      )}

      {status && !isExternal && (
        <p className="callerid-local-note">
          Searching names and numbers saved in your own contact list. Local matches are listed
          in the contacts list. Pick <b>Truecaller Lite</b> or <b>TruecallerJS</b> above to
          identify unknown numbers too.
        </p>
      )}

      {isExternal && status && (
        <div className="callerid-external">
          {loading && (
            <div className="callerid-state">
              <Icon name="refresh" className="spin" /> Checking caller ID for this number…
            </div>
          )}

          {!loading && error && !external && (
            <div className="callout callout--warn" style={{ margin: 0 }}>
              <span className="callout__icon">
                <Icon name="alert" />
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="callout__title">Caller ID lookup failed</div>
                <p>{error}</p>
              </div>
            </div>
          )}

          {!loading && external?.status === 'not_connected' && (
            <div className="callerid-connect">
              <div>
                <strong>{external.providerLabel}</strong> is not connected yet. Connect your own
                Truecaller account with a one-time code to look up unknown numbers.
              </div>
              <button
                type="button"
                className="btn-pop btn-sm"
                onClick={() => onOpenSettings(external.provider)}
              >
                <Icon name="phone" /> Connect
              </button>
            </div>
          )}

          {!loading && external?.status === 'error' && (
            <div className="callout callout--warn" style={{ margin: 0 }}>
              <span className="callout__icon">
                <Icon name="alert" />
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="callout__title">{external.providerLabel}</div>
                <p>{external.error || 'No caller ID result was returned for this number.'}</p>
              </div>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => onOpenSettings(external.provider)}
              >
                Settings
              </button>
            </div>
          )}

          {!loading && external?.status === 'ok' && external.identity && (
            <IdentityCard
              identity={external.identity}
              providerLabel={external.providerLabel}
              sourceUrl={selectedInfo?.sourceUrl ?? null}
            />
          )}
        </div>
      )}
        </>
      )}
    </section>
  );
}

function providerSourceLabel(sourceUrl: string | null): string | null {
  if (!sourceUrl) return null;
  const match = sourceUrl.match(/github\.com\/([^/]+\/[^/#?]+)/i);
  return match ? `github.com/${match[1]}` : sourceUrl;
}

function IdentityCard({
  identity,
  providerLabel,
  sourceUrl,
}: {
  identity: CallerIdentity;
  providerLabel: string;
  sourceUrl: string | null;
}) {
  const displayName = identity.name || identity.altName || identity.names[0] || 'Unknown caller';
  const altName =
    identity.altName && identity.altName.toLowerCase() !== displayName.toLowerCase()
      ? identity.altName
      : null;
  const otherNames = identity.otherNames.filter(
    (n) =>
      n.toLowerCase() !== displayName.toLowerCase() &&
      (!altName || n.toLowerCase() !== altName.toLowerCase()),
  );
  const spam = identity.spam;
  const spamFlagged = Boolean(spam?.isSpam);
  const spamScore = spam?.score ?? null;

  const addressLines = identity.addresses
    .map((a) => {
      const line = [a.city, a.countryCode].filter(Boolean).join(', ');
      if (line) return { text: line, type: a.type };
      if (a.timeZone || a.type) return { text: a.timeZone || a.type || '', type: a.timeZone ? a.type : null };
      return null;
    })
    .filter((x): x is { text: string; type: string | null } => Boolean(x && x.text));

  const hasGrid =
    identity.phones.length > 0 ||
    identity.emails.length > 0 ||
    addressLines.length > 0 ||
    identity.tags.length > 0 ||
    identity.badges.length > 0;

  const source = providerSourceLabel(sourceUrl);

  return (
    <article
      className="callerid-card"
      aria-label="Caller ID result"
      data-contact-name={displayName}
    >
      <div className="callerid-card__hero">
        <Avatar name={displayName} photo={identity.photoUrl} size={54} active />
        <div className="callerid-card__body">
          <h3 className="callerid-card__name">{displayName}</h3>
          {altName && (
            <p className="callerid-card__alt">
              Also known as <strong>{altName}</strong>
            </p>
          )}
          {(spamFlagged || (spam && spamScore !== null)) && (
            <div className="callerid-card__tags">
              {spamFlagged ? (
                <span className="status-pill callerid-spam">
                  {spam?.type || 'Reported spam'}
                  {spamScore !== null ? ` · ${spamScore}` : ''}
                </span>
              ) : (
                <span className="status-pill callerid-safe">
                  Not reported as spam{spamScore !== null ? ` · ${spamScore}` : ''}
                </span>
              )}
              {identity.tags.map((tag) => (
                <span key={`tag-${tag}`} className="tag tag--sm">
                  {tag}
                </span>
              ))}
              {identity.badges.map((badge) => (
                <span key={`badge-${badge}`} className="tag tag--sm tag--violet">
                  {badge}
                </span>
              ))}
            </div>
          )}
          {!(spamFlagged || (spam && spamScore !== null)) &&
            (identity.tags.length > 0 || identity.badges.length > 0) && (
              <div className="callerid-card__tags">
                {identity.tags.map((tag) => (
                  <span key={`tag-${tag}`} className="tag tag--sm">
                    {tag}
                  </span>
                ))}
                {identity.badges.map((badge) => (
                  <span key={`badge-${badge}`} className="tag tag--sm tag--violet">
                    {badge}
                  </span>
                ))}
              </div>
            )}
        </div>
      </div>

      {otherNames.length > 0 && (
        <div>
          <div className="callerid-field__label">Other names</div>
          <div className="callerid-card__tags" style={{ marginBlockStart: 6 }}>
            {otherNames.map((name) => (
              <span key={name} className="callerid-other-name">
                {name}
              </span>
            ))}
          </div>
        </div>
      )}

      {hasGrid && (
        <div className="callerid-card__grid">
          {identity.phones.length > 0 && (
            <div>
              <div className="callerid-field__label">Phone numbers</div>
              <div className="callerid-field__values">
                {identity.phones.map((phone) => (
                  <div key={`${phone.value}-${phone.type ?? ''}`} className="callerid-field__row">
                    <a href={`tel:${phone.value.replace(/[^\d+]/g, '')}`}>{phone.value}</a>
                    {phone.type && <span className="callerid-type">{phone.type}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {identity.emails.length > 0 && (
            <div>
              <div className="callerid-field__label">Email</div>
              <div className="callerid-field__values">
                {identity.emails.map((email) => (
                  <div key={email.value} className="callerid-field__row">
                    <a href={`mailto:${email.value}`}>{email.value}</a>
                    {(email.service || email.type || email.caption) && (
                      <span className="callerid-type">
                        {[email.service, email.caption, email.type].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {addressLines.length > 0 && (
            <div>
              <div className="callerid-field__label">Address</div>
              <div className="callerid-field__values">
                {addressLines.map((addr, i) => (
                  <div key={`${addr.text}-${i}`} className="callerid-field__row">
                    {addr.text}
                    {addr.type && <span className="callerid-type">{addr.type}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="callerid-card__foot">
        <span>via {providerLabel} · unofficial Truecaller data</span>
        {sourceUrl ? (
          <a href={sourceUrl} target="_blank" rel="noreferrer">
            {source || 'Source'}
          </a>
        ) : (
          <span>May be incomplete or outdated</span>
        )}
      </div>
    </article>
  );
}
