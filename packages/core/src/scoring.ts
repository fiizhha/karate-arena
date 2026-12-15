import type {
  KataJudgeScore,
  KataMode,
  KataResult,
  KataSideState,
  KataState,
  KumiteResult,
  KumiteSideState,
  KumiteState,
  Penalty,
  PenaltyType,
  Side,
} from './types';

function nowMs(): number {
  return Date.now();
}

function emptyKumiteSide(): KumiteSideState {
  return { score: 0, senshu: false, penalties: [], vrUsed: 0 };
}

function cloneKumiteSide(side: KumiteSideState): KumiteSideState {
  return {
    ...side,
    penalties: side.penalties.map((p) => ({ ...p })),
  };
}

export function createKumiteState(matchId: string, durationSec = 180): KumiteState {
  const durationMs = Math.max(1, Math.round(durationSec * 1000));
  return {
    kind: 'kumite',
    matchId,
    durationMs,
    remainingMs: durationMs,
    remainingAtStart: durationMs,
    startedAt: null,
    running: false,
    status: 'idle',
    aka: emptyKumiteSide(),
    ao: emptyKumiteSide(),
    winner: null,
    manualWinner: false,
    updatedAt: nowMs(),
  };
}

export function cloneKumiteState(state: KumiteState): KumiteState {
  return {
    ...state,
    aka: cloneKumiteSide(state.aka),
    ao: cloneKumiteSide(state.ao),
  };
}

export function syncKumiteClock(state: KumiteState, at = nowMs()): KumiteState {
  // Always return a new object. Mutating actions call this before changing
  // score/penalties; returning the same reference while paused would make
  // React bail out and leave the operator display (and the spectator board)
  // stuck until some unrelated state change happened.
  const next = cloneKumiteState(state);
  if (!state.running || state.startedAt == null) return next;
  const elapsed = Math.max(0, at - state.startedAt);
  next.remainingMs = Math.max(0, state.remainingAtStart - elapsed);
  if (next.remainingMs <= 0) {
    next.remainingMs = 0;
    next.running = false;
    next.startedAt = null;
    next.status = 'paused';
  }
  next.updatedAt = at;
  return next;
}

export function startKumite(state: KumiteState, at = nowMs()): KumiteState {
  if (state.status === 'ended') return state;
  if (state.running) return state;
  const next = syncKumiteClock(state, at);
  if (next.remainingMs <= 0) return next;
  next.startedAt = at;
  next.remainingAtStart = next.remainingMs;
  next.running = true;
  next.status = 'running';
  next.updatedAt = at;
  return next;
}

export function pauseKumite(state: KumiteState, at = nowMs()): KumiteState {
  const next = syncKumiteClock(state, at);
  next.running = false;
  next.startedAt = null;
  next.status = next.status === 'ended' ? 'ended' : 'paused';
  next.updatedAt = at;
  return next;
}

export function resetKumiteTimer(state: KumiteState, at = nowMs()): KumiteState {
  const next = cloneKumiteState(state);
  next.remainingMs = state.durationMs;
  next.remainingAtStart = state.durationMs;
  next.startedAt = null;
  next.running = false;
  next.status = state.status === 'ended' ? 'ended' : 'idle';
  next.updatedAt = at;
  return next;
}

export function adjustKumiteClock(state: KumiteState, deltaMs: number): KumiteState {
  const next = cloneKumiteState(state);
  const base = syncKumiteClock(next);
  const remaining = Math.max(0, Math.min(state.durationMs, base.remainingMs + deltaMs));
  next.remainingMs = remaining;
  next.remainingAtStart = remaining;
  next.startedAt = base.running ? Date.now() : null;
  next.updatedAt = nowMs();
  return next;
}

export function addKumiteScore(
  state: KumiteState,
  side: Side,
  points: 1 | 2 | 3,
  at = nowMs(),
): KumiteState {
  const next = syncKumiteClock(state, at);
  const target = side === 'aka' ? next.aka : next.ao;
  const opponent = side === 'aka' ? next.ao : next.aka;
  const firstScore = target.score === 0 && opponent.score === 0 && !target.senshu && !opponent.senshu;
  target.score += points;
  if (firstScore) target.senshu = true;
  next.updatedAt = at;
  return next;
}

