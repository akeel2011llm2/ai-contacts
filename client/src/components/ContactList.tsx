import type { ReactNode } from 'react';
import type { Contact } from '../lib/api';
import { contactLabel } from '../lib/ui';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

interface Props {
  contacts: Contact[];
  selectedId?: string;
  onSelect: (gId: string) => void;
  empty: ReactNode;
  /** When true, tapping a row toggles selection instead of opening it. */
  selectMode?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (gId: string, name: string | null) => void;
}

export function ContactList({
  contacts,
  selectedId,
  onSelect,
  empty,
  selectMode = false,
  selectedIds,
  onToggleSelect,
}: Props) {
  if (contacts.length === 0) return <>{empty}</>;

  return (
    <>
      {contacts.map((c) => {
        const active = c.g_id === selectedId;
        const checked = Boolean(selectedIds?.has(c.g_id));
        const label = contactLabel(c);
        const hasName = Boolean(c.name?.trim());
        const primary = c.phones[0]?.value ?? c.emails[0]?.value ?? '';
        const sub = c.orgs[0]?.name || (hasName ? primary || c.emails[0]?.value : '') || '—';
        return (
          <button
            key={c.g_id}
            type="button"
            onClick={() => (selectMode ? onToggleSelect?.(c.g_id, label) : onSelect(c.g_id))}
            className={`contact-item ${active && !selectMode ? 'is-active' : ''} ${selectMode ? 'is-selecting' : ''} ${checked ? 'is-checked' : ''}`}
            aria-pressed={selectMode ? checked : active}
            aria-label={selectMode ? `${checked ? 'Deselect' : 'Select'} ${label}` : undefined}
            title={label}
          >
            {selectMode && (
              <span className={`select-box ${checked ? 'is-checked' : ''}`} aria-hidden="true">
                {checked && <Icon name="check" />}
              </span>
            )}
            <Avatar name={label} photo={c.photo_url} size={selectMode ? 28 : 32} active={!selectMode && active} />
            <span className="contact-item__body">
              <span className="contact-item__name" style={{ display: 'block' }}>{label}</span>
              <span className="contact-item__sub" style={{ display: 'block' }}>{sub}</span>
            </span>
          </button>
        );
      })}
    </>
  );
}
