import { isPowerOfTwo, nextPowerOfTwo, seedOrder, type AthleteRef, type MatchStatus, type ThirdPlaceMode } from '@karate/core';

/**
 * A renderer-agnostic description of one spreadsheet tab. The Apps Script
 * renderer only applies this plan; all bracket geometry lives here so it can
 * be unit-tested without a Google account.
 */
export interface BracketSheetPlan {
  sheetName: string;
  eventId: string;
  eventName: string;
  rows: number;
  columns: number;
  columnWidths: number[];
  rowHeights: number[];
  values: string[][];
  backgrounds: string[][];
  fontFamilies: string[][];
  fontSizes: number[][];
  fontWeights: Array<Array<'normal' | 'bold'>>;
  fontColors: string[][];
  horizontalAlignments: Array<Array<'left' | 'center' | 'right'>>;
  verticalAlignments: Array<Array<'top' | 'middle' | 'bottom'>>;
  wraps: Array<Array<'WRAP' | 'OVERFLOW' | 'CLIP'>>;
  merges: string[];
  borders: BracketSheetBorder[];
  images: BracketSheetImage[];
  tabColor: string | null;
}

export interface BracketSheetBorder {
  a1: string;
  top?: boolean;
  left?: boolean;
  bottom?: boolean;
  right?: boolean;
  color?: string;
  style?: 'SOLID' | 'DASHED' | 'DOTTED' | 'DOUBLE';
}

export interface BracketSheetImage {
  url: string;
  column: number;
  row: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export interface BracketSheetMatch {
  round: number;
  index: number;
  matchNo: number;
  isBronze: boolean;
  status: MatchStatus | string;
  a: AthleteRef | null;
  b: AthleteRef | null;
  winner: AthleteRef | null;
  loser: AthleteRef | null;
  scoreA?: number | null;
  scoreB?: number | null;
}

export interface BracketSheetResult {
  rank: number;
  medal: string | null;
  name: string;
  contingent: string;
}

export interface BracketSheetEventInput {
  id: string;
  name: string;
  bracketSize: number | null;
  thirdPlaceMode: ThirdPlaceMode | string;
  format?: 'festival' | 'regular';
  entries: AthleteRef[];
  /** Festival participant table order (registration order). Falls back to entries. */
  participants?: AthleteRef[];
  slots: Array<AthleteRef | null>;
  matches: BracketSheetMatch[];
  results: BracketSheetResult[];
}

export interface BracketSheetCompetitionInput {
  name: string;
  logoUrl?: string | null;
}

export interface BracketSheetWebAppConfig {
  spreadsheetUrl: string | null;
  webAppUrl: string | null;
  token: string | null;
  lastExportAt: string | null;
}

const COLORS = {
  red: '#FF0000',
  blue: '#4A86E8',
  black: '#000000',
  white: '#FFFFFF',
  ink: '#000000',
  muted: '#6B7280',
  headerBlue: '#CFE2F3',
  festivalTitle: '#00FF00',
  festivalYellow: '#FFFF00',
  festivalAka: '#EA9999',
  festivalAo: '#00FFFF',
};

const COLOR_WIDTH = 36;
const NAME_WIDTH = 240;
const SPACER_WIDTH = 40;
const TITLE_HEIGHT = 32;
const EVENT_HEIGHT = 26;
const SPACER_HEIGHT = 8;
const BRACKET_ROW_HEIGHT = 21;

function blankMatrix<T>(rows: number, columns: number, value: T): T[][] {
  return Array.from({ length: rows }, () => Array.from({ length: columns }, () => value));
}

function columnLetter(index: number): string {
  let value = index;
  let out = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    out = String.fromCharCode(65 + remainder) + out;
    value = Math.floor((value - 1) / 26);
  }
  return out;
}

function cellRef(row: number, column: number): string {
  return `${columnLetter(column)}${row}`;
}

function rangeRef(top: number, left: number, bottom: number, right: number): string {
  return `${cellRef(top, left)}:${cellRef(bottom, right)}`;
}

function outerBorder(a1: string, color = COLORS.black): BracketSheetBorder {
  return { a1, top: true, left: true, bottom: true, right: true, color, style: 'SOLID' };
}

