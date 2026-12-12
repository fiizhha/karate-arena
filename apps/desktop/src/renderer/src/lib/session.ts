import type { PairedCompetition, PairedDevice } from './api';

export interface DeviceSession {
  token: string;
  device: PairedDevice;
  competition: PairedCompetition;
  pairedAt: string;
}

const SESSION_KEY = 'tatami.session';

export function loadSession(): DeviceSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DeviceSession;
    if (!parsed.token || !parsed.device || !parsed.competition) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: DeviceSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}
