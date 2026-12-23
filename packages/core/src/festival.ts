import type {
  AthleteRef,
  BracketMatchSeed,
  DrawEntryInput,
  DrawResult,
  DrawSlot,
  Medalist,
} from './types';
import { shuffle } from './bracket';

export const FESTIVAL_MATCH_LABEL = 'Babak Festival';

export function isFestivalEvent(event: {
  name?: string | null;
  ageGroup?: string | null;
  weightClass?: string | null;
}): boolean {
  return `${event.name ?? ''} ${event.ageGroup ?? ''} ${event.weightClass ?? ''}`
    .toLowerCase()
    .includes('festival');
}

export function isFestivalDraw(settings: unknown): boolean {
  if (!settings || typeof settings !== 'object') return false;
  return (settings as { format?: unknown }).format === 'festival';
}

export interface FestivalDrawResult extends DrawResult {
  format: 'festival';
  matchCount: number;
}

export interface FestivalDrawOptions {
  separateClubs?: boolean;
  random?: () => number;
}

function toFestivalRef(entry: DrawEntryInput): AthleteRef {
  return {
    entryId: entry.entryId,
    athleteId: entry.athleteId,
    name: entry.name,
    contingent: entry.contingent,
    contingentId: entry.contingentId ?? null,
    seed: entry.seed ?? null,
  };
}

function contingentKey(entry: DrawEntryInput): string {
  if (entry.contingentId) return `id:${entry.contingentId}`;
  return `name:${(entry.contingent ?? '').trim().toLowerCase()}`;
}

function sameContingent(left: DrawEntryInput, right: DrawEntryInput): boolean {
  return contingentKey(left) === contingentKey(right);
}

function festivalFillerMatch(matches: BracketMatchSeed[]): BracketMatchSeed | null {
  return matches.find((match) => !match.isBronze && match.round > 0 && match.index === 0) ?? null;
}

function festivalFeederMatch(matches: BracketMatchSeed[]): BracketMatchSeed | null {
  return matches.find((match) => !match.isBronze && match.round === 0 && match.index === 0) ?? null;
}

/**
 * Festival draw: one round of pairs. Every athlete competes once. Pairings are
 * random, AKA/AO sides are random, and when clubs are separated we retry the
 * shuffle until no unavoidable same-club pair remains (or keep the best try).
 * With an odd number of athletes the last row holds the bye athlete on one
 * side and an empty "Menunggu" side; the winner of M1 fills that empty side.
 */
