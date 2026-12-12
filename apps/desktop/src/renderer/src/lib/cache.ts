import type { DevicePack } from './pack';

const PACK_KEY = 'tatami.pack';

export function loadPackCache(): DevicePack | null {
  try {
    const raw = localStorage.getItem(PACK_KEY);
    return raw ? (JSON.parse(raw) as DevicePack) : null;
  } catch {
    return null;
  }
}

export function savePackCache(pack: DevicePack): void {
  try {
    localStorage.setItem(PACK_KEY, JSON.stringify(pack));
  } catch {
    // A large event pack may exceed storage; the network copy remains usable.
  }
}

export function clearPackCache(): void {
  localStorage.removeItem(PACK_KEY);
}