export function sanitizeSheetName(value: string, fallback = 'BAGAN'): string {
  const clean = value
    .replace(/[[\]:*?/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  return clean || fallback;
}

function displayName(entry: AthleteRef | null | undefined): string {
  return (entry?.name ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
}

function displayContingent(entry: AthleteRef | null | undefined): string {
  return (entry?.contingent ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
}

function sortedEntries(entries: AthleteRef[]): AthleteRef[] {
  return [...entries].sort((a, b) => {
    const seedA = typeof a.seed === 'number' && a.seed > 0 ? a.seed : 9999;
    const seedB = typeof b.seed === 'number' && b.seed > 0 ? b.seed : 9999;
    if (seedA !== seedB) return seedA - seedB;
    return a.name.localeCompare(b.name, 'id');
  });
}

/**
 * If an event has participants but no saved draw yet, place them in standard
 * seeded order so the exported tab is still a usable bracket preview.
 */
function slotsFromEntries(entries: AthleteRef[], size: number): Array<AthleteRef | null> {
  const slots: Array<AthleteRef | null> = Array.from({ length: size }, () => null);
  const order = seedOrder(size);
  const positionBySeed = new Map<number, number>();
  order.forEach((seed, position) => positionBySeed.set(seed, position));
  sortedEntries(entries).forEach((entry, index) => {
    const position = positionBySeed.get(index + 1);
    if (position != null) slots[position] = entry;
  });
  return slots;
}

function slotsFromMatches(matches: BracketSheetMatch[], size: number): Array<AthleteRef | null> {
  const slots: Array<AthleteRef | null> = Array.from({ length: size }, () => null);
  for (const match of matches) {
    if (match.isBronze || match.round !== 0) continue;
    const left = match.index * 2;
    const right = left + 1;
    if (left < size) slots[left] = match.a ?? null;
    if (right < size) slots[right] = match.b ?? null;
  }
  return slots;
}

function matchMap(matches: BracketSheetMatch[]): Map<string, BracketSheetMatch> {
  const map = new Map<string, BracketSheetMatch>();
  for (const match of matches) {
    if (match.isBronze) continue;
    map.set(`${match.round}:${match.index}`, match);
  }
  return map;
}

function advancedEntry(match: BracketSheetMatch | null | undefined): AthleteRef | null {
  if (!match) return null;
  if (match.winner) return match.winner;
  const lone = match.a ?? match.b;
  if (!lone || (match.a && match.b)) return null;
  // A lone side only advances automatically for a first-round bye or a decided
  // walkover. In later rounds it may simply be waiting for the other branch.
  if (match.round === 0 || match.status === 'walkover' || match.status === 'empty') return lone;
  return null;
}

/**
 * Top row of the 2-row winner box for pair `pair` (1 = quarterfinal slots in a
 * 16 bracket, 4 = champion). Derived from the reference sheet:
 * 6, 14, 22... then 10, 26... then 18, 50... then 34.
 */
function winnerBlockTopRow(pair: number, index: number): number {
  return 2 ** (pair + 1) + 2 + index * 2 ** (pair + 2);
}

interface MedalRow {
  rank: number;
  names: string[];
  contingents: string[];
}

function medalRows(event: BracketSheetEventInput): MedalRow[] {
  const rows: MedalRow[] = [];
  const results = event.results.filter((result) => result.medal || result.rank <= 3);
  if (results.length > 0) {
    for (const result of results) {
      if (result.rank < 1 || result.rank > 3) continue;
      const existing = rows.find((row) => row.rank === result.rank);
      if (existing) {
        existing.names.push(displayName({ entryId: '', athleteId: '', name: result.name, contingent: result.contingent }));
        existing.contingents.push(result.contingent.toUpperCase());
      } else {
        rows.push({
          rank: result.rank,
          names: [result.name.toUpperCase()],
          contingents: [result.contingent.toUpperCase()],
        });
      }
    }
  }

  if (rows.length === 0) {
    const main = event.matches.filter((match) => !match.isBronze);
    if (main.length > 0) {
      const finalRound = Math.max(...main.map((match) => match.round));
      const final = main.find((match) => match.round === finalRound && match.index === 0);
      if (final?.winner) {
        rows.push({
          rank: 1,
          names: [displayName(final.winner)],
          contingents: [displayContingent(final.winner)],
        });
      }
      if (final?.loser) {
        rows.push({
          rank: 2,
          names: [displayName(final.loser)],
          contingents: [displayContingent(final.loser)],
        });
      }
      if (event.thirdPlaceMode === 'bronze_match') {
        const bronze = event.matches.find((match) => match.isBronze);
        if (bronze?.winner) {
          rows.push({
            rank: 3,
            names: [displayName(bronze.winner)],
            contingents: [displayContingent(bronze.winner)],
          });
        }
      } else {
        for (const semi of main.filter((match) => match.round === finalRound - 1)) {
          if (!semi.loser) continue;
          const existing = rows.find((row) => row.rank === 3);
          if (existing) {
            existing.names.push(displayName(semi.loser));
            existing.contingents.push(displayContingent(semi.loser));
          } else {
            rows.push({
              rank: 3,
              names: [displayName(semi.loser)],
              contingents: [displayContingent(semi.loser)],
            });
          }
        }
      }
    }
  }

  return rows.sort((a, b) => a.rank - b.rank);
}

function buildEmptyPlan(
  competition: BracketSheetCompetitionInput,
  event: BracketSheetEventInput,
): BracketSheetPlan {
  const columns = 6;
  const rows = 6;
  const values = blankMatrix<string>(rows, columns, '');
  const backgrounds = blankMatrix<string>(rows, columns, COLORS.white);
  const fontFamilies = blankMatrix<string>(rows, columns, 'Arial');
  const fontSizes = blankMatrix<number>(rows, columns, 10);
  const fontWeights = blankMatrix<'normal' | 'bold'>(rows, columns, 'normal');
  const fontColors = blankMatrix<string>(rows, columns, COLORS.ink);
  const horizontalAlignments = blankMatrix<'left' | 'center' | 'right'>(rows, columns, 'center');
  const verticalAlignments = blankMatrix<'top' | 'middle' | 'bottom'>(rows, columns, 'middle');
  const wraps = blankMatrix<'WRAP' | 'OVERFLOW' | 'CLIP'>(rows, columns, 'WRAP');

  values[0][0] = competition.name.toUpperCase();
  values[1][0] = event.name.toUpperCase();
  values[3][0] = 'Belum ada peserta pada nomor ini.';
  fontWeights[0][0] = 'bold';
  fontSizes[0][0] = 18;
  fontWeights[1][0] = 'bold';
  fontSizes[1][0] = 14;
  fontSizes[3][0] = 11;
  fontColors[3][0] = COLORS.muted;

  return {
    sheetName: sanitizeSheetName(event.name, 'BAGAN'),
    eventId: event.id,
    eventName: event.name,
    rows,
    columns,
    columnWidths: [32, 240, 32, 32, 32, 240],
    rowHeights: [TITLE_HEIGHT, EVENT_HEIGHT, SPACER_HEIGHT, 24, 18, 18],
    values,
    backgrounds,
    fontFamilies,
    fontSizes,
    fontWeights,
    fontColors,
    horizontalAlignments,
    verticalAlignments,
    wraps,
    merges: ['A1:F1', 'A2:F2', 'A4:F4'],
    borders: [],
    images: [],
    tabColor: null,
  };
}

function festivalPairRows(event: BracketSheetEventInput): Array<{
  aka: AthleteRef | null;
  ao: AthleteRef | null;
}> {
  const main = event.matches.filter((match) => !match.isBronze);
  if (main.length > 0) {
    return [...main]
      .sort(
        (a, b) =>
          a.matchNo - b.matchNo || a.round - b.round || a.index - b.index,
      )
      .map((match) => ({ aka: match.a ?? null, ao: match.b ?? null }));
  }
  const slots = event.slots ?? [];
  const pairs: Array<{ aka: AthleteRef | null; ao: AthleteRef | null }> = [];
  for (let index = 0; index < slots.length; index += 2) {
    const aka = slots[index] ?? null;
    const ao = slots[index + 1] ?? null;
    if (aka || ao) pairs.push({ aka, ao });
  }
  return pairs;
}

function buildFestivalSheetPlan(
  competition: BracketSheetCompetitionInput,
  event: BracketSheetEventInput,
): BracketSheetPlan {
  const participants =
    event.participants && event.participants.length > 0
      ? event.participants
      : event.entries ?? [];
  const pairs = festivalPairRows(event);
  const dataRows = Math.max(participants.length, pairs.length);
  const rows = 5 + dataRows;
  const columns = 7;
  const values = blankMatrix<string>(rows, columns, '');
  const backgrounds = blankMatrix<string>(rows, columns, COLORS.white);
  const fontFamilies = blankMatrix<string>(rows, columns, 'Arial');
  const fontSizes = blankMatrix<number>(rows, columns, 11);
  const fontWeights = blankMatrix<'normal' | 'bold'>(rows, columns, 'normal');
  const fontColors = blankMatrix<string>(rows, columns, COLORS.ink);
  const horizontalAlignments = blankMatrix<'left' | 'center' | 'right'>(rows, columns, 'left');
  const verticalAlignments = blankMatrix<'top' | 'middle' | 'bottom'>(rows, columns, 'middle');
  const wraps = blankMatrix<'WRAP' | 'OVERFLOW' | 'CLIP'>(rows, columns, 'OVERFLOW');
  const merges: string[] = ['A1:C1', 'A2:C2'];
  const borders: BracketSheetBorder[] = [];

  // Header block: competition name, event name, spacer row, green event band.
  values[0][0] = competition.name.toUpperCase();
  values[1][0] = event.name.toUpperCase();
  for (const rowIndex of [0, 1]) {
    fontWeights[rowIndex][0] = 'bold';
    fontSizes[rowIndex][0] = 11;
    horizontalAlignments[rowIndex][0] = 'center';
  }
  values[3][0] = event.name.toUpperCase();
  fontWeights[3][0] = 'bold';
  fontSizes[3][0] = 11;
  horizontalAlignments[3][0] = 'left';
  for (let column = 0; column < columns; column += 1) {
    backgrounds[3][column] = COLORS.festivalTitle;
  }

  // Table headers: participant table A:C and pair table E:G, separated by D.
  const headers: Array<[number, string]> = [
    [0, 'NO'],
    [1, 'NAMA ATLET'],
    [2, 'KONTINGEN'],
    [4, 'NO URUT'],
    [5, 'AKA'],
    [6, 'AO'],
  ];
  for (const [column, text] of headers) {
    values[4][column] = text;
    backgrounds[4][column] = COLORS.festivalYellow;
    fontWeights[4][column] = 'bold';
    fontSizes[4][column] = 11;
    horizontalAlignments[4][column] = 'center';
    borders.push(outerBorder(cellRef(5, column + 1)));
  }

  for (let index = 0; index < dataRows; index += 1) {
    const row = 6 + index;
    if (index < participants.length) {
      const participant = participants[index];
      values[row - 1][0] = String(index + 1);
      values[row - 1][1] = displayName(participant);
      values[row - 1][2] = displayContingent(participant);
      horizontalAlignments[row - 1][0] = 'center';
      for (const column of [0, 1, 2]) {
        borders.push(outerBorder(cellRef(row, column + 1)));
      }
    }
    if (index < pairs.length) {
      const pair = pairs[index];
      values[row - 1][4] = String(index + 1);
      values[row - 1][5] = displayName(pair.aka);
      values[row - 1][6] = displayName(pair.ao);
      backgrounds[row - 1][4] = COLORS.festivalYellow;
      backgrounds[row - 1][5] = COLORS.festivalAka;
      backgrounds[row - 1][6] = COLORS.festivalAo;
      horizontalAlignments[row - 1][4] = 'center';
      horizontalAlignments[row - 1][5] = 'left';
      horizontalAlignments[row - 1][6] = 'left';
      for (const column of [4, 5, 6]) {
        borders.push(outerBorder(cellRef(row, column + 1)));
      }
    }
  }

  const columnWidths = [5.63, 35, 41.25, 5.63, 9, 29.88, 28.63];
  const rowHeights = [
    TITLE_HEIGHT,
    EVENT_HEIGHT,
    SPACER_HEIGHT,
    22,
    22,
    ...Array.from({ length: dataRows }, () => BRACKET_ROW_HEIGHT),
  ];

  return {
    sheetName: sanitizeSheetName(event.name, 'FESTIVAL'),
    eventId: event.id,
    eventName: event.name,
    rows,
    columns,
    columnWidths,
    rowHeights,
    values,
    backgrounds,
    fontFamilies,
    fontSizes,
    fontWeights,
    fontColors,
    horizontalAlignments,
    verticalAlignments,
    wraps,
    merges,
    borders,
    images: [],
    tabColor: null,
  };
}

export function buildBracketSheetPlan(
  competition: BracketSheetCompetitionInput,
  event: BracketSheetEventInput,
): BracketSheetPlan {
  const entries = event.entries ?? [];
  const inputSlots = event.slots ?? [];
  if (entries.length === 0 && inputSlots.every((slot) => !slot) && event.matches.length === 0) {
    return buildEmptyPlan(competition, event);
  }
  if (event.format === 'festival') {
    return buildFestivalSheetPlan(competition, event);
  }

  const requestedSize = Math.max(
    event.bracketSize && isPowerOfTwo(event.bracketSize) ? event.bracketSize : 0,
    inputSlots.length,
    entries.length,
    2,
  );
  if (requestedSize > 128) {
    throw new Error('Jumlah peserta melebihi 128 atlet. Pecah nomor pertandingan terlebih dahulu.');
  }

  const size = nextPowerOfTwo(requestedSize);
  const rounds = Math.log2(size);
  const matchCount = size / 2;
  const columns = 2 + 4 * rounds;
  const bracketLastRow = 8 * matchCount + 1;
  // A 4-slot bracket is too short for the reference's bottom-right medal table:
  // placing it inside the bracket would overlap the second semifinal winner.
  const medalStartRow =
    size > 4 ? Math.max(6, bracketLastRow - 4) : size === 4 ? bracketLastRow + 2 : bracketLastRow + 3;
  const medalStartCol = size >= 4 ? Math.max(1, 1 + 4 * rounds - 4) : 1;
  const rows = Math.max(bracketLastRow, medalStartRow + 4);
  const lastColumn = columns;
  let slots: Array<AthleteRef | null>;
  if (inputSlots.some(Boolean)) {
    slots = Array.from({ length: size }, (_, index) => inputSlots[index] ?? null);
  } else if (entries.length > 0) {
    slots = slotsFromEntries(entries, size);
  } else {
    slots = slotsFromMatches(event.matches, size);
  }

  const values = blankMatrix<string>(rows, columns, '');
  const backgrounds = blankMatrix<string>(rows, columns, COLORS.white);
  const fontFamilies = blankMatrix<string>(rows, columns, 'Arial');
  const fontSizes = blankMatrix<number>(rows, columns, 10);
  const fontWeights = blankMatrix<'normal' | 'bold'>(rows, columns, 'normal');
  const fontColors = blankMatrix<string>(rows, columns, COLORS.ink);
  const horizontalAlignments = blankMatrix<'left' | 'center' | 'right'>(rows, columns, 'center');
  const verticalAlignments = blankMatrix<'top' | 'middle' | 'bottom'>(rows, columns, 'middle');
  const wraps = blankMatrix<'WRAP' | 'OVERFLOW' | 'CLIP'>(rows, columns, 'OVERFLOW');
  const merges: string[] = [];
  const borders: BracketSheetBorder[] = [];

  // All name columns read left-to-right and wrap long contingent names.
  for (let pair = 0; pair <= rounds; pair += 1) {
    const nameCol = 2 + 4 * pair;
    if (nameCol > columns) continue;
    for (let row = 0; row < rows; row += 1) {
      horizontalAlignments[row][nameCol - 1] = 'left';
      wraps[row][nameCol - 1] = 'WRAP';
    }
  }

  // Title block: exactly like the committee reference (black text, no fill).
  values[0][0] = competition.name.toUpperCase();
  values[1][0] = event.name.toUpperCase();
  fontWeights[0][0] = 'bold';
  fontSizes[0][0] = 18;
  fontWeights[1][0] = 'bold';
  fontSizes[1][0] = 14;
  merges.push(`A1:${columnLetter(lastColumn)}1`, `A2:${columnLetter(lastColumn)}2`);

  const winner = (match: BracketSheetMatch | undefined): AthleteRef | null => advancedEntry(match);
  const byRound = matchMap(event.matches);

  const writeBlock = (
    topRow: number,
    colorCol: number,
    nameCol: number,
    color: string,
    entry: AthleteRef | null,
  ): void => {
    backgrounds[topRow - 1][colorCol - 1] = color;
    backgrounds[topRow][colorCol - 1] = color;
    if (entry) {
      values[topRow - 1][nameCol - 1] = displayName(entry);
      values[topRow][nameCol - 1] = displayContingent(entry);
      fontWeights[topRow - 1][nameCol - 1] = 'bold';
      fontSizes[topRow - 1][nameCol - 1] = 10;
      fontSizes[topRow][nameCol - 1] = 8;
      fontColors[topRow - 1][nameCol - 1] = COLORS.ink;
      fontColors[topRow][nameCol - 1] = COLORS.muted;
    }
    // The color block spans both rows while the name and contingent rows are
    // boxed separately. This is what makes the connector line meet the shared
    // divider, exactly like the committee reference.
    merges.push(rangeRef(topRow, colorCol, topRow + 1, colorCol));
    borders.push(outerBorder(rangeRef(topRow, colorCol, topRow + 1, colorCol)));
    borders.push(outerBorder(cellRef(topRow, nameCol)));
    borders.push(outerBorder(cellRef(topRow + 1, nameCol)));
  };

  const isByeAdvance = (match: BracketSheetMatch | undefined): boolean =>
    Boolean(match && match.status === 'walkover' && (match.winner || match.a || match.b));
  // Bye winners go to the blue side (AO / B) of their next match. Winner boxes
  // follow the same rule so a bye that advances is blue, and the opponent from
  // a real match stays red.
  const winnerBoxColor = (round: number, index: number): string => {
    const match = byRound.get(`${round}:${index}`);
    const siblingIndex = index % 2 === 0 ? index + 1 : index - 1;
    const sibling = byRound.get(`${round}:${siblingIndex}`);
    if (isByeAdvance(match)) {
      // Two byes meeting each other: the top (even) one takes blue, the
      // bottom (odd) one takes red.
      if (index % 2 === 1 && isByeAdvance(sibling)) return COLORS.red;
      return COLORS.blue;
    }
    if (isByeAdvance(sibling)) return COLORS.red;
    return index % 2 === 0 ? COLORS.red : COLORS.blue;
  };

  // Round 1 athletes (pair 0). Each match is two 2-row blocks separated by a
  // 4-row gap; the gap is exactly where the next-round winner sits. A
  // first-round bye/empty slot stays an empty box; the athlete who advances
  // without playing is listed directly in the next-round winner box instead.
  for (let index = 0; index < matchCount; index += 1) {
    const topRow = 4 + index * 8;
    const match = byRound.get(`0:${index}`);
    const firstRoundBye = Boolean(
      match && (match.status === 'walkover' || match.status === 'empty'),
    );
    let a = firstRoundBye ? null : slots[index * 2] ?? null;
    let b = firstRoundBye ? null : slots[index * 2 + 1] ?? null;
    // If the draw has no saved slot rows, match sides are still useful.
    if (!a && !b && !firstRoundBye && match && (match.a || match.b)) {
      a = match.a ?? null;
      b = match.b ?? null;
    }
    writeBlock(topRow, 1, 2, COLORS.red, a);
    writeBlock(topRow + 4, 1, 2, COLORS.blue, b);
  }

  // Winner boxes for every following round, then the champion.
  for (let round = 0; round < rounds; round += 1) {
    const pair = round + 1;
    const colorCol = 1 + 4 * pair;
    const nameCol = colorCol + 1;
    const count = size / 2 ** (round + 1);
    for (let index = 0; index < count; index += 1) {
      const topRow = winnerBlockTopRow(pair, index);
      const match = byRound.get(`${round}:${index}`);
      const color = pair === rounds ? COLORS.black : winnerBoxColor(round, index);
      writeBlock(topRow, colorCol, nameCol, color, winner(match));
    }
  }

  // Bracket connectors: each source line runs from the athlete box to the
  // spine, the spine joins both source rows, and one target line runs from the
  // spine to the winner box. Every cell is emitted once with all of its edges:
  // Apps Script's Range.setBorder() turns off edges that are not listed, so
  // overlapping border entries would erase the connector corners.
  for (let round = 0; round < rounds; round += 1) {
    const count = size / 2 ** (round + 1);
    const sourceColorCol = 1 + 4 * round;
    const sourceNameCol = sourceColorCol + 1;
    const connectorLeft = sourceNameCol + 1;
    const connectorRight = sourceNameCol + 2;
    for (let index = 0; index < count; index += 1) {
      const sourceRows: number[] = [];
      if (round === 0) {
        sourceRows.push(4 + index * 8 + 1, 4 + index * 8 + 5);
      } else {
        const priorCount = size / 2 ** round;
        const first = index * 2;
        const second = first + 1;
        if (first < priorCount) {
          sourceRows.push(winnerBlockTopRow(round, first) + 1);
        }
        if (second < priorCount) {
          sourceRows.push(winnerBlockTopRow(round, second) + 1);
        }
      }
      const targetRow = winnerBlockTopRow(round + 1, index) + 1;
      if (sourceRows.length === 0) continue;

      const firstSourceRow = Math.min(...sourceRows);
      const lastSourceRow = Math.max(...sourceRows);
      const cells = new Map<
        string,
        { row: number; column: number; top: boolean; left: boolean; bottom: boolean; right: boolean }
      >();
      const addCell = (
        row: number,
        column: number,
        edges: Partial<{ top: boolean; left: boolean; bottom: boolean; right: boolean }>,
      ): void => {
        const key = `${row}:${column}`;
        const cell = cells.get(key) ?? {
          row,
          column,
          top: false,
          left: false,
          bottom: false,
          right: false,
        };
        cell.top = cell.top || Boolean(edges.top);
        cell.left = cell.left || Boolean(edges.left);
        cell.bottom = cell.bottom || Boolean(edges.bottom);
        cell.right = cell.right || Boolean(edges.right);
        cells.set(key, cell);
      };

      // Source lines run from the athlete box to the spine. The source cells
      // also own the left edge so they stay attached to the box even when the
      // box border is drawn as a separate range.
      addCell(firstSourceRow, connectorLeft, { top: true, left: true });
      addCell(lastSourceRow, connectorLeft, { top: true, left: true });
      // The spine joins both source lines and ends on the lower line instead
      // of continuing one row below it.
      for (let row = firstSourceRow; row < lastSourceRow; row += 1) {
        addCell(row, connectorLeft, { right: true });
      }
      // This spine cell sits beside the top row of the lower source box. Its
      // left edge must stay on, otherwise setBorder(false) clears the shared
      // edge and leaves a gap in the box's right border.
      addCell(lastSourceRow - 1, connectorLeft, { bottom: true, left: true });
      // Target line from the spine to the winner box, aligned with the middle
      // of the two-row winner box.
      addCell(targetRow, connectorRight, { top: true, left: true, right: true });

      for (const cell of cells.values()) {
        const border: BracketSheetBorder = {
          a1: cellRef(cell.row, cell.column),
          color: COLORS.black,
          style: 'SOLID',
        };
        if (cell.top) border.top = true;
        if (cell.left) border.left = true;
        if (cell.bottom) border.bottom = true;
        if (cell.right) border.right = true;
        borders.push(border);
      }
    }
  }

  // Medal table at the bottom-right, matching the reference's NO / NAME /
  // CONTINGENT block and black closing bar.
  const medalNameCol = medalStartCol + 1;
  const medalNameEndCol = medalNameCol + 2;
  const medalContingentCol = medalNameEndCol + 1;
  const medalContingentEndCol = medalContingentCol + 1;
  const medals = medalRows(event);

  values[medalStartRow - 1][medalStartCol - 1] = 'NO';
  values[medalStartRow - 1][medalNameCol - 1] = 'NAMA PESERTA JUARA';
  values[medalStartRow - 1][medalContingentCol - 1] = 'KONTINGEN';
  for (let column = medalStartCol; column <= medalContingentEndCol; column += 1) {
    backgrounds[medalStartRow - 1][column - 1] = COLORS.headerBlue;
    fontWeights[medalStartRow - 1][column - 1] = 'bold';
    fontSizes[medalStartRow - 1][column - 1] = 9;
    horizontalAlignments[medalStartRow - 1][column - 1] = 'center';
    wraps[medalStartRow - 1][column - 1] = 'WRAP';
  }
  merges.push(
    rangeRef(medalStartRow, medalNameCol, medalStartRow, medalNameEndCol),
    rangeRef(medalStartRow, medalContingentCol, medalStartRow, medalContingentEndCol),
  );

  for (let rank = 1; rank <= 3; rank += 1) {
    const row = medalStartRow + rank;
    const medal = medals.find((item) => item.rank === rank);
    values[row - 1][medalStartCol - 1] = String(rank);
    values[row - 1][medalNameCol - 1] = medal?.names.filter(Boolean).join(' / ') ?? '';
    values[row - 1][medalContingentCol - 1] = medal?.contingents.filter(Boolean).join(' / ') ?? '';
    fontSizes[row - 1][medalStartCol - 1] = 9;
    fontWeights[row - 1][medalStartCol - 1] = 'bold';
    fontSizes[row - 1][medalNameCol - 1] = 9;
    fontSizes[row - 1][medalContingentCol - 1] = 9;
    horizontalAlignments[row - 1][medalNameCol - 1] = 'left';
    horizontalAlignments[row - 1][medalContingentCol - 1] = 'left';
    wraps[row - 1][medalNameCol - 1] = 'WRAP';
    wraps[row - 1][medalContingentCol - 1] = 'WRAP';
    merges.push(
      rangeRef(row, medalNameCol, row, medalNameEndCol),
      rangeRef(row, medalContingentCol, row, medalContingentEndCol),
    );
  }

  const blackBarRow = medalStartRow + 4;
  for (let column = medalStartCol; column <= medalContingentEndCol; column += 1) {
    backgrounds[blackBarRow - 1][column - 1] = COLORS.black;
  }
  merges.push(rangeRef(blackBarRow, medalStartCol, blackBarRow, medalContingentEndCol));

  for (let row = medalStartRow; row <= medalStartRow + 3; row += 1) {
    borders.push(
      outerBorder(rangeRef(row, medalStartCol, row, medalStartCol)),
      outerBorder(rangeRef(row, medalNameCol, row, medalNameEndCol)),
      outerBorder(rangeRef(row, medalContingentCol, row, medalContingentEndCol)),
    );
  }

  // Optional competition logo in the open centre-right area. Only for the
  // reference-sized 16-slot bracket so it never covers a match box.
  const images: BracketSheetImage[] = [];
  const logoUrl = competition.logoUrl?.trim();
  if (size === 16 && logoUrl && /^https?:\/\//i.test(logoUrl)) {
    images.push({
      url: logoUrl,
      column: Math.max(1, 1 + 4 * rounds - 8),
      row: Math.max(6, medalStartRow - 30),
      offsetX: 0,
      offsetY: 0,
      width: 110,
      height: 110,
    });
  }

  const columnWidths: number[] = [];
  for (let column = 1; column <= columns; column += 1) {
    const offset = (column - 1) % 4;
    if (offset === 0) columnWidths.push(COLOR_WIDTH);
    else if (offset === 1) columnWidths.push(NAME_WIDTH);
    else columnWidths.push(SPACER_WIDTH);
  }

  const rowHeights: number[] = [];
  for (let row = 1; row <= rows; row += 1) {
    if (row === 1) rowHeights.push(TITLE_HEIGHT);
    else if (row === 2) rowHeights.push(EVENT_HEIGHT);
    else if (row === 3) rowHeights.push(SPACER_HEIGHT);
    else rowHeights.push(BRACKET_ROW_HEIGHT);
  }

  return {
    sheetName: sanitizeSheetName(event.name, 'BAGAN'),
    eventId: event.id,
    eventName: event.name,
    rows,
    columns,
    columnWidths,
    rowHeights,
    values,
    backgrounds,
    fontFamilies,
    fontSizes,
    fontWeights,
    fontColors,
    horizontalAlignments,
    verticalAlignments,
    wraps,
    merges,
    borders,
    images,
    tabColor: null,
  };
}

export function readBracketSheetConfig(settings: Record<string, unknown> | null | undefined): BracketSheetWebAppConfig {
  const raw = settings?.bracketSheet;
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const stringOrNull = (input: unknown): string | null =>
    typeof input === 'string' && input.trim() ? input.trim() : null;
  return {
    spreadsheetUrl: stringOrNull(value.spreadsheetUrl),
    webAppUrl: stringOrNull(value.webAppUrl),
    token: stringOrNull(value.token),
    lastExportAt: stringOrNull(value.lastExportAt),
  };
}

export function sheetUrlForGid(spreadsheetUrl: string | null, gid: number | null | undefined): string | null {
  if (!spreadsheetUrl) return null;
  try {
    const url = new URL(spreadsheetUrl);
    if (gid != null) url.hash = `gid=${gid}`;
    return url.toString();
  } catch {
    return spreadsheetUrl;
  }
}

export interface BracketSheetWebAppResult {
  ok: boolean;
  sheetName?: string;
  gid?: number;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  time?: string;
  error?: string;
}

export async function invokeBracketSheetWebApp(
  webAppUrl: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<BracketSheetWebAppResult> {
  let response: Response;
  try {
    response = await fetchImpl(webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      signal: AbortSignal.timeout(280_000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Tidak dapat menghubungi Web App Google Apps Script: ${message}`);
  }

  const text = await response.text();
  const trimmed = text.trim();
  if (!response.ok) {
    throw new Error(`Web App membalas HTTP ${response.status}. Periksa URL deployment.`);
  }
  if (trimmed.startsWith('<')) {
    throw new Error(
      'Web App membalas halaman HTML. Pastikan deployment "Siapa saja" (Anyone) dan URL berakhiran /exec.',
    );
  }

  let parsed: BracketSheetWebAppResult;
  try {
    parsed = JSON.parse(trimmed) as BracketSheetWebAppResult;
  } catch {
    throw new Error('Respons Web App bukan JSON yang valid. Periksa kembali deployment Apps Script.');
  }
  if (!parsed?.ok) {
    throw new Error(parsed?.error?.trim() || 'Web App Google Apps Script gagal memproses permintaan.');
  }
  return parsed;
}
