import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buildFestivalMatches,
  completeFestivalMatch,
  drawFestivalSlots,
  settleFestivalMatches,
} from '@karate/core';
import type { AthleteRef, MatchRow } from '../lib/types';
import { FestivalBoard } from './FestivalBoard';
import { FestivalMedalList, FestivalMedalTable } from './FestivalMedalTable';

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const participants: AthleteRef[] = [
  { entryId: 'e1', athleteId: 'a1', name: 'GHAZI HAZIQ', contingent: 'HIKARI' },
  { entryId: 'e2', athleteId: 'a2', name: 'MUHAMMAD RAIHAN ANIZAM', contingent: 'RENSHUU TEAM' },
  { entryId: 'e3', athleteId: 'a3', name: 'TUBAGUS MAULANA', contingent: 'TRISULA' },
  { entryId: 'e4', athleteId: 'a4', name: 'UGI PURNAWARMAN', contingent: 'ALLAYYINAH' },
  { entryId: 'e5', athleteId: 'a5', name: 'BAGUS MAULANA FEBRIANSYAH', contingent: 'DOJO UNIS' },
];

function festivalRows(count: number): { rows: MatchRow[]; slotOf: Map<number, string[]> } {
  const entries = participants.slice(0, count).map((entry) => ({
    entryId: entry.entryId,
    athleteId: entry.athleteId,
    name: entry.name,
    contingent: entry.contingent,
    contingentId: entry.contingentId ?? null,
  }));
  const draw = drawFestivalSlots(entries, { random: seeded(11) });
  const seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
  const rows: MatchRow[] = seeds.map((seed) => ({
    id: `m${seed.matchNo}`,
    eventId: 'evt-fest',
    round: seed.round,
    index: seed.index,
    matchNo: seed.matchNo,
    isBronze: false,
    label: 'Babak Festival',
    a: seed.a,
    b: seed.b,
    winner: seed.winner,
    loser: seed.loser,
    status: seed.status,
    scoreA: seed.scoreA ?? null,
    scoreB: seed.scoreB ?? null,
    result: null,
    tatami: null,
    orderNo: null,
    startedAt: null,
    completedAt: null,
  }));
  const slotOf = new Map<number, string[]>();
  for (const seed of seeds) slotOf.set(seed.matchNo, [seed.a?.entryId ?? '', seed.b?.entryId ?? '']);
  return { rows, slotOf };
}

