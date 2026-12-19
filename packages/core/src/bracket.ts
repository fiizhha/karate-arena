import type {
  AthleteRef,
  BracketMatchSeed,
  DrawEntryInput,
  DrawResult,
  DrawSlot,
  MatchStatus,
  Medalist,
  ThirdPlaceMode,
} from './types';

export function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

export function nextPowerOfTwo(n: number, min = 2, max = 128): number {
  let size = Math.max(min, 2);
  while (size < n) size *= 2;
  if (size > max) throw new Error(`Ukuran bagan ${size} melebihi batas ${max}.`);
  return size;
}

/**
 * Standard seeded bracket order. Each index is a bracket position (0-based),
 * and the value is the seed number that belongs in that position.
 * 8 -> [1,8,4,5,2,7,3,6]
 */
export function seedOrder(size: number): number[] {
  if (!isPowerOfTwo(size)) throw new Error('Ukuran bagan harus pangkat dua.');
  let order = [1, 2];
  while (order.length < size) {
    const nextSize = order.length * 2;
    const next: number[] = [];
    for (const seed of order) {
      next.push(seed, nextSize + 1 - seed);
    }
    order = next;
  }
  return order.slice(0, size);
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface DrawOptions {
  size?: number;
  seededCount?: number;
  separateClubs?: boolean;
  random?: () => number;
}

function toRef(entry: DrawEntryInput): AthleteRef {
  return {
    entryId: entry.entryId,
    athleteId: entry.athleteId,
    name: entry.name,
    contingent: entry.contingent,
    contingentId: entry.contingentId ?? null,
    seed: entry.seed ?? null,
  };
}

/**
 * Draws entries into a single-elimination bracket.
 *
 * Byes are given to the highest seed numbers, meaning the top seeds always
 * receive them. Seeded entries keep their seed position when possible. Unseeded
 * entries are shuffled among the remaining seed numbers. If `separateClubs` is
 * enabled we try to avoid first-round meetings between athletes from the same
 * contingent.
 */
export function drawSlots(entries: DrawEntryInput[], options: DrawOptions = {}): DrawResult {
  if (entries.length === 0) throw new Error('Tidak ada peserta untuk diundi.');
  const size = options.size ?? nextPowerOfTwo(entries.length);
  if (!isPowerOfTwo(size)) throw new Error('Ukuran bagan harus pangkat dua.');
  if (size < entries.length) throw new Error('Jumlah slot lebih kecil dari jumlah peserta.');
  const rounds = Math.log2(size);
  const order = seedOrder(size);
  const warnings: string[] = [];
  const random = options.random ?? Math.random;

  const positionBySeed = new Map<number, number>();
  order.forEach((seed, position) => positionBySeed.set(seed, position));

  const seedToEntry = new Map<number, DrawEntryInput>();
  const usedSeeds = new Set<number>();
  const explicitSeeds = entries
    .filter((e) => typeof e.seed === 'number' && Number.isFinite(e.seed) && (e.seed as number) >= 1)
    .sort((a, b) => (a.seed as number) - (b.seed as number));

  const maxProtected = options.seededCount ?? explicitSeeds.length;
  const protectedEntries = explicitSeeds.slice(0, Math.max(0, Math.min(maxProtected, explicitSeeds.length)));
  const protectedIds = new Set(protectedEntries.map((e) => e.entryId));

  for (const entry of protectedEntries) {
    const desired = Math.max(1, Math.min(entries.length, Math.floor(entry.seed as number)));
    let target = desired;
    while (target <= entries.length && usedSeeds.has(target)) target += 1;
    if (target > entries.length) {
      target = 1;
      while (target <= entries.length && usedSeeds.has(target)) target += 1;
    }
    if (target <= entries.length) {
      usedSeeds.add(target);
      seedToEntry.set(target, entry);
    }
  }

  const remaining = shuffle(
    entries.filter((e) => !protectedIds.has(e.entryId)),
    random,
  );
  let cursor = 0;
  for (let seed = 1; seed <= entries.length; seed += 1) {
    if (usedSeeds.has(seed)) continue;
    const entry = remaining[cursor];
    cursor += 1;
    if (entry) {
      seedToEntry.set(seed, entry);
      usedSeeds.add(seed);
    }
  }

  const slots: DrawSlot[] = order.map((seed, position) => ({
    position,
    entry: seedToEntry.has(seed) ? toRef(seedToEntry.get(seed) as DrawEntryInput) : null,
  }));

  if (size - entries.length > 0) {
    warnings.push(
      explicitSeeds.length > 0
        ? `${size - entries.length} bye diberikan kepada unggulan teratas.`
        : `${size - entries.length} bye diberikan ke posisi teratas undian (belum ada unggulan).`,
    );
  }

  if (options.separateClubs !== false) {
    const protectedRefIds = new Set(protectedEntries.map((e) => e.entryId));
    const isProtected = (slot: DrawSlot) => Boolean(slot.entry && protectedRefIds.has(slot.entry.entryId));

    for (let pass = 0; pass < 4; pass += 1) {
      let changed = false;
      for (let pair = 0; pair < size / 2; pair += 1) {
        const left = slots[pair * 2];
        const right = slots[pair * 2 + 1];
        if (!left?.entry || !right?.entry) continue;
        if (left.entry.contingent !== right.entry.contingent) continue;
        if (isProtected(left) || isProtected(right)) continue;

        let fixed = false;
        for (let otherPair = 0; otherPair < size / 2 && !fixed; otherPair += 1) {
          if (otherPair === pair) continue;
          for (const side of [0, 1]) {
            const candidateIndex = otherPair * 2 + side;
            const candidate = slots[candidateIndex];
            if (!candidate?.entry || isProtected(candidate)) continue;
            const otherIndex = otherPair * 2 + (side === 0 ? 1 : 0);
            const other = slots[otherIndex];
            const swapIndex = side === 0 ? pair * 2 : pair * 2 + 1;
            const stayingIndex = side === 0 ? pair * 2 + 1 : pair * 2;
            const moving = slots[swapIndex];
            const staying = slots[stayingIndex];
            if (!moving?.entry || !staying?.entry) continue;
            if (other?.entry && other.entry.contingent === moving.entry.contingent) {
              // Moving this athlete would create a new clash in the other pair.
              continue;
            }
            if (staying.entry.contingent === candidate.entry.contingent) {
              // The candidate would clash with the athlete that stays.
              continue;
            }
            // Swap the clashing athlete with the candidate.
            const candidateEntry = candidate.entry;
            slots[candidateIndex].entry = moving.entry;
            slots[swapIndex].entry = candidateEntry;
            fixed = true;
            changed = true;
            break;
          }
        }
      }
      if (!changed) break;
    }

    const clashes: string[] = [];
    for (let pair = 0; pair < size / 2; pair += 1) {
      const left = slots[pair * 2]?.entry;
      const right = slots[pair * 2 + 1]?.entry;
      if (left && right && left.contingent === right.contingent) {
        clashes.push(left.contingent);
      }
    }
    if (clashes.length > 0) {
      warnings.push(`Kontingen yang masih bertemu di babak pertama: ${[...new Set(clashes)].join(', ')}.`);
    }
  }

  // Byes sit at the bottom of each first-round pair: the match with real
  // athletes stays above, the bye/empty box sits below it. The top of round 1
  // is therefore never empty, and a bye winner naturally comes from the bottom
  // feeder into the blue (B) side of the next round. Swapping the two matches
  // of one pair never changes who meets in later rounds, only which side they
  // enter.
  if (size >= 4) {
    const entryCount = (start: number) =>
      (slots[start]?.entry ? 1 : 0) + (slots[start + 1]?.entry ? 1 : 0);
    for (let pair = 0; pair < size / 4; pair += 1) {
      const top = pair * 4;
      const bottom = top + 2;
      if (entryCount(top) >= entryCount(bottom)) continue;
      for (let offset = 0; offset < 2; offset += 1) {
        const swap = slots[top + offset].entry;
        slots[top + offset].entry = slots[bottom + offset].entry;
        slots[bottom + offset].entry = swap;
      }
    }
  }

  return {
    bracketSize: size,
    rounds,
    slots,
    warnings,
    byes: size - entries.length,
  };
}

export interface BuildMatchesOptions {
  bronzeMatch?: boolean;
}

export function buildMatches(slots: DrawSlot[], options: BuildMatchesOptions = {}): BracketMatchSeed[] {
  const size = slots.length;
  if (!isPowerOfTwo(size)) throw new Error('Ukuran bagan harus pangkat dua.');
  const rounds = Math.log2(size);
  const matches: BracketMatchSeed[] = [];
  let matchNo = 1;

  for (let round = 0; round < rounds; round += 1) {
    const count = size / 2 ** (round + 1);
    for (let index = 0; index < count; index += 1) {
      const a = round === 0 ? slots[index * 2]?.entry ?? null : null;
      const b = round === 0 ? slots[index * 2 + 1]?.entry ?? null : null;
      matches.push({
        round,
        index,
        matchNo: matchNo++,
        a,
        b,
        winner: null,
        loser: null,
        status: 'pending',
      });
    }
  }

  if (options.bronzeMatch) {
    matches.push({
      round: rounds,
      index: 0,
      matchNo: matchNo++,
      isBronze: true,
      a: null,
      b: null,
      winner: null,
      loser: null,
      status: 'pending',
    });
  }

  return matches;
}

export function isTerminalStatus(status: MatchStatus): boolean {
  return status === 'completed' || status === 'walkover' || status === 'empty';
}

export interface DisplayMatchNumberInput {
  matchNo: number;
  round: number;
  index: number;
  isBronze?: boolean | null;
  status: MatchStatus | string;
}

/**
 * Number matches for display so byes and empty slots are not counted as
 * matches. Real matches are numbered in bracket order (round, then index),
 * with the bronze match always last. The returned map is keyed by the stored
 * match number, which is never modified in the database.
 */
export function displayMatchNumberMap(matches: DisplayMatchNumberInput[]): Map<number, number> {
  const main = matches
    .filter((match) => !match.isBronze)
    .sort((a, b) => a.round - b.round || a.index - b.index);
  const bronze = matches
    .filter((match) => match.isBronze)
    .sort((a, b) => a.round - b.round || a.index - b.index);
  const numbers = new Map<number, number>();
  let next = 1;
  for (const match of [...main, ...bronze]) {
    if (match.status === 'walkover' || match.status === 'empty') continue;
    numbers.set(match.matchNo, next);
    next += 1;
  }
  return numbers;
}

export function displayMatchNo(
  matches: DisplayMatchNumberInput[],
  storedMatchNo: number,
): number {
  return displayMatchNumberMap(matches).get(storedMatchNo) ?? storedMatchNo;
}

export function withDisplayMatchNumbers<T extends DisplayMatchNumberInput>(matches: T[]): T[] {
  const numbers = displayMatchNumberMap(matches);
  return matches.map((match) => ({
    ...match,
    matchNo: numbers.get(match.matchNo) ?? match.matchNo,
  }));
}

function nextMatchOf(match: BracketMatchSeed): { round: number; index: number; side: 'a' | 'b' } {
  return {
    round: match.round + 1,
    index: Math.floor(match.index / 2),
    side: match.index % 2 === 0 ? 'a' : 'b',
  };
}

function isByeAdvance(match: BracketMatchSeed | undefined): boolean {
  return Boolean(match && match.status === 'walkover' && match.winner);
}

function propagationSide(matches: BracketMatchSeed[], match: BracketMatchSeed): 'a' | 'b' {
  // Athletes who advance through a bye always take the blue side (AO / B)
  // in their next match; the opponent coming from a real match takes red.
  if (isByeAdvance(match)) return 'b';
  const siblingIndex = match.index % 2 === 0 ? match.index + 1 : match.index - 1;
  const sibling = matches.find(
    (m) => !m.isBronze && m.round === match.round && m.index === siblingIndex,
  );
  if (isByeAdvance(sibling)) return 'a';
  return match.index % 2 === 0 ? 'a' : 'b';
}

function propagate(matches: BracketMatchSeed[], match: BracketMatchSeed): void {
  if (match.isBronze) return;
  const next = nextMatchOf(match);
  const target = matches.find(
    (m) => !m.isBronze && m.round === next.round && m.index === next.index,
  );
  if (!target) return;
  if (target.status === 'completed' || target.status === 'live') return;
  const winner = match.winner ?? null;
  if (!winner) return;
  let side = propagationSide(matches, match);
  const opposite = (value: 'a' | 'b'): 'a' | 'b' => (value === 'a' ? 'b' : 'a');
  const occupied = target[side];
  if (occupied && occupied.entryId !== winner.entryId) {
    const other = opposite(side);
    if (!target[other] || target[other]?.entryId === winner.entryId) side = other;
  }
  // Legacy draws may already hold the same athlete on the other side; never
  // leave the same athlete on both sides of one match.
  const previousSide = opposite(side);
  if (target[previousSide]?.entryId === winner.entryId) target[previousSide] = null;
  target[side] = winner;
}

/**
 * Fills round 0 byes and advances walkovers. Ready matches (two athletes) are
 * left for the operator. Completed matches keep their winner.
 */
export function settleMatches(matches: BracketMatchSeed[]): BracketMatchSeed[] {
  const out = matches.map((m) => ({ ...m }));
  const mainRounds = Math.max(...out.filter((m) => !m.isBronze).map((m) => m.round)) + 1;

  for (let round = 0; round < mainRounds; round += 1) {
    const inRound = out
      .filter((m) => !m.isBronze && m.round === round)
      .sort((a, b) => a.index - b.index);

    for (const match of inRound) {
      if (match.status === 'live') continue;

      if (match.status === 'completed') {
        propagate(out, match);
        continue;
      }

      if (round === 0) {
        if (match.a && match.b) {
          match.status = 'ready';
        } else if (match.a || match.b) {
          match.winner = match.a ?? match.b;
          match.loser = null;
          match.status = 'walkover';
        } else {
          match.winner = null;
          match.loser = null;
          match.status = 'empty';
        }
      } else {
        const feederA = out.find(
          (m) => !m.isBronze && m.round === round - 1 && m.index === match.index * 2,
        );
        const feederB = out.find(
          (m) => !m.isBronze && m.round === round - 1 && m.index === match.index * 2 + 1,
        );
        const aResolved = feederA ? isTerminalStatus(feederA.status) : false;
        const bResolved = feederB ? isTerminalStatus(feederB.status) : false;

        if (match.a && match.b) {
          match.status = 'ready';
        } else if (aResolved && bResolved) {
          if (match.a || match.b) {
            // A walkover/bye athlete always sits on the blue side (AO / B)
            // once they are past the first round.
            match.winner = match.a ?? match.b;
            if (match.a && !match.b) {
              match.b = match.a;
              match.a = null;
            }
            match.loser = null;
            match.status = 'walkover';
          } else {
            match.winner = null;
            match.loser = null;
            match.status = 'empty';
          }
        } else {
          match.status = 'pending';
        }
      }

      if (match.winner) propagate(out, match);
    }
  }

  return out;
}

export function completeMatch(
  matches: BracketMatchSeed[],
  matchNo: number,
  winnerEntryId: string,
  scoreA?: number | null,
  scoreB?: number | null,
): BracketMatchSeed[] {
  const out = matches.map((m) => ({ ...m }));
  const match = out.find((m) => m.matchNo === matchNo);
  if (!match) throw new Error('Match tidak ditemukan.');
  const winner = match.a?.entryId === winnerEntryId ? match.a : match.b?.entryId === winnerEntryId ? match.b : null;
  if (!winner) throw new Error('Pemenang bukan peserta match ini.');
  const loser = match.a?.entryId === winnerEntryId ? match.b : match.a;
  match.winner = winner;
  match.loser = loser ?? null;
  match.scoreA = scoreA ?? null;
  match.scoreB = scoreB ?? null;
  match.status = 'completed';
  propagate(out, match);
  return settleMatches(out);
}

export function medalistsFor(
  matches: BracketMatchSeed[],
  mode: ThirdPlaceMode = 'two_bronze',
): Medalist[] {
  const main = matches.filter((m) => !m.isBronze);
  if (main.length === 0) return [];
  const finalRound = Math.max(...main.map((m) => m.round));
  const final = main.find((m) => m.round === finalRound && m.index === 0);
  if (!final || !final.winner || !isTerminalStatus(final.status)) return [];

  const medals: Medalist[] = [
    { entry: final.winner, rank: 1, medal: 'gold' },
  ];
  if (final.loser) medals.push({ entry: final.loser, rank: 2, medal: 'silver' });

  if (mode === 'bronze_match') {
    const bronze = matches.find((m) => m.isBronze);
    if (bronze?.winner) {
      medals.push({ entry: bronze.winner, rank: 3, medal: 'bronze' });
      if (bronze.loser) medals.push({ entry: bronze.loser, rank: 4, medal: null });
    }
  } else if (finalRound >= 1) {
    const semis = main.filter((m) => m.round === finalRound - 1);
    for (const semi of semis) {
      if (semi.loser) medals.push({ entry: semi.loser, rank: 3, medal: 'bronze' });
    }
  }

  return medals;
}

export function roundLabel(round: number, totalRounds: number): string {
  const remaining = totalRounds - round;
  if (remaining === 1) return 'Final';
  if (remaining === 2) return 'Semifinal';
  if (remaining === 3) return 'Perempat Final';
  return `Babak ${round + 1}`;
}

export function bracketPositionsForRounds(size: number): number[][] {
  const rounds = Math.log2(size);
  const positions: number[][] = [];
  for (let round = 0; round < rounds; round += 1) {
    const count = size / 2 ** (round + 1);
    positions.push(Array.from({ length: count }, (_, i) => i));
  }
  return positions;
}
