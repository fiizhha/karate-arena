import type { ScoreboardData } from '@karate/scoreboard';

const CHANNEL = 'tatami:scoreboard';
const SNAPSHOT_KEY = 'tatami.display.snapshot';

let publisher: BroadcastChannel | null = null;
let latest: ScoreboardData | null = null;

export function startDisplayPublisher(): void {
  if (publisher || typeof BroadcastChannel === 'undefined') return;
  publisher = new BroadcastChannel(CHANNEL);
  publisher.onmessage = (event: MessageEvent) => {
    if (event.data?.type === 'hello' && latest) {
      publisher?.postMessage({ type: 'state', data: latest });
    }
  };
}

export function publishScoreboard(data: ScoreboardData, persist = true): void {
  latest = data;
  // BroadcastChannel works in the browser/dev renderer. In a packaged app the
  // operator and display windows can have different opaque file:// origins, so
  // the Electron main process relays the same payload over IPC as the reliable
  // path (with BroadcastChannel kept as a zero-cost fallback).
  publisher?.postMessage({ type: 'state', data });
  window.tatamiDesktop?.sendScoreboard(data);
  if (persist) {
    try {
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(data));
    } catch {
      // Storage may be full; the live channel still works.
    }
  }
}

export function readDisplaySnapshot(): ScoreboardData | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as ScoreboardData) : null;
  } catch {
    return null;
  }
}

export function subscribeDisplay(callback: (data: ScoreboardData) => void): () => void {
  const unsubscribeDesktop = window.tatamiDesktop?.onScoreboard((data) => {
    callback(data as ScoreboardData);
  });

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent) => {
      if (event.data?.type === 'state' && event.data.data) callback(event.data.data);
    };
    channel.postMessage({ type: 'hello' });
  }

  return () => {
    unsubscribeDesktop?.();
    channel?.close();
  };
}