/**
 * Removes points from a side without touching the penalty list. This is the
 * operator's score-correction path (the "-1" key on the scoring panel): a
 * mistyped yuko/waza-ari/ippon can be taken back without resetting the whole
 * match. Senshu is cleared when the correction leaves the side without any
 * scoring action, because senshu cannot belong to a side that has no score
 * while the opponent also has none. If the opponent still has points, the
 * operator can re-assign senshu manually with the Senshu button.
 */
export function removeKumiteScore(
  state: KumiteState,
  side: Side,
  points = 1,
  at = nowMs(),
): KumiteState {
  const next = syncKumiteClock(state, at);
  const target = side === 'aka' ? next.aka : next.ao;
  const opponent = side === 'aka' ? next.ao : next.aka;
  const amount = Math.max(1, Math.round(points));
  target.score = Math.max(0, target.score - amount);
  if (target.score === 0 && opponent.score === 0) {
    next.aka.senshu = false;
    next.ao.senshu = false;
  } else if (target.senshu && target.score === 0) {
    target.senshu = false;
  }
  next.updatedAt = at;
  return next;
}

export function setSenshu(state: KumiteState, side: Side, value?: boolean): KumiteState {
  const next = cloneKumiteState(state);
  const target = side === 'aka' ? next.aka : next.ao;
  target.senshu = value ?? !target.senshu;
  if (target.senshu) {
    const other = side === 'aka' ? next.ao : next.aka;
    other.senshu = false;
  }
  next.updatedAt = nowMs();
  return next;
}

/**
 * Applies a duration chosen by the operator for this match only. The event
 * setting remains untouched; the chosen duration is persisted inside the
 * match state/result JSON when the result is saved.
 */
export function setKumiteDuration(
  state: KumiteState,
  durationSec: number,
  at = nowMs(),
): KumiteState {
  if (state.status === 'ended') return state;
  const durationMs = Math.max(1, Math.round(durationSec * 1000));
  const next = cloneKumiteState(state);
  next.durationMs = durationMs;
  next.remainingMs = durationMs;
  next.remainingAtStart = durationMs;
  next.startedAt = null;
  next.running = false;
  next.status = 'idle';
  next.updatedAt = at;
  return next;
}

export function addVideoReview(state: KumiteState, side: Side): KumiteState {
  const next = cloneKumiteState(state);
  const target = side === 'aka' ? next.aka : next.ao;
  target.vrUsed += 1;
  next.updatedAt = nowMs();
  return next;
}

export function addPenalty(state: KumiteState, side: Side, type: PenaltyType, at = nowMs()): KumiteState {
  const next = syncKumiteClock(state, at);
  const target = side === 'aka' ? next.aka : next.ao;
  // One sanction of each type per athlete. To remove a recorded sanction the
  // operator presses the same key again (see togglePenalty).
  if (target.penalties.some((penalty) => penalty.type === type)) return next;
  const senshuAlreadyRevoked = target.penalties.some((penalty) => penalty.revokedSenshu);
  const entry: Penalty = { type, at };
  target.penalties.push(entry);
  const opponentSide: Side = side === 'aka' ? 'ao' : 'aka';

  // A direct hansoku chui / hansoku / shikkaku cancels senshu immediately.
  // Outside those direct sanctions, senshu is also cancelled when the holder
  // receives any warning (chukoku, keikoku, hansoku chui) in the final
  // 15 seconds — the Atoshi Baraku rule.
  if (target.senshu) {
    const atoshiBaraku = next.remainingMs < 15_000;
    const directSanction =
      type === 'hansoku_chui' || type === 'hansoku' || type === 'shikkaku';
    const lateWarning =
      (type === 'chukoku' || type === 'keikoku' || type === 'hansoku_chui') &&
      atoshiBaraku;
    if (directSanction || lateWarning) {
      target.senshu = false;
      entry.revokedSenshu = true;
    }
  } else if (senshuAlreadyRevoked) {
    // Carry the revocation marker forward so removing every sanction in the
    // chain can restore senshu, even when a later sanction was added after
    // senshu had already been taken away.
    entry.revokedSenshu = true;
  }

  if (type === 'hansoku' || type === 'shikkaku') {
    // Shikkaku (disqualification) and hansoku immediately award the match to
    // the opponent, without waiting for the operator to pick a winner.
    next.winner = opponentSide;
    next.manualWinner = false;
    next.status = 'ended';
    next.running = false;
    next.startedAt = null;
  }
  next.updatedAt = at;
  return next;
}

