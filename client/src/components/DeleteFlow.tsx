import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export interface DeleteTarget {
  gId: string;
  name: string | null;
}

/** Sticky bar shown while picking contacts to delete. */
export function SelectionBar({
  count,
  onDelete,
  onCancel,
}: {
  count: number;
  onDelete: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="select-bar" role="region" aria-label="Selected contacts">
      <span className="select-bar__count">
        <span className="select-bar__dot" aria-hidden="true" />
        {count} selected
      </span>
      <div className="select-bar__actions">
        <button type="button" className="btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-pop btn-sm select-bar__danger"
          onClick={onDelete}
          disabled={count === 0}
        >
          <Icon name="trash" /> Delete
        </button>
      </div>
    </div>
  );
}

/**
 * Guarded delete confirmation. Deleting is permanent and, when Google is
 * connected, also removes the person from Google Contacts. Typing DELETE is
 * required so a stray tap can never wipe a contact.
 */
export function DeleteConfirmModal({
  targets,
  googleConnected,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  targets: DeleteTarget[];
  googleConnected: boolean;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const count = targets.length;
  const ready = typed.trim().toUpperCase() === 'DELETE';

  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [busy, onCancel]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        className="modal delete-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-modal-title"
      >
        <div className="modal__head">
          <div style={{ minWidth: 0 }}>
            <span className="tag tag--peach tag--sm" style={{ marginBottom: 8 }}>
              <Icon name="alert" /> Permanent
            </span>
            <h2 className="modal__title" id="delete-modal-title">
              Delete {count} contact{count === 1 ? '' : 's'}?
            </h2>
            <p className="modal__sub">
              This cannot be undone.
              {googleConnected
                ? ' The contact is also deleted from Google Contacts, so the next sync will not bring it back.'
                : ' The contact is removed from this workspace only.'}
            </p>
          </div>
          <button type="button" className="copy-btn" onClick={onCancel} aria-label="Close" disabled={busy}>
            <Icon name="x" />
          </button>
        </div>

        <div className="modal__body">
          <ul className="delete-list">
            {targets.slice(0, 8).map((t) => (
              <li key={t.gId} className="delete-list__row">
                <Icon name="users" />
                <span>{t.name?.trim() ? t.name : '(unnamed contact)'}</span>
              </li>
            ))}
          </ul>
          {count > 8 && <p className="delete-more">and {count - 8} more…</p>}

          <label className="delete-guard" htmlFor="delete-confirm-input">
            <span>
              Type <b>DELETE</b> to confirm
            </span>
            <input
              id="delete-confirm-input"
              ref={inputRef}
              className="field"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && ready && !busy) onConfirm();
              }}
              placeholder="DELETE"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              disabled={busy}
            />
          </label>

          {error && (
            <div className="callout callout--warn" style={{ margin: 0 }}>
              <span className="callout__icon">
                <Icon name="alert" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="callout__title">Delete failed</div>
                <p style={{ overflowWrap: 'anywhere' }}>{error}</p>
              </div>
            </div>
          )}
        </div>

        <div className="modal__foot">
          <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>
            Keep contacts
          </button>
          <button
            type="button"
            className="btn-pop delete-confirm-btn"
            onClick={onConfirm}
            disabled={!ready || busy}
          >
            <Icon name="trash" /> {busy ? 'Deleting…' : `Delete ${count === 1 ? 'contact' : `${count} contacts`}`}
          </button>
        </div>
      </div>
    </div>
  );
}
