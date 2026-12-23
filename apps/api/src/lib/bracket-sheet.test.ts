import { describe, expect, it } from 'vitest';
import type { AthleteRef } from '@karate/core';
import {
  buildBracketSheetPlan,
  readBracketSheetConfig,
  sanitizeSheetName,
  sheetUrlForGid,
  type BracketSheetEventInput,
} from './bracket-sheet';

function athlete(index: number): AthleteRef {
  return {
    entryId: `e${index}`,
    athleteId: `a${index}`,
    name: `Atlet ${index}`,
    contingent: `Kontingen ${index}`,
  };
}

function eventInput(overrides: Partial<BracketSheetEventInput> = {}): BracketSheetEventInput {
  return {
    id: 'evt-1',
    name: 'Kumite Putra -60kg',
    bracketSize: null,
    thirdPlaceMode: 'two_bronze',
    entries: [],
    slots: [],
    matches: [],
    results: [],
    ...overrides,
  };
}

function expandA1(a1: string): string[] {
  const match = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(a1);
  if (!match) throw new Error(`Invalid A1 reference: ${a1}`);
  const columnIndex = (letters: string): number =>
    [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0);
  const startColumn = columnIndex(match[1]);
  const startRow = Number(match[2]);
  const endColumn = match[3] ? columnIndex(match[3]) : startColumn;
  const endRow = match[4] ? Number(match[4]) : startRow;
  const cells: string[] = [];
  for (let row = startRow; row <= endRow; row += 1) {
    for (let column = startColumn; column <= endColumn; column += 1) {
      cells.push(`${row}:${column}`);
    }
  }
  return cells;
}