/**
 * Undo a sanction. The operator panel toggles each C1/C2/C3/H/S key: pressing
 * an active key removes that sanction instead of stacking duplicates. Removing
 * an automatic disqualification also reopens the match so play can continue.
 */
export function removePenalty(
  state: KumiteState,
  side: Side,
  type: PenaltyType,
  at = nowMs(),
): KumiteState {
  const next = syncKumiteClock(state, at);
  const target = side === 'aka' ? next.aka : next.ao;
  const removed = target.penalties.filter((penalty) => penalty.type === type);
  if (removed.length === 0) return next;
  target.penalties = target.penalties.filter((penalty) => penalty.type !== type);

  // Once no recorded sanction is part of the revocation chain any more, give
  // senshu back if this removal undid the sanction that took it away.
  if (
    !target.senshu &&
    removed.some((penalty) => penalty.revokedSenshu) &&
    !target.penalties.some((penalty) => penalty.revokedSenshu)
  ) {
    target.senshu = true;
  }

  if (type === 'hansoku' || type === 'shikkaku') {
    const opponentSide: Side = side === 'aka' ? 'ao' : 'aka';
    const stillDisqualified = target.penalties.some(
      (penalty) => penalty.type === 'hansoku' || penalty.type === 'shikkaku',
    );
    if (!next.manualWinner && next.winner === opponentSide && !stillDisqualified) {
      next.winner = null;
      if (next.remainingMs <= 0) {
        next.status = 'ended';
        next.winner = calculateKumiteWinner(next);
      } else {
        next.status = next.remainingMs < next.durationMs ? 'paused' : 'idle';
      }
    }
  }

  next.updatedAt = at;
  return next;
}

export function togglePenalty(
  state: KumiteState,
  side: Side,
  type: PenaltyType,
  at = nowMs(),
): KumiteState {
  const target = side === 'aka' ? state.aka : state.ao;
  const active = target.penalties.some((penalty) => penalty.type === type);
  return active ? removePenalty(state, side, type, at) : addPenalty(state, side, type, at);
}

export function setKumiteWinner(state: KumiteState, winner: Side | 'draw'): KumiteState {
  const next = cloneKumiteState(state);
  next.winner = winner;
  next.manualWinner = true;
  next.status = 'ended';
  next.running = false;
  next.startedAt = null;
  next.updatedAt = nowMs();
  return next;
}

export function endKumite(state: KumiteState): KumiteState {
  const next = syncKumiteClock(state);
  next.status = 'ended';
  next.running = false;
  next.startedAt = null;
  next.winner = calculateKumiteWinner(next);
  next.manualWinner = false;
  next.updatedAt = nowMs();
  return next;
}

export function calculateKumiteWinner(state: KumiteState): Side | 'draw' {
  if (state.winner) return state.winner;
  if (state.aka.score > state.ao.score) return 'aka';
  if (state.ao.score > state.aka.score) return 'ao';
  if (state.aka.senshu && !state.ao.senshu) return 'aka';
  if (state.ao.senshu && !state.aka.senshu) return 'ao';
  return 'draw';
}

export function toKumiteResult(state: KumiteState): KumiteResult {
  const synced = syncKumiteClock(state);
  return {
    kind: 'kumite',
    winner: synced.winner ?? calculateKumiteWinner(synced),
    akaScore: synced.aka.score,
    aoScore: synced.ao.score,
    senshu: synced.aka.senshu ? 'aka' : synced.ao.senshu ? 'ao' : null,
    penalties: {
      aka: synced.aka.penalties.map((p) => p.type),
      ao: synced.ao.penalties.map((p) => p.type),
    },
    vrUsed: { aka: synced.aka.vrUsed, ao: synced.ao.vrUsed },
    durationMs: synced.durationMs,
    elapsedMs: Math.max(0, synced.durationMs - synced.remainingMs),
    manualWinner: synced.manualWinner,
  };
}

