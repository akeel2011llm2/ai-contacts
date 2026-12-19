import { useEffect, useState } from 'react';

export type LayoutMode = 'desktop' | 'stack' | 'mobile';
export type Tab = 'contacts' | 'ai' | 'duplicates';

export const BP = { stack: 1180, mobile: 700 };

export function computeLayout(width = window.innerWidth): LayoutMode {
  return width <= BP.mobile ? 'mobile' : width <= BP.stack ? 'stack' : 'desktop';
}

export function applyLayout(): LayoutMode {
  const mode = computeLayout();
  document.documentElement.dataset.layout = mode;
  return mode;
}

/** Set the initial layout + theme before React renders to avoid a flash. */
export function initUi(): void {
  const root = document.documentElement;
  applyLayout();
  let saved: string | null = null;
  try {
    saved = localStorage.getItem('ui-theme');
  } catch {
    /* ignore */
  }
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (saved === 'dark' || (!saved && prefersDark)) root.dataset.theme = 'dark';
  window.addEventListener('resize', applyLayout);
}

export function getTheme(): 'light' | 'dark' {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function toggleTheme(): 'light' | 'dark' {
  const root = document.documentElement;
  const dark = root.dataset.theme !== 'dark';
  if (dark) root.dataset.theme = 'dark';
  else delete root.dataset.theme;
  try {
    localStorage.setItem('ui-theme', dark ? 'dark' : 'light');
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event('ui-theme-change'));
  return dark ? 'dark' : 'light';
}

export function useLayoutMode(): LayoutMode {
  const [mode, setMode] = useState<LayoutMode>(() => computeLayout());
  useEffect(() => {
    const onResize = () => setMode(computeLayout());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    onResize();
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  return mode;
}

export function useTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getTheme());
  useEffect(() => {
    const sync = () => setTheme(getTheme());
    window.addEventListener('ui-theme-change', sync);
    return () => window.removeEventListener('ui-theme-change', sync);
  }, []);
  return theme;
}

/** Remember whether a panel is collapsed in localStorage. */
export function useCollapsed(key: string, defaultCollapsed = false): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? defaultCollapsed : saved === '1';
    } catch {
      return defaultCollapsed;
    }
  });
  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(key, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  return [collapsed, toggle];
}

let toastTimer: number | undefined;

export function toast(message: string): void {
  let el = document.querySelector<HTMLDivElement>('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = message;
  el.classList.add('is-on');
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el?.classList.remove('is-on'), 2400);
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

/**
 * Friendly row title. Many Google contacts have no name at all (just a number
 * or an email), so fall back to the first phone/email instead of showing a
 * faceless "unnamed" row.
 */
export function contactLabel(c: {
  name?: string | null;
  phones?: { value: string }[];
  emails?: { value: string }[];
}): string {
  const name = c.name?.trim();
  if (name) return name;
  const phone = c.phones?.[0]?.value?.trim();
  if (phone) return phone;
  const email = c.emails?.[0]?.value?.trim();
  if (email) return email;
  return '(no name)';
}

export function focusGlobalSearch(): void {
  const active = document.querySelector<HTMLInputElement>('#global-search');
  const mobile = document.querySelector<HTMLInputElement>('#mobile-contact-search');
  if (active && active.offsetParent !== null) {
    active.focus();
    active.select();
    return;
  }
  if (mobile) {
    mobile.focus();
    mobile.select();
    return;
  }
  document.querySelector<HTMLButtonElement>('[data-action="go-contacts"]')?.click();
  window.setTimeout(() => {
    document.querySelector<HTMLInputElement>('#global-search, #mobile-contact-search')?.focus();
  }, 60);
}
