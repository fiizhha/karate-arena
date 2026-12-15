import type { KataMode } from '@karate/core';

export type DesktopTheme = 'light' | 'dark';

export interface DesktopPrefs {
  /** Default kata scoring board used for new kata matches on this device. */
  kataMode: KataMode;
  /** Play the 15-second and time-up cues during kumite matches. */
  kumiteSounds: boolean;
  /** Operator interface theme. The spectator display stays dark. */
  theme: DesktopTheme;
}

const PREFS_KEY = 'tatami.prefs';

export const DEFAULT_PREFS: DesktopPrefs = {
  kataMode: 'wkf',
  kumiteSounds: true,
  theme: 'light',
};

export function loadPrefs(): DesktopPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<DesktopPrefs> | null;
    return {
      kataMode: parsed?.kataMode === 'flag' ? 'flag' : 'wkf',
      kumiteSounds: parsed?.kumiteSounds !== false,
      theme: parsed?.theme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs: DesktopPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Preferences are a convenience; the app still works without storage.
  }
}
