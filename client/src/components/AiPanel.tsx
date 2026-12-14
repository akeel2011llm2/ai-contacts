import { useEffect, useState } from 'react';
import { api, type AiSearchHit } from '../lib/api';
import { Avatar } from './Avatar';

interface Props {
  onOpenContact: (gId: string) => void;
  selectedId: string | null;
}

interface Status {
  active: { id: string; label: string; chatModel: string; embedModel: string } | null;
  error: string | null;
  embedded: number;
  totalContacts: number;
}

export function AiPanel({ onOpenContact, selectedId }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hits, setHits] = useState<AiSearchHit[] | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [embedding, setEmbedding] = useState(false);

  const refreshStatus = () => api.aiStatus().then(setStatus).catch(() => {});
  useEffect(() => {
    refreshStatus();
  }, []);

  const needEmbed = status ? status.embedded < status.totalContacts : false;

  const doEmbed = async () => {
    setEmbedding(true);
    setError(null);
    try {
      await api.aiEmbed();
      refreshStatus();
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
    try {
      if (mode === 'search') {
        const res = await api.aiSearch(prompt.trim());
        setHits(res.contacts);
      } else {
        const res = await api.aiAsk(prompt.trim());
        setAnswer(res.answer);
        setHits(res.contacts);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto p-3">
      {/* status */}
      <div className="mb-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs">
        {status?.active ? (
          <>
            <p className="font-medium text-stone-700">
              🧠 {status.active.label}
              <span className="ml-2 text-stone-400">
                {status.active.chatModel} · {status.active.embedModel}
              </span>
            </p>
            <p className="mt-1 text-stone-500">
              {status.embedded} / {status.totalContacts} contacts embedded
            </p>
            {needEmbed && (
              <button
                onClick={doEmbed}
                disabled={embedding}
                className="mt-2 rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {embedding ? 'Embedding…' : 'Embed all contacts'}
              </button>
            )}
          </>
        ) : (
          <p className="text-amber-700">
            {status?.error ?? 'Loading…'}
          </p>
        )}
      </div>

      {/* prompt */}
      <div className="flex gap-2">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void run('ask');
          }}
          rows={2}
          placeholder={
            needEmbed
              ? 'Embed contacts first, then ask…'
              : 'e.g. “who do I call about my car insurance?”'
          }
          className="flex-1 resize-none rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
        />
      </div>
      <div className="mt-2 flex gap-2">
        <button
          onClick={() => run('search')}
          disabled={busy || needEmbed}
          className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50 disabled:opacity-40"
        >
          🔎 AI Search
        </button>
        <button
          onClick={() => run('ask')}
          disabled={busy || needEmbed}
          className="flex-1 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-40"
        >
          💬 Ask AI
        </button>
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      )}

      {answer && (
        <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-500">Answer</p>
          <p className="whitespace-pre-wrap text-sm text-stone-800">{answer}</p>
        </div>
      )}

      {hits && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-400">
            {hits.length} match{hits.length === 1 ? '' : 'es'}
          </p>
          <div className="flex flex-col gap-1">
            {hits.map((h) => (
              <button
                key={h.g_id}
                onClick={() => onOpenContact(h.g_id)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-indigo-50 ${
                  selectedId === h.g_id ? 'bg-indigo-50' : ''
                }`}
              >
                <Avatar name={h.name} photo={h.photo_url} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-stone-800">{h.name ?? '(no name)'}</p>
                  <p className="truncate text-xs text-stone-500">
                    {h.phones.map((p) => p.value).join(' · ') || h.emails.map((e) => e.value).join(' · ') || '—'}
                  </p>
                </div>
                <span className="shrink-0 text-[10px] uppercase tracking-wide text-stone-400">{h.via}</span>
              </button>
            ))}
            {hits.length === 0 && <p className="text-sm text-stone-400">No matches found.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