describe('FestivalBoard', () => {
  it('renders only the pair bracket sorted by match number and shows No Urut once in the header', () => {
    const { rows } = festivalRows(5);
    // Feed the rows in reverse order to prove the board sorts by matchNo.
    const html = renderToStaticMarkup(
      <FestivalBoard matches={[...rows].reverse()} onMatchClick={() => undefined} />,
    );
    expect(html).toContain('3 pertandingan');
    expect(html).toContain('Pasangan pertandingan');
    expect(html).not.toContain('>Peserta<');
    expect(html).not.toContain('5 atlet');
    expect(html.match(/no urut/gi) ?? []).toHaveLength(1);
    for (const entry of participants) expect(html).toContain(entry.name);
    // Pairs: M1, M2, M3 (bye row last).
    const m1 = html.indexOf('Pertandingan 1:');
    const m2 = html.indexOf('Pertandingan 2:');
    const m3 = html.indexOf('Pertandingan 3:');
    expect(m1).toBeGreaterThan(-1);
    expect(m1).toBeLessThan(m2);
    expect(m2).toBeLessThan(m3);
    expect(html).toContain('Satu babak pasangan');
  });

  it('shows the empty side of the bye row as waiting and fills it after M1 completes', () => {
    const { rows, slotOf } = festivalRows(5);
    const pendingHtml = renderToStaticMarkup(<FestivalBoard matches={rows} />);
    expect(pendingHtml).toContain('Menunggu');
    expect(pendingHtml).toContain('belum ditentukan');
    expect(pendingHtml).toContain('>Menunggu</span>');

    const m1 = rows.find((row) => row.matchNo === 1)!;
    const winnerId = m1.a!.entryId;
    const winnerName = m1.a!.name;
    const loserName = m1.b!.name;
    const seedsAfter = completeFestivalMatch(
      rows.map((row) => ({
        round: row.round,
        index: row.index,
        matchNo: row.matchNo,
        isBronze: row.isBronze,
        a: row.a,
        b: row.b,
        winner: row.winner,
        loser: row.loser,
        status: row.status,
        scoreA: row.scoreA,
        scoreB: row.scoreB,
      })),
      1,
      winnerId,
      3,
      1,
    );
    const afterM1: MatchRow[] = rows.map((row) => {
      const seed = seedsAfter.find((item) => item.matchNo === row.matchNo)!;
      return {
        ...row,
        a: seed.a,
        b: seed.b,
        winner: seed.winner,
        loser: seed.loser,
        status: seed.status,
        scoreA: seed.scoreA ?? null,
        scoreB: seed.scoreB ?? null,
      };
    });
    const filler = afterM1.find((row) => row.matchNo === 3)!;
    expect(filler.status).toBe('ready');
    expect([filler.a?.entryId, filler.b?.entryId]).toContain(winnerId);
    // The old empty side is now filled; only one slot still equals the original bye.
    const original = slotOf.get(3)!;
    const stillHasEmpty = [filler.a?.entryId ?? '', filler.b?.entryId ?? ''].includes('');
    expect(stillHasEmpty).toBe(false);

    const filledHtml = renderToStaticMarkup(
      <FestivalBoard matches={afterM1} onMatchClick={() => undefined} />,
    );
    expect(filledHtml).not.toContain('belum ditentukan');
    // Completed M1 shows the per-match medal notes: winner gold, loser silver.
    expect(filledHtml).toContain('Emas');
    expect(filledHtml).toContain('Perak');
    const m1Section = filledHtml.slice(
      filledHtml.indexOf('Pertandingan 1:'),
      filledHtml.indexOf('Pertandingan 2:'),
    );
    expect(m1Section).toContain(winnerName);
    expect(m1Section).toContain(loserName);
    expect(m1Section).toContain('>3</span>');
    expect(m1Section).toContain('>1</span>');
    expect(original.length).toBe(2);
  });

  it('renders pair rows as buttons only when a click handler is provided', () => {
    const { rows } = festivalRows(4);
    const staticHtml = renderToStaticMarkup(<FestivalBoard matches={rows} />);
    expect(staticHtml).not.toContain('<button');
    const clickableHtml = renderToStaticMarkup(
      <FestivalBoard matches={rows} onMatchClick={() => undefined} />,
    );
    expect(clickableHtml).toContain('<button');
    expect(clickableHtml).toContain('Pertandingan 1:');
  });

  it('shows live score notes on both sides once a match has started', () => {
    const { rows } = festivalRows(4);
    const liveRows = rows.map((row, index) =>
      index === 0
        ? { ...row, status: 'live' as const, scoreA: 2, scoreB: 1, startedAt: new Date().toISOString() }
        : row,
    );
    const html = renderToStaticMarkup(<FestivalBoard matches={liveRows} />);
    expect(html).toContain('Live');
    expect(html).toContain('Skor');
    expect(html).toContain('aria-label="Skor Aka 2"');
    expect(html).toContain('aria-label="Skor Ao 1"');

    const startingRows = rows.map((row, index) =>
      index === 0
        ? {
            ...row,
            status: 'live' as const,
            scoreA: null,
            scoreB: null,
            startedAt: new Date().toISOString(),
          }
        : row,
    );
    const startingHtml = renderToStaticMarkup(<FestivalBoard matches={startingRows} />);
    expect(startingHtml).toContain('aria-label="Skor Aka 0"');
    expect(startingHtml).toContain('aria-label="Skor Ao 0"');
  });
});

describe('FestivalMedalTable', () => {
  const medalRows = [
    { contingentId: 'c1', contingent: 'HIKARI', gold: 2, silver: 1, bronze: 0, total: 3 },
    { contingentId: 'c2', contingent: 'RENSHUU TEAM', gold: 1, silver: 3, bronze: 0, total: 4 },
  ];

  it('shows only gold, silver, and total columns without bronze', () => {
    const html = renderToStaticMarkup(<FestivalMedalTable rows={medalRows} />);
    expect(html).toContain('>E</th>');
    expect(html).toContain('>P</th>');
    expect(html).toContain('>Total</th>');
    expect(html).not.toContain('>B</th>');
    expect(html).toContain('HIKARI');
    expect(html).toContain('RENSHUU TEAM');
    expect(html).toContain('>3</td>');
    expect(html).toContain('>4</td>');
  });

  it('renders the compact list with gold and silver counts', () => {
    const html = renderToStaticMarkup(<FestivalMedalList rows={medalRows} />);
    expect(html).toContain('2 emas');
    expect(html).toContain('1 perak');
    expect(html).toContain('3 perak');
  });
});