describe('buildBracketSheetPlan', () => {
  it('creates a readable empty tab when the event has no participants', () => {
    const plan = buildBracketSheetPlan({ name: 'Kejuaraan Kota' }, eventInput());
    expect(plan.values[0][0]).toBe('KEJUARAAN KOTA');
    expect(plan.values[1][0]).toBe('KUMITE PUTRA -60KG');
    expect(plan.values[3][0]).toContain('Belum ada peserta');
    expect(plan.merges).toContain('A1:F1');
    expect(plan.sheetName).toBe('Kumite Putra -60kg');
  });

  it('lays out a 4-slot bracket with winners and a medal table', () => {
    const [first, second, third, fourth] = [athlete(1), athlete(2), athlete(3), athlete(4)];
    const plan = buildBracketSheetPlan(
      { name: 'Kejuaraan Kota' },
      eventInput({
        entries: [first, second, third, fourth],
        matches: [
          {
            round: 0,
            index: 0,
            matchNo: 1,
            isBronze: false,
            status: 'completed',
            a: first,
            b: fourth,
            winner: first,
            loser: fourth,
          },
          {
            round: 0,
            index: 1,
            matchNo: 2,
            isBronze: false,
            status: 'completed',
            a: second,
            b: third,
            winner: third,
            loser: second,
          },
          {
            round: 1,
            index: 0,
            matchNo: 3,
            isBronze: false,
            status: 'completed',
            a: first,
            b: third,
            winner: first,
            loser: third,
          },
        ],
      }),
    );

    expect(plan.rows).toBe(23);
    expect(plan.columns).toBe(10);
    expect(plan.columnWidths[1]).toBe(240);
    expect(plan.values[0][0]).toBe('KEJUARAAN KOTA');
    expect(plan.values[1][0]).toBe('KUMITE PUTRA -60KG');

    // Standard seed order for 4 slots is 1, 4, 2, 3.
    expect(plan.values[3][1]).toBe('ATLET 1');
    expect(plan.values[7][1]).toBe('ATLET 4');
    expect(plan.values[11][1]).toBe('ATLET 2');
    expect(plan.values[15][1]).toBe('ATLET 3');

    // Winner of match 1 sits between its two slots; winner of the final is black.
    expect(plan.values[5][5]).toBe('ATLET 1');
    expect(plan.values[9][9]).toBe('ATLET 1');
    expect(plan.backgrounds[9][8]).toBe('#000000');

    // Medal table E19:J23, below the bracket so it never covers a match box.
    expect(plan.values[18][4]).toBe('NO');
    expect(plan.values[18][5]).toBe('NAMA PESERTA JUARA');
    expect(plan.values[19][5]).toBe('ATLET 1');
    expect(plan.values[20][5]).toBe('ATLET 3');
    expect(plan.values[21][5]).toBe('ATLET 4 / ATLET 2');
    expect(plan.merges).toContain('F19:H19');
    expect(plan.merges).toContain('I19:J19');
    expect(plan.merges).toContain('E23:J23');
    expect(plan.backgrounds[22][4]).toBe('#000000');
  });

  it('leaves bye slots empty and falls back to seeded slots when no draw is saved', () => {
    const plan = buildBracketSheetPlan(
      { name: 'Kejuaraan Kota' },
      eventInput({ entries: [1, 2, 3, 4, 5].map(athlete) }),
    );

    expect(plan.rows).toBe(33);
    expect(plan.columns).toBe(14);
    // Seed order 8: 1, 8, 4, 5, 2, 7, 3, 6 -> only five athletes.
    expect(plan.values[3][1]).toBe('ATLET 1');
    expect(plan.values[7][1]).toBe('');
    expect(plan.values[11][1]).toBe('ATLET 4');
    expect(plan.values[15][1]).toBe('ATLET 5');
    expect(plan.values[19][1]).toBe('ATLET 2');
    expect(plan.values[23][1]).toBe('');
    expect(plan.values[27][1]).toBe('ATLET 3');
    expect(plan.values[31][1]).toBe('');
  });

  it('does not advance a lone athlete past a match still waiting for an opponent', () => {
    const [first, second, third] = [athlete(1), athlete(2), athlete(3)];
    const plan = buildBracketSheetPlan(
      { name: 'Kejuaraan Kota' },
      eventInput({
        entries: [first, second, third],
        matches: [
          {
            round: 0,
            index: 0,
            matchNo: 1,
            isBronze: false,
            status: 'walkover',
            a: first,
            b: null,
            winner: first,
            loser: null,
          },
          {
            round: 0,
            index: 1,
            matchNo: 2,
            isBronze: false,
            status: 'ready',
            a: second,
            b: third,
            winner: null,
            loser: null,
          },
          {
            round: 1,
            index: 0,
            matchNo: 3,
            isBronze: false,
            status: 'pending',
            a: first,
            b: null,
            winner: null,
            loser: null,
          },
        ],
      }),
    );

    // The first-round bye box stays empty; the athlete is listed directly in
    // the next round on the blue side instead.
    expect(plan.values[3][1]).toBe('');
    expect(plan.values[7][1]).toBe('');
    expect(plan.values[5][5]).toBe('ATLET 1');
    expect(plan.backgrounds[5][4]).toBe('#4A86E8');
    // The final must stay open until the other semifinal is decided.
    expect(plan.values[9][9]).toBe('');
    expect(plan.backgrounds[9][8]).toBe('#000000');
  });

  it('keeps the medal table below the bracket for a two-athlete final', () => {
    const plan = buildBracketSheetPlan(
      { name: 'Kejuaraan Kota' },
      eventInput({ entries: [athlete(1), athlete(2)] }),
    );
    expect(plan.rows).toBe(16);
    expect(plan.columns).toBe(6);
    // Champion box E6:F6, medal header starts at row 12 instead of overlapping.
    expect(plan.backgrounds[5][4]).toBe('#000000');
    expect(plan.values[11][0]).toBe('NO');
    expect(plan.values[11][1]).toBe('NAMA PESERTA JUARA');
  });

  it('matches the committee reference geometry for a 16-slot bracket', () => {
    // Padded names keep alphabetical sorting identical to seed order.
    const entries = Array.from({ length: 16 }, (_, index) => {
      const number = String(index + 1).padStart(2, '0');
      return { ...athlete(index + 1), name: `ATLET ${number}`, contingent: `KONTINGEN ${number}` };
    });
    const plan = buildBracketSheetPlan(
      { name: 'Kejuaraan Kota' },
      eventInput({ entries }),
    );

    expect(plan.rows).toBe(65);
    expect(plan.columns).toBe(18);
    expect(plan.merges).toContain('A1:R1');
    expect(plan.merges).toContain('A2:R2');

    // Round 1 blocks, two rows per athlete, four rows between opponents.
    expect(plan.values[3][1]).toBe('ATLET 01');
    expect(plan.values[7][1]).toBe('ATLET 16');
    expect(plan.values[11][1]).toBe('ATLET 08');
    expect(plan.values[15][1]).toBe('ATLET 09');
    expect(plan.values[59][1]).toBe('ATLET 06');
    expect(plan.values[63][1]).toBe('ATLET 11');

    // Winner boxes follow 6, 14... then 10, 26... then 18, 50... and Q34.
    expect(plan.backgrounds[5][4]).toBe('#FF0000');
    expect(plan.backgrounds[13][4]).toBe('#4A86E8');
    expect(plan.backgrounds[9][8]).toBe('#FF0000');
    expect(plan.backgrounds[49][12]).toBe('#4A86E8');
    expect(plan.backgrounds[33][16]).toBe('#000000');

    // Each block merges its color cells and boxes the name/contingent rows
    // separately, just like the committee reference.
    expect(plan.merges).toContain('A4:A5');
    expect(plan.merges).toContain('E6:E7');
    expect(plan.merges).toContain('Q34:Q35');

    // Connectors are solid elbows: source lines stop at the spine, the spine
    // joins both sources, and the target line reaches the winner box.
    const borderAt = (a1: string) => plan.borders.filter((border) => border.a1 === a1);
    expect(borderAt('C5')).toEqual([
      expect.objectContaining({ top: true, left: true, right: true }),
    ]);
    expect(borderAt('C6')).toEqual([expect.objectContaining({ right: true })]);
    expect(borderAt('C7')).toEqual([expect.objectContaining({ right: true })]);
    expect(borderAt('C8')).toEqual([
      expect.objectContaining({ bottom: true, left: true, right: true }),
    ]);
    expect(borderAt('C9')).toEqual([expect.objectContaining({ top: true, left: true })]);
    expect(borderAt('D7')).toEqual([
      expect.objectContaining({ top: true, left: true, right: true }),
    ]);
    expect(borderAt('D5')).toHaveLength(0);
    expect(borderAt('D9')).toHaveLength(0);
    expect(borderAt('G7')).toEqual([
      expect.objectContaining({ top: true, left: true, right: true }),
    ]);
    expect(borderAt('G14')).toEqual([
      expect.objectContaining({ bottom: true, left: true, right: true }),
    ]);
    expect(borderAt('G15')).toEqual([expect.objectContaining({ top: true, left: true })]);
    expect(borderAt('H11')).toEqual([
      expect.objectContaining({ top: true, left: true, right: true }),
    ]);
    expect(borderAt('B4')).toEqual([
      expect.objectContaining({ top: true, left: true, bottom: true, right: true }),
    ]);
    expect(borderAt('B5')).toEqual([
      expect.objectContaining({ top: true, left: true, bottom: true, right: true }),
    ]);

    // Medal table header at M61, three rank rows, black closing bar at row 65.
    expect(plan.values[60][12]).toBe('NO');
    expect(plan.values[60][13]).toBe('NAMA PESERTA JUARA');
    expect(plan.values[60][16]).toBe('KONTINGEN');
    expect(plan.values[63][12]).toBe('3');
    expect(plan.backgrounds[64][12]).toBe('#000000');
    expect(plan.values.flat()).not.toContain('BYE');
  });

  it('never emits two border entries for the same cell', () => {
    for (const count of [2, 4, 8, 16]) {
      const plan = buildBracketSheetPlan(
        { name: 'Kejuaraan Kota' },
        eventInput({
          entries: Array.from({ length: count }, (_, index) => athlete(index + 1)),
        }),
      );
      const seen = new Set<string>();
      for (const border of plan.borders) {
        for (const cell of expandA1(border.a1)) {
          if (seen.has(cell)) {
            throw new Error(`Border entry ganda pada bagan ${count} slot: ${cell}`);
          }
          seen.add(cell);
        }
      }
    }
  });

  it('rejects brackets larger than 128 slots', () => {
    expect(() =>
      buildBracketSheetPlan(
        { name: 'Kejuaraan Kota' },
        eventInput({ entries: Array.from({ length: 129 }, (_, index) => athlete(index + 1)) }),
      ),
    ).toThrow(/128/);
  });
});

