import { describe, expect, it } from 'vitest';
import type { OperatorMatch } from './pack';
import { buildScheduleGroups, selectScheduleMatches } from './schedule';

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

const classSample: OperatorMatch[] = [
  match({ id: 'up-1', eventId: 'evt-up', eventName: 'Belum Mulai', matchNo: 1, tatami: 1, orderNo: 1, status: 'pending' }),
  match({ id: 'up-2', eventId: 'evt-up', eventName: 'Belum Mulai', matchNo: 2, tatami: 1, orderNo: 2 }),
  match({ id: 'live-1', eventId: 'evt-live', eventName: 'Sedang Berjalan', matchNo: 3, tatami: 1, orderNo: 3, status: 'completed' }),
  match({ id: 'live-2', eventId: 'evt-live', eventName: 'Sedang Berjalan', matchNo: 4, tatami: 1, orderNo: 4, status: 'live' }),
  match({ id: 'live-3', eventId: 'evt-live', eventName: 'Sedang Berjalan', matchNo: 5, tatami: 1, orderNo: 5 }),
  match({ id: 'part-1', eventId: 'evt-part', eventName: 'Sebagian', matchNo: 6, tatami: 1, orderNo: 6, status: 'completed' }),
  match({ id: 'part-2', eventId: 'evt-part', eventName: 'Sebagian', matchNo: 7, tatami: 1, orderNo: 7 }),
  match({ id: 'done-1', eventId: 'evt-done', eventName: 'Selesai', matchNo: 8, tatami: 1, orderNo: 8, status: 'completed' }),
  match({ id: 'done-2', eventId: 'evt-done', eventName: 'Selesai', matchNo: 9, tatami: 1, orderNo: 9, status: 'completed' }),
];

describe('selectScheduleMatches', () => {
  it('sorts by tatami then running order (unplaced first like the web), leaving byes/empty out and bronze last', () => {
    const rows = selectScheduleMatches(sample, { tatami: 'all', status: 'all', eventId: 'all' });
    expect(rows.map((row) => row.id)).toEqual([
      'unset',
      't1-1',
      't1-2',
      't1-bronze',
      'other-event',
      't2-2',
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
});

describe('buildScheduleGroups', () => {
  it('groups rows into tatami cards with one class row per event', () => {
    const groups = buildScheduleGroups(sample, { tatami: 'all', status: 'all', eventId: 'all' });
    expect(groups.map((group) => group.tatami)).toEqual([null, 1, 2]);

    expect(groups[0].classes.map((item) => item.eventId)).toEqual(['evt']);
    expect(groups[0].classes[0].matches.map((row) => row.id)).toEqual(['unset']);
    expect(groups[0].classes[0].status).toBe('upcoming');
    expect(groups[0].liveClass).toBeNull();

    const tatamiOne = groups[1];
    expect(tatamiOne.classes.map((item) => item.eventId)).toEqual(['evt']);
    expect(tatamiOne.classes[0].matches.map((row) => row.id)).toEqual([
      't1-1',
      't1-2',
      't1-bronze',
    ]);
    expect(tatamiOne.classes[0]).toMatchObject({
      status: 'live',
      totalMatches: 3,
      remainingMatches: 2,
      allFinished: false,
    });
    expect(tatamiOne.liveClass?.eventId).toBe('evt');

    expect(groups[2].classes.map((item) => item.eventId)).toEqual(['evt-2', 'evt']);
    expect(groups[2].classes.map((item) => item.status)).toEqual(['upcoming', 'upcoming']);
    expect(groups[2].liveClass).toBeNull();
  });

  it('derives class status for upcoming, live, partial, and done classes', () => {
    const [group] = buildScheduleGroups(classSample, {
      tatami: 'all',
      status: 'all',
      eventId: 'all',
    });
    const byId = new Map(group.classes.map((item) => [item.eventId, item]));
    expect(byId.get('evt-up')).toMatchObject({
      status: 'upcoming',
      totalMatches: 2,
      remainingMatches: 2,
      liveMatch: null,
    });
    expect(byId.get('evt-live')).toMatchObject({
      status: 'live',
      totalMatches: 3,
      remainingMatches: 2,
    });
    expect(byId.get('evt-live')?.liveMatch?.id).toBe('live-2');
    expect(byId.get('evt-part')).toMatchObject({
      status: 'partial',
      totalMatches: 2,
      remainingMatches: 1,
      liveMatch: null,
    });
    expect(byId.get('evt-done')).toMatchObject({
      status: 'done',
      totalMatches: 2,
      remainingMatches: 0,
      allFinished: true,
      liveMatch: null,
    });
    expect(group.liveClass?.eventId).toBe('evt-live');
  });

  it('status filters hide matches without relabelling class status and drop empty classes', () => {
    const doneGroups = buildScheduleGroups(classSample, {
      tatami: 'all',
      status: 'done',
      eventId: 'all',
    });
    const doneClasses = doneGroups[0].classes;
    expect(doneClasses.map((item) => item.eventId)).toEqual(['evt-live', 'evt-part', 'evt-done']);
    expect(doneClasses.find((item) => item.eventId === 'evt-live')).toMatchObject({
      status: 'live',
      matches: [expect.objectContaining({ id: 'live-1' })],
    });
    expect(doneClasses.find((item) => item.eventId === 'evt-done')?.matches.map((row) => row.id)).toEqual([
      'done-1',
      'done-2',
    ]);
    expect(doneGroups[0].liveClass?.eventId).toBe('evt-live');

    const upcomingGroups = buildScheduleGroups(classSample, {
      tatami: 'all',
      status: 'upcoming',
      eventId: 'all',
    });
    expect(upcomingGroups[0].classes.map((item) => item.eventId)).toEqual([
      'evt-up',
      'evt-live',
      'evt-part',
    ]);
    expect(upcomingGroups[0].classes.find((item) => item.eventId === 'evt-live')?.matches.map((row) => row.id)).toEqual([
      'live-3',
    ]);
  });

  it('filters by tatami and event before grouping', () => {
    const groups = buildScheduleGroups(classSample, {
      tatami: 'unset',
      status: 'all',
      eventId: 'all',
    });
    expect(groups).toEqual([]);

    const onlyPart = buildScheduleGroups(classSample, {
      tatami: 1,
      status: 'all',
      eventId: 'evt-part',
    });
    expect(onlyPart).toHaveLength(1);
    expect(onlyPart[0].classes.map((item) => item.eventId)).toEqual(['evt-part']);
    expect(onlyPart[0].liveClass).toBeNull();
  });
});