export const PENALTY_LABEL: Record<PenaltyType, string> = {
  chukoku: 'Chukoku',
  keikoku: 'Keikoku',
  hansoku_chui: 'Hansoku Chui',
  hansoku: 'Hansoku',
  shikkaku: 'Shikkaku',
};

// WKF shorthand used on the public board and operator keys. C1/C2/C3 are more
// explicit than C/K and match the OSS reference layout.
export const PENALTY_SHORT: Record<PenaltyType, string> = {
  chukoku: 'C1',
  keikoku: 'C2',
  hansoku_chui: 'C3',
  hansoku: 'H',
  shikkaku: 'S',
};

export function formatClock(ms: number, tenths = true): string {
  const safe = Math.max(0, ms);
  const totalTenths = Math.ceil(safe / 100);
  const minutes = Math.floor(totalTenths / 600);
  const seconds = Math.floor((totalTenths % 600) / 10);
  const decimal = totalTenths % 10;
  const mm = String(minutes).padStart(1, '0');
  const ss = String(seconds).padStart(2, '0');
  return tenths ? `${mm}:${ss}.${decimal}` : `${mm}:${ss}`;
}

function cleanScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(10, Math.round(value * 10) / 10));
}

export function emptyKataSide(judges: number): KataSideState {
  return {
    scores: Array.from({ length: judges }, () => ({ technical: 0, athletic: 0 })),
    votes: 0,
    total: 0,
  };
}

export function createKataState(matchId: string, mode: KataMode = 'wkf', judgesCount = 5): KataState {
  return {
    kind: 'kata',
    matchId,
    mode,
    judgesCount,
    status: 'idle',
    aka: emptyKataSide(judgesCount),
    ao: emptyKataSide(judgesCount),
    winner: null,
    manualWinner: false,
    updatedAt: nowMs(),
  };
}

export function cloneKataState(state: KataState): KataState {
  return {
    ...state,
    aka: { ...state.aka, scores: state.aka.scores.map((s) => ({ ...s })) },
    ao: { ...state.ao, scores: state.ao.scores.map((s) => ({ ...s })) },
  };
}

export function computeWkfScore(scores: KataJudgeScore[]): number {
  const valid = scores.filter(
    (s) => Number.isFinite(s.technical) && Number.isFinite(s.athletic) && (s.technical > 0 || s.athletic > 0),
  );
  if (valid.length === 0) return 0;

  const average = (values: number[]): number => {
    const sorted = [...values].sort((a, b) => a - b);
    const trimmed = sorted.length >= 3 ? sorted.slice(1, -1) : sorted;
    if (trimmed.length === 0) return 0;
    return trimmed.reduce((sum, value) => sum + value, 0) / trimmed.length;
  };

  const technical = average(valid.map((s) => cleanScore(s.technical)));
  const athletic = average(valid.map((s) => cleanScore(s.athletic)));
  return Math.round((technical * 0.7 + athletic * 0.3) * 100) / 100;
}

export function setKataJudgeScore(
  state: KataState,
  side: Side,
  judgeIndex: number,
  technical: number,
  athletic: number,
): KataState {
  const next = cloneKataState(state);
  const target = side === 'aka' ? next.aka : next.ao;
  if (!target.scores[judgeIndex]) {
    target.scores[judgeIndex] = { technical: 0, athletic: 0 };
  }
  target.scores[judgeIndex] = {
    technical: cleanScore(technical),
    athletic: cleanScore(athletic),
  };
  target.total = computeWkfScore(target.scores);
  return recomputeKataWinner(next);
}