describe('buildBracketSheetPlan festival format', () => {
  const participants = [athlete(3), athlete(1), athlete(2)];

  it('renders two tables side by side with the sheet colors and no bracket tree', () => {
    const [aka1, ao1, bye] = [athlete(3), athlete(1), athlete(2)];
    const plan = buildBracketSheetPlan(
      { name: 'Kejuaraan Piala Kemenag' },
      eventInput({
        name: 'Festival SMP/MTS Kumite -45 Kg Putra',
        format: 'festival',
        participants: [aka1, ao1, bye],
        entries: [ao1, bye, aka1],
        matches: [
          {
            round: 1,
            index: 0,
            matchNo: 2,
            isBronze: false,
            status: 'pending',
            a: bye,
            b: null,
            winner: null,
            loser: null,
          },
          {
            round: 0,
            index: 0,
            matchNo: 1,
            isBronze: false,
            status: 'ready',
            a: aka1,
            b: ao1,
            winner: null,
            loser: null,
          },
        ],
      }),
    );

    expect(plan.rows).toBe(8);
    expect(plan.columns).toBe(7);
    expect(plan.merges).toEqual(['A1:C1', 'A2:C2']);
    expect(plan.columnWidths).toEqual([5.63, 35, 41.25, 5.63, 9, 29.88, 28.63]);
    expect(plan.values[0][0]).toBe('KEJUARAAN PIALA KEMENAG');
    expect(plan.values[1][0]).toBe('FESTIVAL SMP/MTS KUMITE -45 KG PUTRA');
    expect(plan.backgrounds[3][0]).toBe('#00FF00');
    expect(plan.backgrounds[3][6]).toBe('#00FF00');

    // Table headers with yellow fill; column D stays blank.
    expect(plan.values[4].slice(0, 3)).toEqual(['NO', 'NAMA ATLET', 'KONTINGEN']);
    expect(plan.values[4].slice(4, 7)).toEqual(['NO URUT', 'AKA', 'AO']);
    expect(plan.values[4][3]).toBe('');
    expect(plan.backgrounds[4][0]).toBe('#FFFF00');
    expect(plan.backgrounds[4][6]).toBe('#FFFF00');
    expect(plan.backgrounds[4][3]).toBe('#FFFFFF');

    // Participant table keeps the registration order passed in.
    expect(plan.values[5].slice(0, 3)).toEqual(['1', 'ATLET 3', 'KONTINGEN 3']);
    expect(plan.values[6].slice(0, 3)).toEqual(['2', 'ATLET 1', 'KONTINGEN 1']);
    expect(plan.values[7].slice(0, 3)).toEqual(['3', 'ATLET 2', 'KONTINGEN 2']);

    // Pair rows are sorted by match number: M1 first, the bye row last.
    expect(plan.values[5].slice(4, 7)).toEqual(['1', 'ATLET 3', 'ATLET 1']);
    expect(plan.values[6].slice(4, 7)).toEqual(['2', 'ATLET 2', '']);
    expect(plan.backgrounds[5][4]).toBe('#FFFF00');
    expect(plan.backgrounds[5][5]).toBe('#EA9999');
    expect(plan.backgrounds[5][6]).toBe('#00FFFF');
    expect(plan.backgrounds[6][5]).toBe('#EA9999');
    expect(plan.backgrounds[6][6]).toBe('#00FFFF');

    // No bracket tree, medals, or third-place block.
    const joined = plan.values.flat().join(' ');
    expect(joined).not.toContain('PESERTA JUARA');
    expect(joined).not.toContain('JUARA 3');
    expect(joined).not.toContain('MEDALI');
    expect(joined).not.toContain('PERUNGGU');
    expect(plan.borders.length).toBeGreaterThan(0);
  });

  it('keeps even festivals pair-only without a bye row', () => {
    const eight = Array.from({ length: 8 }, (_, index) => athlete(index + 1));
    const matches = Array.from({ length: 4 }, (_, index) => ({
      round: 0,
      index,
      matchNo: index + 1,
      isBronze: false,
      status: 'ready',
      a: eight[index * 2],
      b: eight[index * 2 + 1],
      winner: null,
      loser: null,
    }));
    const plan = buildBracketSheetPlan(
      { name: 'Kejuaraan Kota' },
      eventInput({
        name: 'Festival Kumite -45',
        format: 'festival',
        participants: eight,
        entries: eight,
        matches,
      }),
    );
    expect(plan.rows).toBe(13);
    expect(plan.values[5][5]).toBe('ATLET 1');
    expect(plan.values[8][5]).toBe('ATLET 7');
    expect(plan.values[8][6]).toBe('ATLET 8');
    expect(plan.values.every((row) => !String(row[5] ?? '').includes('BYE'))).toBe(true);
  });

  it('falls back to drawn slots when festival matches are not loaded yet', () => {
    const [first, second, third] = [athlete(1), athlete(2), athlete(3)];
    const plan = buildBracketSheetPlan(
      { name: 'Kejuaraan Kota' },
      eventInput({
        format: 'festival',
        participants: [first, second, third],
        entries: [first, second, third],
        slots: [first, second, third, null],
      }),
    );
    expect(plan.rows).toBe(8);
    expect(plan.values[5].slice(4, 7)).toEqual(['1', 'ATLET 1', 'ATLET 2']);
    expect(plan.values[6].slice(4, 7)).toEqual(['2', 'ATLET 3', '']);
  });
});

describe('sheet helpers', () => {
  it('sanitizes invalid tab characters and keeps a fallback', () => {
    expect(sanitizeSheetName('Kumite [Putra]: -60kg / A*?')).toBe('Kumite Putra -60kg A');
    expect(sanitizeSheetName('   ')).toBe('BAGAN');
  });

  it('reads only string values from competition settings', () => {
    const config = readBracketSheetConfig({
      bracketSheet: {
        spreadsheetUrl: ' https://docs.google.com/spreadsheets/d/abc/edit ',
        webAppUrl: 42,
        token: 'rahasia',
      },
    });
    expect(config.spreadsheetUrl).toBe('https://docs.google.com/spreadsheets/d/abc/edit');
    expect(config.webAppUrl).toBeNull();
    expect(config.token).toBe('rahasia');
  });

  it('appends the tab gid to the spreadsheet link', () => {
    expect(sheetUrlForGid('https://docs.google.com/spreadsheets/d/abc/edit', 123)).toBe(
      'https://docs.google.com/spreadsheets/d/abc/edit#gid=123',
    );
    expect(sheetUrlForGid(null, 123)).toBeNull();
  });
});
