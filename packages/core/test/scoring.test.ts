import { describe, expect, it } from 'vitest';
import {
  addKumiteScore,
  addPenalty,
  calculateKumiteWinner,
  computeWkfScore,
  createKataState,
  createKumiteState,
  formatClock,
  removeKumiteScore,
  setKataJudgeScore,
  setKataJudges,
  setKataMode,
  setKataVotes,
  setKumiteDuration,
  startKumite,
  syncKumiteClock,
  togglePenalty,
} from '../src/scoring';

describe('kumite scoring', () => {
  it('awards senshu to the first scorer', () => {
    let state = createKumiteState('m1', 180);
    state = addKumiteScore(state, 'aka', 1);
    expect(state.aka.score).toBe(1);
    expect(state.aka.senshu).toBe(true);
    expect(state.ao.senshu).toBe(false);
  });

  it('updates immutably while the clock is idle or paused', () => {
    const idle = createKumiteState('m1', 180);
    const scored = addKumiteScore(idle, 'aka', 1);
    expect(scored).not.toBe(idle);
    expect(scored.aka.score).toBe(1);
    expect(idle.aka.score).toBe(0);

    const started = startKumite(idle);
    expect(started).not.toBe(idle);
    expect(started.running).toBe(true);
    expect(idle.running).toBe(false);
  });

  it('records C2/C3 penalties without adding points to the opponent', () => {
    let state = createKumiteState('m1', 180);
    state = addKumiteScore(state, 'ao', 1);
    state = addPenalty(state, 'aka', 'keikoku');
    expect(state.ao.score).toBe(1);
    state = addPenalty(state, 'aka', 'hansoku_chui');
    expect(state.ao.score).toBe(1);
    expect(state.aka.penalties.map((penalty) => penalty.type)).toEqual([
      'keikoku',
      'hansoku_chui',
    ]);
  });

  it('does not assign senshu when a penalty is the first sanction', () => {
    let state = createKumiteState('m1', 180);
    state = addPenalty(state, 'aka', 'keikoku');
    expect(state.ao.score).toBe(0);
    expect(state.ao.senshu).toBe(false);
    expect(state.aka.senshu).toBe(false);
  });

  it('ends the match on hansoku', () => {
    let state = createKumiteState('m1', 180);
    state = addPenalty(state, 'ao', 'hansoku');
    expect(state.status).toBe('ended');
    expect(state.winner).toBe('aka');
  });

  it('never records the same sanction twice', () => {
    let state = createKumiteState('m1', 180);
    state = addPenalty(state, 'aka', 'keikoku');
    state = addPenalty(state, 'aka', 'keikoku');
    expect(state.aka.penalties.map((penalty) => penalty.type)).toEqual(['keikoku']);
  });

  it('toggles the same sanction off instead of stacking duplicates', () => {
    let state = createKumiteState('m1', 180);
    state = togglePenalty(state, 'aka', 'keikoku');
    expect(state.aka.penalties.map((penalty) => penalty.type)).toEqual(['keikoku']);
    state = togglePenalty(state, 'aka', 'keikoku');
    expect(state.aka.penalties).toHaveLength(0);
    expect(state.ao.score).toBe(0);
    expect(state.ao.senshu).toBe(false);
  });

  it('reopens the match when an automatic disqualification is toggled off', () => {
    let state = createKumiteState('m1', 180);
    state = addKumiteScore(state, 'aka', 1);
    state = startKumite(state, 0);
    state = togglePenalty(state, 'aka', 'hansoku', 10_000);
    expect(state.status).toBe('ended');
    expect(state.winner).toBe('ao');
    state = togglePenalty(state, 'aka', 'hansoku', 10_000);
    expect(state.aka.penalties).toHaveLength(0);
    expect(state.winner).toBeNull();
    expect(state.status).toBe('paused');
  });

  it('restores senshu when the revoking sanction is removed', () => {
    let state = createKumiteState('m1', 60);
    state = addKumiteScore(state, 'aka', 1);
    state = startKumite(state, 0);
    state = togglePenalty(state, 'aka', 'chukoku', 46_000);
    expect(state.aka.senshu).toBe(false);
    state = togglePenalty(state, 'aka', 'chukoku', 46_000);
    expect(state.aka.penalties).toHaveLength(0);
    expect(state.aka.senshu).toBe(true);
  });

  it('restores senshu after a chain of revoking sanctions is cleared', () => {
    let state = createKumiteState('m1', 60);
    state = addKumiteScore(state, 'aka', 1);
    state = startKumite(state, 0);
    state = togglePenalty(state, 'aka', 'chukoku', 46_000);
    state = togglePenalty(state, 'aka', 'keikoku', 47_000);
    expect(state.aka.senshu).toBe(false);
    state = togglePenalty(state, 'aka', 'chukoku', 47_000);
    expect(state.aka.senshu).toBe(false);
    state = togglePenalty(state, 'aka', 'keikoku', 47_000);
    expect(state.aka.penalties).toHaveLength(0);
    expect(state.aka.senshu).toBe(true);
  });

  it('uses senshu to break a tie', () => {
    let state = createKumiteState('m1', 180);
    state = addKumiteScore(state, 'ao', 1);
    state = addKumiteScore(state, 'aka', 1);
    expect(calculateKumiteWinner(state)).toBe('ao');
  });

  it('revokes senshu on chukoku in the final 15 seconds (Atoshi Baraku)', () => {
    let state = createKumiteState('m1', 60);
    state = addKumiteScore(state, 'aka', 1);
    state = startKumite(state, 0);
    state = addPenalty(state, 'aka', 'chukoku', 46_000);
    expect(state.remainingMs).toBe(14_000);
    expect(state.aka.senshu).toBe(false);
  });

  it('keeps senshu on chukoku with more than 15 seconds remaining', () => {
    let state = createKumiteState('m1', 60);
    state = addKumiteScore(state, 'aka', 1);
    state = startKumite(state, 0);
    state = addPenalty(state, 'aka', 'chukoku', 40_000);
    expect(state.remainingMs).toBe(20_000);
    expect(state.aka.senshu).toBe(true);
  });

  it('revokes senshu on a direct hansoku chui at any time', () => {
    let state = createKumiteState('m1', 60);
    state = addKumiteScore(state, 'aka', 1);
    state = startKumite(state, 0);
    state = addPenalty(state, 'aka', 'hansoku_chui', 20_000);
    expect(state.remainingMs).toBe(40_000);
    expect(state.aka.senshu).toBe(false);
    expect(state.ao.score).toBe(0);
  });

  it('revokes senshu on keikoku in the final 15 seconds', () => {
    let state = createKumiteState('m1', 60);
    state = addKumiteScore(state, 'aka', 1);
    state = startKumite(state, 0);
    state = addPenalty(state, 'aka', 'keikoku', 46_000);
    expect(state.remainingMs).toBe(14_000);
    expect(state.aka.senshu).toBe(false);
    expect(state.ao.score).toBe(0);
  });

  it('keeps senshu on keikoku with more than 15 seconds remaining', () => {
    let state = createKumiteState('m1', 60);
    state = addKumiteScore(state, 'aka', 1);
    state = startKumite(state, 0);
    state = addPenalty(state, 'aka', 'keikoku', 40_000);
    expect(state.remainingMs).toBe(20_000);
    expect(state.aka.senshu).toBe(true);
  });

  it('automatically awards the opponent the win on shikkaku', () => {
    let state = createKumiteState('m1', 180);
    state = addKumiteScore(state, 'aka', 1);
    state = addPenalty(state, 'aka', 'shikkaku');
    expect(state.status).toBe('ended');
    expect(state.running).toBe(false);
    expect(state.aka.senshu).toBe(false);
    expect(state.winner).toBe('ao');
  });

  it('runs a countdown clock', () => {
    let state = createKumiteState('m1', 3);
    state = startKumite(state, 1000);
    expect(state.running).toBe(true);
    state = syncKumiteClock(state, 2100);
    expect(state.remainingMs).toBe(1900);
    expect(formatClock(state.remainingMs)).toBe('0:01.9');
  });

  it('removes a mistyped score and clears senshu when both sides are empty', () => {
    let state = createKumiteState('m1', 180);
    state = addKumiteScore(state, 'aka', 3);
    expect(state.aka.senshu).toBe(true);
    state = removeKumiteScore(state, 'aka', 3);
    expect(state.aka.score).toBe(0);
    expect(state.aka.senshu).toBe(false);
    expect(state.ao.senshu).toBe(false);
  });

  it('keeps senshu while the corrected side still has a score', () => {
    let state = createKumiteState('m1', 180);
    state = addKumiteScore(state, 'aka', 3);
    state = addKumiteScore(state, 'ao', 1);
    state = removeKumiteScore(state, 'aka', 1);
    expect(state.aka.score).toBe(2);
    expect(state.aka.senshu).toBe(true);
  });

  it('applies a per-match duration without changing the event default', () => {
    const state = createKumiteState('m1', 180);
    const timed = setKumiteDuration(state, 150);
    expect(timed.durationMs).toBe(150_000);
    expect(timed.remainingMs).toBe(150_000);
    expect(state.durationMs).toBe(180_000);
    expect(timed.status).toBe('idle');
  });
});

