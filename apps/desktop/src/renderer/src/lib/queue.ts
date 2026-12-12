export type PendingAction =
  | {
      id: string;
      kind: 'state';
      matchId: string;
      payload: { result?: unknown; scoreA?: number | null; scoreB?: number | null };
      at: number;
    }
  | {
      id: string;
      kind: 'result';
      matchId: string;
      payload: {
        winner: 'aka' | 'ao';
        scoreA?: number | null;
        scoreB?: number | null;
        result?: unknown;
      };
      at: number;
    };

const QUEUE_KEY = 'tatami.queue';
const OVERRIDES_KEY = 'tatami.overrides';

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function loadQueue(): PendingAction[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingAction[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQueue(queue: PendingAction[]): void {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-200)));
}

export function enqueueState(
  matchId: string,
  payload: { result?: unknown; scoreA?: number | null; scoreB?: number | null },
): PendingAction[] {
  const queue = loadQueue().filter(
    (action) => !(action.kind === 'state' && action.matchId === matchId),
  );
  queue.push({ id: newId(), kind: 'state', matchId, payload, at: Date.now() });
  saveQueue(queue);
  return queue;
}

export function enqueueResult(
  matchId: string,
  payload: {
    winner: 'aka' | 'ao';
    scoreA?: number | null;
    scoreB?: number | null;
    result?: unknown;
  },
): PendingAction[] {
  const queue = loadQueue().filter((action) => action.matchId !== matchId);
  queue.push({ id: newId(), kind: 'result', matchId, payload, at: Date.now() });
  saveQueue(queue);
  return queue;
}

export function removeAction(id: string): PendingAction[] {
  const queue = loadQueue().filter((action) => action.id !== id);
  saveQueue(queue);
  return queue;
}

export function loadOverrides(): Record<string, import('./pack').MatchOverride> {
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, import('./pack').MatchOverride>;
  } catch {
    return {};
  }
}

export function saveOverrides(overrides: Record<string, import('./pack').MatchOverride>): void {
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(overrides));
}
