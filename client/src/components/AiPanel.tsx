import { useEffect, useState } from 'react';
import { api, type AiSearchHit, type AiStatusPayload, type AiUnderstood } from '../lib/api';
import { toast } from '../lib/ui';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

interface Props {
  onOpenContact: (gId: string) => void;
  selectedId: string | null;
  status: AiStatusPayload | null;
  onRefreshStatus: () => Promise<void> | void;
  onSetStatus: (status: AiStatusPayload) => void;
}

interface Settings {
  provider: string;
  chatModel: string;
  embedModel: string;
}

export function AiPanel({ onOpenContact, selectedId, status, onRefreshStatus, onSetStatus }: Props) {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hits, setHits] = useState<AiSearchHit[] | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [understood, setUnderstood] = useState<AiUnderstood | null>(null);
  const [embedding, setEmbedding] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!status) return;
    const resolvedId = status.active?.id ?? status.selectedProvider ?? status.providers[0]?.id ?? '';
    const info = status.providers.find((p) => p.id === resolvedId);
    setSettings({
      provider: status.selectedProvider,
      chatModel: info?.chatModel ?? '',
      embedModel: info?.embedModel ?? '',
    });
  }, [status]);

  const needEmbed = status ? status.embedded < status.totalContacts : false;

  const doEmbed = async () => {
    setEmbedding(true);
    setError(null);
    try {
      await api.aiEmbed();
      await onRefreshStatus();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEmbedding(false);
    }
  };

  const run = async (mode: 'search' | 'ask') => {
    if (!prompt.trim()) return;
    setBusy(true);
    setError(null);
    setHits(null);
    setAnswer(null);
    setUnderstood(null);
    try {
      if (mode === 'search') {
        const res = await api.aiSearch(prompt.trim());
        setHits(res.contacts);
      } else {
        const res = await api.aiAsk(prompt.trim());
        setAnswer(res.answer);
        setHits(res.contacts);
        setUnderstood(res.understood ?? null);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const exportResults = async () => {
    if (!hits || hits.length === 0) return;
    setExporting(true);
    setError(null);
    try {
      await api.exportContactsXlsx({
        ids: hits.map((h) => h.g_id),
        query: prompt.trim() || undefined,
      });
      toast(`${hits.length} result${hits.length === 1 ? '' : 's'} exported to Excel`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const selectedInfo = settings && status ? status.providers.find((p) => p.id === settings.provider) ?? null : null;
  const chatOptions = selectedInfo?.chatModels ?? [];
  const embedOptions = selectedInfo?.embedModels ?? [];
  const chatValue = settings && chatOptions.includes(settings.chatModel) ? settings.chatModel : chatOptions[0] ?? '';
  const embedValue = settings && embedOptions.includes(settings.embedModel) ? settings.embedModel : embedOptions[0] ?? '';

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.aiSettings(settings.provider, chatValue || undefined, embedValue || undefined);
      onSetStatus(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="page-head is-fresh">
        <h1 className="page-title">Ask AI</h1>
        <p className="page-sub">Ask in plain language — the AI searches names, notes and details across your own contacts.</p>
      </div>

      <div className="sheet-stack">
        <section className="card ai-status-card">
          {status?.active ? (
            <div className="ai-status-row">
              <div className="ai-model">
                <strong>{status.active.label}</strong>
                <div title={`${status.active.chatModel} · ${status.active.embedModel}`}>
                  {status.active.chatModel} · {status.active.embedModel}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void doEmbed()}
                disabled={embedding}
                className={needEmbed ? 'btn-pop btn-sm' : 'btn-ghost btn-sm'}
                title="Re-index all contacts with the current embedding model"
              >
                <Icon name="refresh" /> {embedding ? 'Embedding…' : needEmbed ? 'Embed contacts' : 'Re-index'}
              </button>
            </div>
          ) : (
            <p style={{ fontSize: 12, color: 'var(--warn-ink)' }}>{status?.error ?? 'Loading AI status…'}</p>
          )}
          {needEmbed && status?.active && (
            <p className="ai-hint">
              {status.totalContacts === 0
                ? 'Sync your contacts first, then build the AI index.'
                : `${status.totalContacts - status.embedded} contact${status.totalContacts - status.embedded === 1 ? '' : 's'} still need indexing before AI answers are available.`}
            </p>
          )}
        </section>

        <section className="card ai-prompt-card">
          <label className="eyebrow" htmlFor="ai-prompt">What do you want to know?</label>
          <textarea
            id="ai-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void run('ask');
            }}
            rows={3}
            style={{ marginTop: 8 }}
            placeholder={needEmbed ? 'Embed contacts first, then ask…' : 'e.g. “who do I call about my car insurance?”'}
            className="field"
          />
          <div className="ai-actions">
            <button
              type="button"
              onClick={() => void run('search')}
              disabled={busy || needEmbed || !prompt.trim()}
              className="btn-ghost"
            >
              <Icon name="search" /> {busy ? 'Working…' : 'AI Search'}
            </button>
            <button
              type="button"
              onClick={() => void run('ask')}
              disabled={busy || needEmbed || !prompt.trim()}
              className="btn-pop"
            >
              <Icon name="spark" /> {busy ? 'Thinking…' : 'Ask AI'}
            </button>
          </div>
          <p className="ai-hint">Ctrl+Enter asks AI. Search finds contacts; Ask AI writes a short answer with sources.</p>

          {error && (
            <div className="callout callout--warn" style={{ marginTop: 10, marginBottom: 0 }}>
              <span className="callout__icon"><Icon name="alert" /></span>
              <div><div className="callout__title">Error</div><p>{error}</p></div>
            </div>
          )}

          {understood && (
            <div className="callout callout--info ai-understood" style={{ marginBottom: 0 }}>
              <span className="callout__icon"><Icon name="info" /></span>
              <div>
                <div className="callout__title">Understood as</div>
                <div className="ai-understood">
                  {understood.filters.map((f) => `${f.type} “${f.value}”`).join(', ')}
                  {understood.searchTerms.length > 0
                    ? `${understood.filters.length ? ' · ' : ''}terms “${understood.searchTerms.join(' ')}”`
                    : ''}
                </div>
              </div>
            </div>
          )}
        </section>

        {answer && (
          <section className="card answer-card">
            <span className="eyebrow answer-card__label"><Icon name="spark" /> Answer</span>
            <p className="answer-text">{answer}</p>
          </section>
        )}

        {hits && (
          <section className="card card-pad">
            <div className="section-head">
              <h2 className="section-title">Matches</h2>
              <div className="gap-row">
                <span className="tag tag--sand tag--sm">
                  {hits.length} result{hits.length === 1 ? '' : 's'}
                </span>
                {hits.length > 0 && (
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() => void exportResults()}
                    disabled={exporting}
                    title="Download these results as an Excel workbook"
                  >
                    <Icon name="table" /> {exporting ? 'Exporting…' : 'Excel'}
                  </button>
                )}
              </div>
            </div>
            {hits.length === 0 ? (
              <p style={{ marginTop: 8, fontSize: 12, color: 'var(--muted)' }}>No matches found.</p>
            ) : (
              <div className="match-list">
                {hits.map((h) => (
                  <button
                    key={h.g_id}
                    type="button"
                    onClick={() => onOpenContact(h.g_id)}
                    className={`contact-item match-item ${selectedId === h.g_id ? 'is-active' : ''}`}
                  >
                    <Avatar name={h.name} photo={h.photo_url} size={30} active={selectedId === h.g_id} />
                    <span className="contact-item__body">
                      <span className="contact-item__name" style={{ display: 'block' }}>{h.name ?? '(no name)'}</span>
                      <span className="contact-item__sub" style={{ display: 'block' }}>
                        {h.phones.map((p) => p.value).join(' · ') || h.emails.map((e) => e.value).join(' · ') || '—'}
                      </span>
                    </span>
                    <span className={`tag tag--sm ${selectedId === h.g_id ? 'tag--sand' : 'tag--sky'}`}>{h.via}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {status && settings && (
          <details className="card ai-settings">
            <summary>
              <Icon name="chev" /> AI settings
              <span className="spacer" />
              <span style={{ fontSize: 10.5, fontWeight: 400, color: 'var(--muted)' }}>provider &amp; models</span>
            </summary>
            <div className="ai-settings__body">
              <label className="setting-row">
                <span>Provider</span>
                <select
                  value={settings.provider}
                  onChange={(e) => {
                    const id = e.target.value;
                    const info = status.providers.find((p) => p.id === id);
                    setSettings((s) =>
                      s ? { ...s, provider: id, chatModel: info?.chatModel ?? '', embedModel: info?.embedModel ?? '' } : s,
                    );
                  }}
                  className="field field--sm"
                >
                  <option value="auto">Auto (first available)</option>
                  {status.providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                      {p.available ? '' : ' — offline'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="setting-row">
                <span>Chat model</span>
                <select
                  value={chatValue}
                  onChange={(e) => setSettings((s) => (s ? { ...s, chatModel: e.target.value } : s))}
                  className="field field--sm"
                >
                  {chatOptions.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label className="setting-row">
                <span>Embed model</span>
                <select
                  value={embedValue}
                  onChange={(e) => setSettings((s) => (s ? { ...s, embedModel: e.target.value } : s))}
                  className="field field--sm"
                >
                  {embedOptions.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </label>
              <div>
                <button type="button" onClick={() => void save()} disabled={saving} className="btn-pop btn-sm">
                  {saving ? 'Saving…' : 'Save settings'}
                </button>
              </div>
            </div>
          </details>
        )}
      </div>
    </>
  );
}
