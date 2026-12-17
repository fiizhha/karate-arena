import { useSyncExternalStore } from 'react';

export type WebTheme = 'light' | 'dark';

export const WEB_THEME_KEY = 'tatami.web.theme';

const listeners = new Set<() => void>();

function storedTheme(): WebTheme {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
    return 'dark';
  }
  return 'light';
}

let currentTheme: WebTheme = storedTheme();

function emit(): void {
  for (const listener of listeners) listener();
}

/**
 * Apply the theme to <html> and (optionally) persist it. The inline script in
 * index.html applies the saved theme before first paint; this keeps the
 * document and the module store in sync afterwards.
 */
export function applyTheme(theme: WebTheme, persist = true): void {
  currentTheme = theme;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (theme === 'dark') root.dataset.theme = 'dark';
    else delete root.dataset.theme;
    root.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0a0f15' : '#0d1218');
  }
  if (persist) {
    try {
      localStorage.setItem(WEB_THEME_KEY, theme);
    } catch {
      // Storage can be unavailable in private mode; the toggle still works.
    }
  }
  emit();
}

export function initTheme(): WebTheme {
  let theme: WebTheme = 'light';
  try {
    if (localStorage.getItem(WEB_THEME_KEY) === 'dark') theme = 'dark';
  } catch {
    theme = 'light';
  }
  applyTheme(theme, false);
  return theme;
}

export function getTheme(): WebTheme {
  return currentTheme;
}

export function setTheme(theme: WebTheme): void {
  applyTheme(theme, true);
}

export function toggleTheme(): void {
  applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTheme(): WebTheme {
  return useSyncExternalStore(subscribe, getTheme, () => 'light');
}