export function drawFestivalSlots(
  entries: DrawEntryInput[],
  options: FestivalDrawOptions = {},
): FestivalDrawResult {
  if (entries.length === 0) throw new Error('Tidak ada peserta untuk diundi.');
  if (entries.length < 2) throw new Error('Festival membutuhkan minimal 2 peserta.');
  const random = options.random ?? Math.random;
  const separateClubs = options.separateClubs !== false;
  const hasBye = entries.length % 2 === 1;
  const rows = Math.ceil(entries.length / 2);
  const maxAttempts = separateClubs ? 400 : 1;

  let best: { pairs: Array<[DrawEntryInput, DrawEntryInput]>; bye: DrawEntryInput | null; clashes: number } | null =
    null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const order = shuffle(entries, random);
    const bye = hasBye ? order[order.length - 1] : null;
    const pool = hasBye ? order.slice(0, -1) : order;
    const pairs: Array<[DrawEntryInput, DrawEntryInput]> = [];
    let clashes = 0;
    for (let index = 0; index < pool.length; index += 2) {
      const pair: [DrawEntryInput, DrawEntryInput] = [pool[index], pool[index + 1]];
      if (separateClubs && sameContingent(pair[0], pair[1])) clashes += 1;
      pairs.push(pair);
    }
    if (!best || clashes < best.clashes) {
      best = { pairs, bye, clashes };
    }
    if (clashes === 0) break;
  }

  const chosen = best as {
    pairs: Array<[DrawEntryInput, DrawEntryInput]>;
    bye: DrawEntryInput | null;
    clashes: number;
  };

  const slots: DrawSlot[] = [];
  const placePair = (pair: [DrawEntryInput, DrawEntryInput], rowIndex: number): void => {
    const flipped = random() < 0.5;
    const aka = flipped ? pair[1] : pair[0];
    const ao = flipped ? pair[0] : pair[1];
    slots.push({ position: rowIndex * 2, entry: toFestivalRef(aka) });
    slots.push({ position: rowIndex * 2 + 1, entry: toFestivalRef(ao) });
  };

  chosen.pairs.forEach((pair, index) => placePair(pair, index));

  if (hasBye && chosen.bye) {
    const byeOnAka = random() < 0.5;
    const lastRow = rows - 1;
    slots.push({
      position: lastRow * 2,
      entry: byeOnAka ? toFestivalRef(chosen.bye) : null,
    });
    slots.push({
      position: lastRow * 2 + 1,
      entry: byeOnAka ? null : toFestivalRef(chosen.bye),
    });
  }

  const warnings: string[] = [];
  if (separateClubs && chosen.clashes > 0) {
    const clashing = new Set<string>();
    for (const [left, right] of chosen.pairs) {
      if (sameContingent(left, right)) clashing.add(left.contingent);
    }
    if (clashing.size > 0) {
      warnings.push(
        `Kontingen yang masih bertemu di babak festival: ${[...clashing].join(', ')}.`,
      );
    }
  }

  return {
    format: 'festival',
    bracketSize: 2 * rows,
    rounds: rows === 1 ? 1 : hasBye ? 2 : 1,
    slots,
    warnings,
    byes: hasBye ? 1 : 0,
    matchCount: rows,
  };
}

/**
 * Builds the festival match rows from the drawn slots. Regular rows are stored
 * in round 0 (index = row) with matchNo 1..rows-1. The bye row is stored as
 * round 1 index 0 with matchNo = rows so the rest-aware queue order keeps it
 * last without changing stored or displayed numbers.
 */
export function buildFestivalMatches(slots: DrawSlot[]): BracketMatchSeed[] {
  if (slots.length === 0 || slots.length % 2 !== 0) {
    throw new Error('Slot festival tidak valid.');
  }
  const rows = slots.length / 2;
  const filled = slots.filter((slot) => slot.entry).length;
  const hasBye = filled % 2 === 1;
  const matches: BracketMatchSeed[] = [];
  for (let row = 0; row < rows; row += 1) {
    const a = slots[row * 2]?.entry ?? null;
    const b = slots[row * 2 + 1]?.entry ?? null;
    const isFiller = hasBye && row === rows - 1;
    matches.push({
      round: isFiller ? 1 : 0,
      index: isFiller ? 0 : row,
      matchNo: isFiller ? rows : row + 1,
      a,
      b,
      winner: null,
      loser: null,
      status: 'pending',
    });
  }
  return matches;
}

/**
 * Festival matches never create walkovers: only completed or live results are
 * kept. The bye filler row stays pending while it has one athlete, and becomes
 * ready once the winner of M1 fills its empty side.
 */
export function settleFestivalMatches(matches: BracketMatchSeed[]): BracketMatchSeed[] {
  const out = matches.map((match) => ({ ...match }));
  const feeder = festivalFeederMatch(out);
  const filler = festivalFillerMatch(out);

  for (const match of out) {
    if (match === filler) continue;
    if (match.status === 'live' || match.status === 'completed') continue;
    match.winner = null;
    match.loser = null;
    match.status = match.a && match.b ? 'ready' : 'pending';
  }

  if (filler && filler.status !== 'live' && filler.status !== 'completed') {
    const feederWinner = feeder && feeder.status === 'completed' ? feeder.winner ?? null : null;
    if (feederWinner) {
      const onA = filler.a?.entryId === feederWinner.entryId;
      const onB = filler.b?.entryId === feederWinner.entryId;
      if (!onA && !onB) {
        if (!filler.a) filler.a = feederWinner;
        else if (!filler.b) filler.b = feederWinner;
      }
    }
    filler.winner = null;
    filler.loser = null;
    filler.status = filler.a && filler.b ? 'ready' : 'pending';
  }

  return out;
}