export function setKataVotes(state: KataState, side: Side, votes: number): KataState {
  const next = cloneKataState(state);
  const target = side === 'aka' ? next.aka : next.ao;
  const other = side === 'aka' ? next.ao : next.aka;
  target.votes = Math.max(0, Math.min(next.judgesCount, Math.round(votes)));
  // Flag mode is zero-sum: every judge votes for exactly one side. Recording
  // a vote on one side fills the remaining flags on the other side.
  if (next.mode === 'flag' && (target.votes > 0 || other.votes > 0)) {
    other.votes = next.judgesCount - target.votes;
  }
  return recomputeKataWinner(next);
}

export function setKataMode(state: KataState, mode: KataMode): KataState {
  if (state.status === 'ended') return state;
  const next = cloneKataState(state);
  next.mode = mode;
  next.manualWinner = false;
  if (next.mode === 'flag') rebalanceFlagVotes(next);
  return recomputeKataWinner(next);
}

/**
 * Flag voting is zero-sum. When the judge count changes, keep the leading
 * side's flags and hand the remainder to the other side.
 */
function rebalanceFlagVotes(state: KataState): void {
  const count = state.judgesCount;
  if (state.aka.votes + state.ao.votes === 0) return;
  if (state.aka.votes >= state.ao.votes) {
    state.aka.votes = Math.max(0, Math.min(count, state.aka.votes));
    state.ao.votes = count - state.aka.votes;
  } else {
    state.ao.votes = Math.max(0, Math.min(count, state.ao.votes));
    state.aka.votes = count - state.ao.votes;
  }
}

export function setKataJudges(state: KataState, judgesCount: number): KataState {
  if (state.status === 'ended') return state;
  const count = Math.max(1, Math.min(7, Math.round(judgesCount)));
  const next = cloneKataState(state);
  next.judgesCount = count;
  next.aka.scores = Array.from(
    { length: count },
    (_, index) => next.aka.scores[index] ?? { technical: 0, athletic: 0 },
  );
  next.ao.scores = Array.from(
    { length: count },
    (_, index) => next.ao.scores[index] ?? { technical: 0, athletic: 0 },
  );
  // Keep the flag split valid when the number of judges changes. The leading
  // side keeps its flags and the other side receives the remainder.
  if (next.mode === 'flag') rebalanceFlagVotes(next);
  next.manualWinner = false;
  return recomputeKataWinner(next);
}

export function recomputeKataWinner(state: KataState): KataState {
  const next = cloneKataState(state);
  next.aka.total = computeWkfScore(next.aka.scores);
  next.ao.total = computeWkfScore(next.ao.scores);
  if (next.manualWinner) return next;
  if (next.mode === 'flag') {
    if (next.aka.votes > next.ao.votes) next.winner = 'aka';
    else if (next.ao.votes > next.aka.votes) next.winner = 'ao';
    else next.winner = null;
  } else if (next.aka.total > next.ao.total) {
    next.winner = 'aka';
  } else if (next.ao.total > next.aka.total) {
    next.winner = 'ao';
  } else {
    next.winner = null;
  }
  next.status = next.aka.total > 0 || next.ao.total > 0 || next.aka.votes > 0 || next.ao.votes > 0
    ? 'scoring'
    : 'idle';
  next.updatedAt = nowMs();
  return next;
}

export function setKataWinner(state: KataState, winner: Side | 'draw'): KataState {
  const next = cloneKataState(state);
  next.winner = winner;
  next.manualWinner = true;
  next.status = 'ended';
  next.updatedAt = nowMs();
  return next;
}

export function toKataResult(state: KataState): KataResult {
  return {
    kind: 'kata',
    mode: state.mode,
    winner: state.winner ?? 'draw',
    akaTotal: state.aka.total,
    aoTotal: state.ao.total,
    judges: {
      aka: state.aka.scores.map((s) => ({ ...s })),
      ao: state.ao.scores.map((s) => ({ ...s })),
    },
    votes: { aka: state.aka.votes, ao: state.ao.votes },
    manualWinner: state.manualWinner,
  };
}

export function sideOfEntry(entryId: string | null | undefined, akaEntryId?: string | null): Side | null {
  if (!entryId) return null;
  if (!akaEntryId) return null;
  return entryId === akaEntryId ? 'aka' : 'ao';
}
