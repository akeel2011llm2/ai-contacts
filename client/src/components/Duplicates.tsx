import { useEffect, useState } from 'react';
import { api, type DuplicatesResponse } from '../lib/api';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

interface Props {
  onOpenContact: (gId: string) => void;
  selectedId: string | null;
}

export function Duplicates({ onOpenContact, selectedId }: Props) {
  const [data, setData] = useState<DuplicatesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .duplicates()
      .then(setData)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <div className="page-head is-fresh">
        <h1 className="page-title">Duplicates</h1>
        <p className="page-sub">
          {data
            ? `${data.groupCount} group${data.groupCount === 1 ? '' : 's'} · ${data.contactCount} contacts share a phone number or email.`
            : 'Scanning contacts for shared phone numbers and emails…'}
        </p>
      </div>

      <div className="sheet-stack">
        {loading && (
          <section className="card card-pad">
            <p style={{ fontSize: 12.5, color: 'var(--muted)' }}>Scanning contacts…</p>
          </section>
        )}
        {error && (
          <div className="callout callout--warn" style={{ margin: 0 }}>
            <span className="callout__icon"><Icon name="alert" /></span>
            <div><div className="callout__title">Could not load duplicates</div><p>{error}</p></div>
          </div>
        )}
        {!loading && !error && data && data.groups.length === 0 && (
          <section className="card card-pad" style={{ textAlign: 'center', paddingBlock: 28 }}>
            <span className="tag tag--mint" style={{ marginBottom: 10 }}><Icon name="check" /> All clean</span>
            <h2 className="section-title">No duplicates found</h2>
            <p style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>
              Every contact has a unique phone number and email address.
            </p>
          </section>
        )}
        {!loading && !error && data && data.groups.length > 0 && (
          <div className="dup-list" style={{ marginTop: 0 }}>
            {data.groups.map((g) => (
              <section key={g.key} className="card dup-group">
                <div className="dup-group__head">
                  <span className="tag tag--sand tag--sm">
                    <Icon name={g.kind === 'phone' ? 'phone' : 'mail'} />
                    {g.kind === 'phone' ? 'Same number' : 'Same email'}
                  </span>
                  <span className="muted" style={{ fontSize: 10.5 }}>{g.members.length} contacts</span>
                </div>
                <div className="dup-members">
                  {g.members.map((m) => {
                    const shared = g.kind === 'phone' ? m.phones[0] : m.emails[0];
                    const active = m.contact.g_id === selectedId;
                    return (
                      <button
                        key={m.contact.g_id}
                        type="button"
                        onClick={() => onOpenContact(m.contact.g_id)}
                        className={`contact-item ${active ? 'is-active' : ''}`}
                      >
                        <Avatar name={m.contact.name} photo={m.contact.photo_url} size={28} active={active} />
                        <span className="contact-item__body">
                          <span className="contact-item__name" style={{ display: 'block' }}>
                            {m.contact.name ?? '(unnamed)'}
                          </span>
                        </span>
                        {shared && <span className="dup-shared">{shared}</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