describe('kata scoring', () => {
  it('drops the highest and lowest and applies 70/30', () => {
    const scores = [
      { technical: 8, athletic: 8 },
      { technical: 8.5, athletic: 8.5 },
      { technical: 9, athletic: 9 },
      { technical: 9.5, athletic: 8 },
      { technical: 9, athletic: 8.5 },
    ];
    expect(computeWkfScore(scores)).toBe(8.68);
  });

  it('updates totals from judge inputs', () => {
    let state = createKataState('k1', 'wkf', 5);
    for (let i = 0; i < 5; i += 1) {
      state = setKataJudgeScore(state, 'aka', i, 8 + i * 0.1, 8 + i * 0.1);
    }
    expect(state.aka.total).toBeGreaterThan(8);
  });

  it('switches between flag and WKF modes without losing votes', () => {
    let state = createKataState('k1', 'flag', 5);
    state = setKataVotes(state, 'aka', 4);
    expect(state.winner).toBe('aka');
    state = setKataMode(state, 'wkf');
    expect(state.mode).toBe('wkf');
    expect(state.aka.votes).toBe(4);
  });

  it('fills the other side with the remaining flags in flag mode', () => {
    let state = createKataState('k1', 'flag', 5);
    state = setKataVotes(state, 'aka', 2);
    expect(state.aka.votes).toBe(2);
    expect(state.ao.votes).toBe(3);
    state = setKataVotes(state, 'ao', 5);
    expect(state.aka.votes).toBe(0);
    expect(state.ao.votes).toBe(5);
    expect(state.winner).toBe('ao');
  });

  it('keeps flag votes within the judge count', () => {
    let state = createKataState('k1', 'flag', 5);
    state = setKataVotes(state, 'aka', 9);
    expect(state.aka.votes).toBe(5);
    expect(state.ao.votes).toBe(0);
  });

  it('rebalances flag votes when the judge count changes', () => {
    let state = createKataState('k1', 'flag', 5);
    state = setKataVotes(state, 'aka', 4);
    state = setKataJudges(state, 7);
    expect(state.aka.votes).toBe(4);
    expect(state.ao.votes).toBe(3);
    state = setKataJudges(state, 3);
    expect(state.aka.votes).toBe(3);
    expect(state.ao.votes).toBe(0);
  });

  it('resizes the judge list while preserving existing scores', () => {
    let state = createKataState('k1', 'wkf', 5);
    state = setKataJudgeScore(state, 'aka', 0, 9, 8.5);
    state = setKataJudges(state, 7);
    expect(state.judgesCount).toBe(7);
    expect(state.aka.scores).toHaveLength(7);
    expect(state.aka.scores[0]).toEqual({ technical: 9, athletic: 8.5 });
    expect(state.aka.scores[6]).toEqual({ technical: 0, athletic: 0 });
  });
});

describe('clock formatting', () => {
  it('formats three minutes', () => {
    expect(formatClock(180000)).toBe('3:00.0');
    expect(formatClock(0)).toBe('0:00.0');
    expect(formatClock(61000)).toBe('1:01.0');
  });
});
