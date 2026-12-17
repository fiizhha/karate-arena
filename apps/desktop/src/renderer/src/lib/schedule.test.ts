import { describe, expect, it } from 'vitest';
import type { OperatorMatch } from './pack';
import { groupScheduleByTatami, selectScheduleMatches } from './schedule';

function match(partial: Partial<OperatorMatch> & Pick<OperatorMatch, 'id' | 'matchNo'>): OperatorMatch {
  const name = partial.id;
  return {
    eventId: 'evt',
    eventName: 'Nomor Uji',
    discipline: 'kumite',
    kataMode: 'wkf',
    judgesCount: 5,
    durationSec: 180,
    round: 0,
    index: 0,
    isBronze: false,
    label: 'Babak 1',
    a: {
      entryId: `${name}-a`,
      athleteId: `${name}-a`,
      name: `Aka ${name}`,
      contingent: 'Kontingen A',
      contingentId: null,
      seed: null,
    },
    b: {
      entryId: `${name}-b`,
      athleteId: `${name}-b`,
      name: `Ao ${name}`,
      contingent: 'Kontingen B',
      contingentId: null,
      seed: null,
    },
    winner: null,
    status: 'ready',
    scoreA: null,
    scoreB: null,
    result: null,
    tatami: null,
    orderNo: null,
    startedAt: null,
    completedAt: null,
    bracketSize: 8,
    ...partial,
  };
}

const sample: OperatorMatch[] = [
  match({ id: 't2-2', matchNo: 8, tatami: 2, orderNo: 2 }),
  match({ id: 't1-1', matchNo: 1, tatami: 1, orderNo: 1, status: 'live' }),
  match({ id: 't1-bronze', matchNo: 9, tatami: 1, orderNo: 1.5, isBronze: true }),
  match({ id: 't1-2', matchNo: 2, tatami: 1, orderNo: 2, status: 'completed' }),
  match({ id: 'bye', matchNo: 3, tatami: 1, orderNo: 3, status: 'walkover' }),
  match({ id: 'unset', matchNo: 4, status: 'pending' }),
  match({ id: 'empty', matchNo: 5, status: 'empty' }),
  match({ id: 'other-event', eventId: 'evt-2', eventName: 'Nomor Lain', matchNo: 6, tatami: 2, orderNo: 1 }),
];

describe('selectScheduleMatches', () => {
  it('sorts by tatami then running order, leaving byes/empty out and bronze last', () => {
    const rows = selectScheduleMatches(sample, { tatami: 'all', status: 'all', eventId: 'all' });
    expect(rows.map((row) => row.id)).toEqual([
      't1-1',
      't1-2',
      't1-bronze',
      'other-event',
      't2-2',
      'unset',
    ]);
  });

  it('filters by tatami, status, and event', () => {
    const live = selectScheduleMatches(sample, { tatami: 1, status: 'live', eventId: 'all' });
    expect(live.map((row) => row.id)).toEqual(['t1-1']);

    const done = selectScheduleMatches(sample, { tatami: 1, status: 'done', eventId: 'all' });
    expect(done.map((row) => row.id)).toEqual(['t1-2']);

    const upcoming = selectScheduleMatches(sample, { tatami: 'all', status: 'upcoming', eventId: 'evt-2' });
    expect(upcoming.map((row) => row.id)).toEqual(['other-event']);

    const unset = selectScheduleMatches(sample, { tatami: 'unset', status: 'all', eventId: 'all' });
    expect(unset.map((row) => row.id)).toEqual(['unset']);
  });

  it('groups selected matches by tatami in display order', () => {
    const rows = selectScheduleMatches(sample, { tatami: 'all', status: 'all', eventId: 'all' });
    const groups = groupScheduleByTatami(rows);
    expect(groups.map((group) => group.tatami)).toEqual([1, 2, null]);
    expect(groups[0].matches.map((row) => row.id)).toEqual(['t1-1', 't1-2', 't1-bronze']);
    expect(groups[1].matches.map((row) => row.id)).toEqual(['other-event', 't2-2']);
  });
});
