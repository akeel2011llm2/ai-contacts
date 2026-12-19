import { useEffect, useRef, useState } from 'react';
import { api, type AiSearchHit, type AiStatusPayload, type AiUnderstood } from '../lib/api';
import { contactLabel, toast } from '../lib/ui';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

interface Props {
  onOpenContact: (gId: string) => void;
  selectedId: string | null;
  status: AiStatusPayload | null;
  onRefreshStatus: () => Promise<void> | void;
  onSetStatus: (status: AiStatusPayload) => void;
  deletedIds: ReadonlySet<string>;
  selectionMode: boolean;
  selectedIds: Set<string>;
  onToggleSelectionMode: () => void;
  onToggleSelect: (gId: string, name: string | null) => void;
  onCancelSelection: () => void;
}

interface Settings {
  provider: string;
  chatModel: string;
  embedModel: string;
}

export function AiPanel({
  onOpenContact,
  selectedId,
  status,
  onRefreshStatus,
  onSetStatus,
  deletedIds,
  selectionMode,
  selectedIds,
  onToggleSelectionMode,
  onToggleSelect,
  onCancelSelection,
}: Props) {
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDetailsElement>(null);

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

  // Drop deleted contacts from the visible results after a delete.
  useEffect(() => {
    if (deletedIds.size === 0) return;
    setHits((prev) => {
      if (!prev) return prev;
      const next = prev.filter((h) => !deletedIds.has(h.g_id));
      return next.length === prev.length ? prev : next;
    });
  }, [deletedIds]);

  const needEmbed = status ? status.embedded < status.totalContacts : false;

  const doEmbed = async () => {
    setEmbedding(true);
    setError(null);
    try {
      await api.aiEmbed();
      await onRefreshStatus();
      toast('AI index rebuilt');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEmbedding(false);
    }
  };

  const ask = async () => {
    if (!prompt.trim()) return;
    if (selectionMode) onCancelSelection();
    setBusy(true);
    setError(null);
    setHits(null);
    setAnswer(null);
    setUnderstood(null);
    try {
      const res = await api.aiAsk(prompt.trim());
      setAnswer(res.answer);
      setHits(res.contacts);
      setUnderstood(res.understood ?? null);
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
      toast('AI settings saved');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const openSettings = () => {
    setSettingsOpen(true);
    window.requestAnimationFrame(() => {
      settingsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <>
      <div className="page-head is-fresh">
        <div className="page-head__row">
          <h1 className="page-title">Ask AI</h1>
          {status && (
            <button type="button" className="btn-ghost btn-sm" onClick={openSettings}>
              <Icon name="settings" /> AI settings
            </button>
          )}
        </div>
        <p className="page-sub">Ask in plain language — the AI searches names, notes and details across your own contacts.</p>
      </div>

      <div className="sheet-stack">
        {status && !status.active && (
          <div className="callout callout--warn" style={{ margin: 0 }}>
            <span className="callout__icon"><Icon name="alert" /></span>
            <div>
              <div className="callout__title">AI is not available</div>
              <p>{status.error ?? 'No AI provider is configured. Open AI settings to choose one.'}</p>
            </div>
          </div>
        )}

        {needEmbed && status?.active && (
          <div className="callout callout--info" style={{ margin: 0 }}>
            <span className="callout__icon"><Icon name="info" /></span>
            <div>
              <div className="callout__title">AI index incomplete</div>
              <p>
                {status.embedded} of {status.totalContacts} contacts indexed. Open{' '}
                <button type="button" className="link-btn" onClick={openSettings}>AI settings</button>{' '}
                to finish indexing.
              </p>
            </div>
          </div>
        )}

        <section className="card ai-prompt-card">
          <label className="eyebrow" htmlFor="ai-prompt">What do you want to know?</label>
          <textarea
            id="ai-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void ask();
            }}
            rows={3}
            style={{ marginTop: 8 }}
            placeholder={needEmbed ? 'Build the AI index in settings first, then ask…' : 'e.g. “who do I call about my car insurance?”'}
            className="field"
          />
          <div className="ai-actions">
            <button
              type="button"
              onClick={() => void ask()}
              disabled={busy || needEmbed || !prompt.trim()}
              className="btn-pop"
            >
              <Icon name="spark" /> {busy ? 'Thinking…' : 'Ask AI'}
            </button>
          </div>
          <p className="ai-hint">Ctrl+Enter asks. The answer is written from your own contacts, with sources below.</p>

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
                    onClick={onToggleSelectionMode}
                    title={selectionMode ? 'Stop selecting' : 'Select results to delete'}
                  >
                    <Icon name={selectionMode ? 'x' : 'check'} />{' '}
                    {selectionMode ? 'Cancel' : 'Select'}
                  </button>
                )}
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
            {selectionMode && hits.length > 0 && (
              <p className="select-hint">
                Tap results to select them for deletion, then use the bar below.
              </p>
            )}
            {hits.length === 0 ? (
              <p style={{ marginTop: 8, fontSize: 12, color: 'var(--muted)' }}>No matches found.</p>
            ) : (
              <div className="match-list">
                {hits.map((h) => {
                  const active = selectedId === h.g_id;
                  const checked = selectedIds.has(h.g_id);
                  const label = contactLabel(h);
                  return (
                    <button
                      key={h.g_id}
                      type="button"
                      onClick={() =>
                        selectionMode
                          ? onToggleSelect(h.g_id, label)
                          : onOpenContact(h.g_id)
                      }
                      className={`contact-item match-item ${active && !selectionMode ? 'is-active' : ''} ${selectionMode ? 'is-selecting' : ''} ${checked ? 'is-checked' : ''}`}
                      aria-pressed={selectionMode ? checked : active}
                      aria-label={selectionMode ? `${checked ? 'Deselect' : 'Select'} ${label}` : undefined}
                    >
                      {selectionMode && (
                        <span
                          className={`select-box ${checked ? 'is-checked' : ''}`}
                          aria-hidden="true"
                        >
                          {checked && <Icon name="check" />}
                        </span>
                      )}
                      <Avatar
                        name={h.name}
                        photo={h.photo_url}
                        size={selectionMode ? 28 : 30}
                        active={!selectionMode && active}
                      />
                      <span className="contact-item__body">
                        <span className="contact-item__name" style={{ display: 'block' }}>{label}</span>
                        <span className="contact-item__sub" style={{ display: 'block' }}>
                          {h.phones.map((p) => p.value).join(' · ') || h.emails.map((e) => e.value).join(' · ') || '—'}
                        </span>
                      </span>
                      <span className={`tag tag--sm ${active && !selectionMode ? 'tag--sand' : 'tag--sky'}`}>{h.via}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {status && settings && (
          <details
            className="card ai-settings"
            ref={settingsRef}
            open={settingsOpen}
            onToggle={(e) => setSettingsOpen((e.currentTarget as HTMLDetailsElement).open)}
          >
            <summary>
              <Icon name="chev" /> AI settings &amp; index
              <span className="spacer" />
              <span style={{ fontSize: 10.5, fontWeight: 400, color: 'var(--muted)' }}>
                {status.active ? status.active.chatModel : 'not configured'}
              </span>
            </summary>
            <div className="ai-settings__body">
              <div className="account-lines">
                <div className="account-line">
                  <span>Provider</span>
                  <strong>{status.active?.label ?? '—'}</strong>
                </div>
                <div className="account-line">
                  <span>Embedding model</span>
                  <strong>{status.active?.embedModel ?? '—'}</strong>
                </div>
                <div className="account-line">
                  <span>Indexed</span>
                  <strong>{status.embedded} / {status.totalContacts}</strong>
                </div>
              </div>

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

              <div className="ai-index">
                <span className="eyebrow">AI index</span>
                <p className="ai-hint">
                  {needEmbed
                    ? `${status.totalContacts - status.embedded} contact${status.totalContacts - status.embedded === 1 ? '' : 's'} still need indexing.`
                    : 'All contacts are indexed. Re-indexing is only needed after changing the embedding model.'}
                </p>
                <button
                  type="button"
                  onClick={() => void doEmbed()}
                  disabled={embedding || !status.active || status.totalContacts === 0}
                  className={needEmbed ? 'btn-pop btn-sm' : 'btn-ghost btn-sm'}
                >
                  <Icon name="refresh" /> {embedding ? 'Embedding…' : needEmbed ? 'Build AI index' : 'Re-index all'}
                </button>
                <p className="ai-hint">Indexing sends contact text to the AI provider and uses AI usage.</p>
              </div>
            </div>
          </details>
        )}
      </div>
    </>
  );
}