/**
 * Completes one festival match. Only M1 (round 0 index 0) feeds the bye row:
 * its winner fills the empty side of the last row so that row becomes ready.
 */
export function completeFestivalMatch(
  matches: BracketMatchSeed[],
  matchNo: number,
  winnerEntryId: string,
  scoreA?: number | null,
  scoreB?: number | null,
): BracketMatchSeed[] {
  const out = matches.map((match) => ({ ...match }));
  const match = out.find((item) => item.matchNo === matchNo);
  if (!match) throw new Error('Match tidak ditemukan.');
  const winner =
    match.a?.entryId === winnerEntryId
      ? match.a
      : match.b?.entryId === winnerEntryId
        ? match.b
        : null;
  if (!winner) throw new Error('Pemenang bukan peserta match ini.');
  const loser = match.a?.entryId === winnerEntryId ? match.b : match.a;
  match.winner = winner;
  match.loser = loser ?? null;
  match.scoreA = scoreA ?? null;
  match.scoreB = scoreB ?? null;
  match.status = 'completed';

  if (!match.isBronze && match.round === 0 && match.index === 0) {
    const filler = festivalFillerMatch(out);
    if (filler && filler.status !== 'live' && filler.status !== 'completed') {
      const onA = filler.a?.entryId === winnerEntryId;
      const onB = filler.b?.entryId === winnerEntryId;
      if (!onA && !onB) {
        if (!filler.a) filler.a = winner;
        else if (!filler.b) filler.b = winner;
      }
    }
  }

  return settleFestivalMatches(out);
}

/**
 * Resets one festival match. Resetting M1 also removes its winner from the bye
 * row and clears any result there (the row returns to waiting). Resetting the
 * bye row only clears its own result; resetting any other pair has no
 * downstream match.
 */
export function resetFestivalDownstream(seeds: BracketMatchSeed[], target: BracketMatchSeed): void {
  const oldWinner = target.winner;
  if (!target.isBronze && target.round === 0 && target.index === 0) {
    const filler = festivalFillerMatch(seeds);
    if (filler) {
      if (oldWinner) {
        if (filler.a?.entryId === oldWinner.entryId) filler.a = null;
        else if (filler.b?.entryId === oldWinner.entryId) filler.b = null;
      }
      filler.winner = null;
      filler.loser = null;
      filler.scoreA = null;
      filler.scoreB = null;
      filler.status = 'pending';
    }
  }
  target.winner = null;
  target.loser = null;
  target.scoreA = null;
  target.scoreB = null;
  target.status = target.a && target.b ? 'ready' : 'pending';
}

/**
 * Final festival medals: every athlete gets a medal once all matches are
 * completed. An athlete who won at least one match gets gold; an athlete who
 * lost their only match gets silver. Per-match notes (winner = gold, loser =
 * silver) are shown only in the app and never stored as final medals.
 */
export function festivalMedalistsFor(matches: BracketMatchSeed[]): Medalist[] {
  const main = matches.filter((match) => !match.isBronze);
  if (main.length === 0) return [];
  if (!main.every((match) => match.status === 'completed')) return [];

  const entries = new Map<string, AthleteRef>();
  const winners = new Set<string>();
  for (const match of main) {
    if (match.a) entries.set(match.a.entryId, match.a);
    if (match.b) entries.set(match.b.entryId, match.b);
    if (match.winner) winners.add(match.winner.entryId);
  }
  const sorted = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const gold: Medalist[] = [];
  const silver: Medalist[] = [];
  for (const entry of sorted) {
    if (winners.has(entry.entryId)) gold.push({ entry, rank: 1, medal: 'gold' });
    else silver.push({ entry, rank: 2, medal: 'silver' });
  }
  return [...gold, ...silver];
}
