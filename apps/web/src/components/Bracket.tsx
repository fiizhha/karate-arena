import clsx from 'clsx';
import { MoveHorizontal, Trophy } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { roundLabel } from '@karate/core';
import type { MatchRow } from '../lib/types';
import { MatchStatusBadge } from './StatusBadge';

const CARD_W = 224;
const CARD_H = 112;
const GAP_X = 58;
const GAP_Y = 18;
const HEADER_H = 34;
const CHAMPION_ID = '__champion__';

type HeightReporter = (id: string, height: number) => void;

/** Reports a card's layout height so the bracket can stack cards that wrap. */
function useHeightReporter<T extends HTMLElement>(onHeight?: (height: number) => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !onHeight) return;
    const report = (height: number) => {
      if (height > 0) onHeight(Math.ceil(height));
    };
    if (typeof ResizeObserver === 'undefined') {
      report(element.offsetHeight);
      return;
    }
    // ResizeObserver reports layout pixels even inside the zoomed canvas.
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      report(
        entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height,
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [onHeight]);
  return ref;
}

function isByeMatch(match: MatchRow): boolean {
  return match.status === 'walkover' || match.status === 'empty';
}

function participantCount(matches: MatchRow[]): number {
  const ids = new Set<string>();
  for (const match of matches) {
    if (match.round !== 0) continue;
    if (match.a) ids.add(match.a.entryId);
    if (match.b) ids.add(match.b.entryId);
  }
  return ids.size;
}

function isWaitingMatch(match: MatchRow): boolean {
  return !match.isBronze && !isByeMatch(match) && !(match.a && match.b);
}

function isByeAdvance(match: MatchRow): boolean {
  return isByeMatch(match) && !(match.a && match.b);
}

/**
 * True for a card after round 1 whose lone athlete advanced through a bye,
 * so it can be labelled "Bye". A real-match winner waiting for the other
 * branch keeps the "Menunggu" label.
 */
function isWaitingBye(match: MatchRow, matches: MatchRow[]): boolean {
  if (match.round === 0) return false;
  const athlete = match.winner ?? match.a ?? match.b;
  if (!athlete) return false;
  if (isByeMatch(match)) return true;
  const feederIndexes = [match.index * 2, match.index * 2 + 1];
  return matches.some(
    (feeder) =>
      !feeder.isBronze &&
      feeder.round === match.round - 1 &&
      feederIndexes.includes(feeder.index) &&
      isByeAdvance(feeder) &&
      [feeder.winner, feeder.a, feeder.b].some((entry) => entry?.entryId === athlete.entryId),
  );
}

function WaitingCard({
  match,
  bye = false,
  style,
  onHeight,
}: {
  match: MatchRow;
  bye?: boolean;
  style?: React.CSSProperties;
  onHeight?: HeightReporter;
}) {
  const report = useCallback(
    (height: number) => onHeight?.(match.id, height),
    [onHeight, match.id],
  );
  const ref = useHeightReporter<HTMLDivElement>(onHeight ? report : undefined);
  // A first-round bye is an empty box labelled "Bye": the athlete who advances
  // without playing is listed directly in the next round instead. Bye cards in
  // later rounds are labelled "Bye"; other unready slots read "Menunggu".
  const firstRoundBye = match.round === 0 && isByeMatch(match);
  const athlete = firstRoundBye ? null : match.winner ?? match.a ?? match.b;
  const headerLabel = firstRoundBye ? null : bye ? 'Bye' : 'Menunggu';
  return (
    <div
      ref={ref}
      style={{ minHeight: CARD_H, ...style }}
      className="flex w-full flex-col overflow-hidden rounded-[7px] border border-dashed border-bracket-dash bg-bracket-wait text-left"
    >
      {headerLabel ? (
        <div className="flex h-7 shrink-0 items-center justify-between border-b border-dashed border-bracket-dash px-2.5">
          <span className="text-[11px] font-semibold uppercase leading-none tracking-[0.08em] text-muted">
            {headerLabel}
          </span>
        </div>
      ) : null}
      {athlete ? (
        <div
          className={clsx(
            'flex flex-1 items-center gap-2 border-l-[3px] px-2 py-1.5',
            match.a ? 'border-aka/40' : 'border-ao/40',
          )}
        >
          <div className="min-w-0 flex-1 leading-tight">
            <p
              className="break-words text-[12px] font-semibold text-fg"
              title={`${athlete.name} — ${athlete.contingent}`}
            >
              {athlete.name}
            </p>
            <p className="mt-0.5 break-words text-[11px] uppercase leading-tight tracking-[0.04em] text-muted">
              {athlete.contingent}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center px-3 py-2 text-center">
          <p className="text-[11px] font-semibold text-muted">
            {firstRoundBye ? 'Bye' : 'Belum ada peserta'}
          </p>
        </div>
      )}
    </div>
  );
}

function SideRow({
  side,
  entry,
  score,
  winner,
  live,
}: {
  side: 'aka' | 'ao';
  entry: MatchRow['a'];
  score: number | null;
  winner: boolean;
  live: boolean;
}) {
  const isAka = side === 'aka';
  return (
    <div
      className={clsx(
        'flex flex-1 items-center gap-1.5 border-l-[3px] px-2 py-1.5',
        isAka ? 'border-aka/60' : 'border-ao/60',
        !entry && 'opacity-60',
        winner
          ? isAka
            ? 'bracket-row-aka-win'
            : 'bracket-row-ao-win'
          : isAka
            ? 'bracket-row-aka'
            : 'bracket-row-ao',
      )}
    >
      <div className="min-w-0 flex-1 leading-tight">
        {entry ? (
          <>
            <p
              className={clsx(
                'break-words text-[12px] text-fg',
                winner ? 'font-bold' : 'font-medium',
              )}
              title={`${entry.name} — ${entry.contingent}`}
            >
              {entry.name}
            </p>
            <p className="mt-0.5 break-words text-[11px] uppercase leading-tight tracking-[0.04em] text-muted">
              {entry.contingent}
            </p>
          </>
        ) : (
          <>
            <p className="text-[12px] font-normal italic text-muted">Menunggu</p>
            <p className="mt-0.5 text-[11px] uppercase leading-tight tracking-[0.04em] text-muted">
              belum ditentukan
            </p>
          </>
        )}
      </div>
      <span
        className={clsx(
          'grid h-5 min-w-5 shrink-0 place-items-center rounded-[2px] border px-1 text-[11px] font-bold tnum',
          live && 'border-aka bg-aka text-white',
          !live && winner && 'border-jade bg-jade text-white',
          !live && !winner && 'border-bracket-line bg-bracket-label text-muted-strong',
        )}
      >
        {score ?? '–'}
      </span>
    </div>
  );
}

function ActiveMatchCard({
  match,
  onClick,
  className,
  style,
  onHeight,
}: {
  match: MatchRow;
  onClick?: (match: MatchRow) => void;
  className?: string;
  style?: React.CSSProperties;
  onHeight?: HeightReporter;
}) {
  const report = useCallback(
    (height: number) => onHeight?.(match.id, height),
    [onHeight, match.id],
  );
  const contentRef = useHeightReporter<HTMLDivElement>(onHeight ? report : undefined);
  const live = match.status === 'live';
  const done = match.status === 'completed';
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  const akaLabel = match.a?.name ?? 'Menunggu';
  const aoLabel = match.b?.name ?? 'Menunggu';
  const content = (
    <div
      ref={contentRef}
      style={{ minHeight: CARD_H }}
      className={clsx(
        'flex w-full flex-col overflow-hidden rounded-[7px] border bg-bracket-card text-left transition-colors duration-150',
        live
          ? 'border-aka ring-2 ring-aka/25'
          : done
            ? 'border-bracket-line-strong'
            : 'border-bracket-line',
        onClick && 'cursor-pointer hover:border-bracket-line-strong',
      )}
    >
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-bracket-line bg-bracket-header px-2.5">
        <span className="text-[11px] font-semibold uppercase leading-none tracking-[0.08em] text-muted tnum">
          M{match.matchNo}
        </span>
        <span
          className={clsx(
            'text-[11px] font-semibold uppercase leading-none tracking-[0.08em]',
            live ? 'text-aka-ink' : 'text-muted',
          )}
        >
          {live ? '● LIVE' : match.isBronze ? 'JUARA 3' : ''}
        </span>
      </div>
      <SideRow side="aka" entry={match.a} score={match.scoreA} winner={akaWins} live={live} />
      <div className="h-px shrink-0 bg-bracket-line" />
      <SideRow side="ao" entry={match.b} score={match.scoreB} winner={aoWins} live={live} />
    </div>
  );

  if (!onClick) {
    return (
      <div style={style} className={className}>
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onClick(match)}
      style={style}
      className={clsx('group block text-left', className)}
      aria-label={`Pertandingan ${match.matchNo}: ${akaLabel} melawan ${aoLabel}`}
    >
      {content}
    </button>
  );
}

export function BracketMatchCard({
  match,
  onClick,
  className,
  style,
  bye = false,
  onHeight,
}: {
  match: MatchRow;
  onClick?: (match: MatchRow) => void;
  className?: string;
  style?: React.CSSProperties;
  bye?: boolean;
  onHeight?: HeightReporter;
}) {
  if (isByeMatch(match) || isWaitingMatch(match)) {
    return <WaitingCard match={match} bye={bye} style={style} onHeight={onHeight} />;
  }
  return (
    <ActiveMatchCard
      match={match}
      onClick={onClick}
      className={className}
      style={style}
      onHeight={onHeight}
    />
  );
}

function ChampionCard({
  champion,
  style,
  onHeight,
}: {
  champion: MatchRow['winner'];
  style?: React.CSSProperties;
  onHeight?: (height: number) => void;
}) {
  const ref = useHeightReporter<HTMLDivElement>(onHeight);
  return (
    <div
      ref={ref}
      style={{ minHeight: CARD_H, ...style }}
      className="flex flex-col justify-center rounded-[5px] border border-gold-line bg-gold-soft px-2 py-2 text-center text-gold-ink"
    >
      <Trophy className="mx-auto size-4 shrink-0" aria-hidden="true" />
      <p className="mt-1 break-words text-[12.5px] font-bold leading-tight">
        {champion?.name ?? 'Menunggu juara'}
      </p>
      <p className="break-words text-[11px] uppercase leading-tight tracking-[0.04em] opacity-85">
        {champion?.contingent ?? 'Final belum selesai'}
      </p>
    </div>
  );
}

export function BracketView({
  matches,
  onMatchClick,
  className,
  dense = false,
  championLabel = 'Juara',
}: {
  matches: MatchRow[];
  onMatchClick?: (match: MatchRow) => void;
  className?: string;
  dense?: boolean;
  championLabel?: string;
}) {
  const cardW = dense ? 200 : CARD_W;
  const gapX = dense ? 48 : GAP_X;
  const gapY = dense ? 14 : GAP_Y;
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const reportHeight = useCallback((id: string, height: number) => {
    setHeights((current) => (current[id] === height ? current : { ...current, [id]: height }));
  }, []);
  const reportChampionHeight = useCallback(
    (height: number) => reportHeight(CHAMPION_ID, height),
    [reportHeight],
  );

  const main = matches.filter((match) => !match.isBronze);
  const rounds = main.length > 0 ? Math.max(...main.map((match) => match.round)) + 1 : 0;
  const firstRound = main.filter((match) => match.round === 0).sort((a, b) => a.index - b.index);
  const matchCount = (round: number) =>
    main.filter((match) => match.round === round && !isByeMatch(match)).length;

  const cardBySlot = new Map<string, MatchRow>();
  for (const match of main) cardBySlot.set(`${match.round}:${match.index}`, match);

  // Cards keep their natural height once a long name wraps, so heights are
  // measured and the grid is rebuilt: round 0 stacks from the top, and every
  // later card centres between its two feeders without touching the card above.
  const heightAt = (round: number, index: number) => {
    const match = cardBySlot.get(`${round}:${index}`);
    return Math.max(CARD_H, match ? (heights[match.id] ?? CARD_H) : CARD_H);
  };
  const roundSizes: number[] = [];
  if (rounds > 0) {
    roundSizes[0] = firstRound.length;
    for (let round = 1; round < rounds; round += 1) {
      roundSizes[round] = Math.ceil(roundSizes[round - 1] / 2);
    }
  }
  const positions: number[][] = [];
  for (let round = 0; round < rounds; round += 1) {
    const tops: number[] = [];
    for (let index = 0; index < roundSizes[round]; index += 1) {
      if (round === 0) {
        tops[index] =
          index === 0 ? HEADER_H : tops[index - 1] + heightAt(0, index - 1) + gapY;
        continue;
      }
      const firstTop = positions[round - 1]?.[index * 2];
      const secondTop = positions[round - 1]?.[index * 2 + 1];
      const firstCenter = firstTop == null ? null : firstTop + heightAt(round - 1, index * 2) / 2;
      const secondCenter =
        secondTop == null ? null : secondTop + heightAt(round - 1, index * 2 + 1) / 2;
      const center =
        firstCenter != null && secondCenter != null
          ? (firstCenter + secondCenter) / 2
          : (firstCenter ?? secondCenter ?? HEADER_H);
      const afterPrevious =
        index > 0 ? tops[index - 1] + heightAt(round, index - 1) + gapY : HEADER_H;
      tops[index] = Math.max(HEADER_H, center - heightAt(round, index) / 2, afterPrevious);
    }
    positions[round] = tops;
  }

  const championId = CHAMPION_ID;
  const championHeight = Math.max(CARD_H, heights[championId] ?? CARD_H);
  const lastRound = rounds - 1;
  const finalMatch = main.find((match) => match.round === lastRound && match.index === 0);
  const champion = finalMatch?.winner ?? null;
  const finalTop = rounds > 0 ? (positions[lastRound]?.[0] ?? HEADER_H) : HEADER_H;
  const finalHeight = rounds > 0 ? heightAt(lastRound, 0) : CARD_H;
  const finalCenter = finalTop + finalHeight / 2;
  const championTop = rounds > 0 ? Math.max(HEADER_H, finalCenter - championHeight / 2) : HEADER_H;
  const championCenter = championTop + championHeight / 2;

  let bracketHeight = HEADER_H + CARD_H;
  for (let round = 0; round < rounds; round += 1) {
    for (let index = 0; index < roundSizes[round]; index += 1) {
      bracketHeight = Math.max(
        bracketHeight,
        (positions[round]?.[index] ?? HEADER_H) + heightAt(round, index),
      );
    }
  }
  if (rounds > 0) bracketHeight = Math.max(bracketHeight, championTop + championHeight);
  const championX = rounds * (cardW + gapX);
  const totalWidth = championX + cardW + 12;
  const totalHeight = bracketHeight + 12;

  const connectors: Array<{ key: string; d: string }> = [];
  for (let round = 1; round < rounds; round += 1) {
    const targetX = round * (cardW + gapX);
    const midX = targetX - gapX / 2;
    for (let index = 0; index < roundSizes[round]; index += 1) {
      const targetY = (positions[round]?.[index] ?? HEADER_H) + heightAt(round, index) / 2;
      for (const feederIndex of [index * 2, index * 2 + 1]) {
        if (feederIndex >= roundSizes[round - 1]) continue;
        const feederY =
          (positions[round - 1]?.[feederIndex] ?? HEADER_H) +
          heightAt(round - 1, feederIndex) / 2;
        const sourceX = (round - 1) * (cardW + gapX) + cardW;
        connectors.push({
          key: `${round}-${index}-${feederIndex}`,
          d: `M ${sourceX} ${feederY} H ${midX} V ${targetY} H ${targetX}`,
        });
      }
    }
  }
  if (rounds > 0) {
    const sourceX = lastRound * (cardW + gapX) + cardW;
    const midX = championX - gapX / 2;
    connectors.push({
      key: 'champion',
      d: `M ${sourceX} ${finalCenter} H ${midX} V ${championCenter} H ${championX}`,
    });
  }

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const available = element.clientWidth;
      if (!available) return;
      // Scale the canvas down so a full 16-slot bracket fits the panel, but
      // never below 55% on desktop — larger brackets stay readable and scroll
      // instead. On phones the floor is higher: a 55% canvas is unreadable, so
      // the bracket scrolls sideways at a size the audience can actually read.
      const floor = available < 520 ? 0.85 : 0.55;
      setFitScale(Math.min(1, Math.max(floor, available / totalWidth)));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [totalWidth]);

  if (main.length === 0) {
    return (
      <div className="rounded-[7px] border border-dashed border-bracket-dash bg-bracket-panel px-6 py-12 text-center text-[13px] text-muted">
        Bagan belum dibuat.
      </div>
    );
  }

  const bronzeMatch = matches.find((match) => match.isBronze);

  return (
    <div className={clsx('w-full', className)}>
      <div
        ref={containerRef}
        className="relative overflow-x-auto overflow-y-hidden px-2 pb-4 scrollbar-thin"
      >
        <div
          className="relative"
          style={{ width: totalWidth, height: totalHeight, zoom: fitScale }}
        >
          <svg
            width={totalWidth}
            height={totalHeight}
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
          >
            {connectors.map((connector) => (
              <path
                key={connector.key}
                d={connector.d}
                className="bracket-connector"
                fill="none"
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </svg>

          {Array.from({ length: rounds }, (_, round) => (
            <div
              key={round}
              className="absolute top-0 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted"
              style={{ left: round * (cardW + gapX), width: cardW }}
            >
              <span className="inline-flex items-center gap-2 rounded-[2px] border border-bracket-line bg-bracket-label px-2 py-1">
                {roundLabel(round, rounds)}
                <span className="text-[11px] font-semibold text-muted tnum">{matchCount(round)}</span>
              </span>
            </div>
          ))}
          <div
            className="absolute top-0 text-[11px] font-semibold uppercase tracking-[0.1em] text-gold-ink"
            style={{ left: championX, width: cardW }}
          >
            <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-gold-line bg-gold-soft px-2 py-1">
              <Trophy className="size-3" aria-hidden="true" /> {championLabel}
            </span>
          </div>

          {main.map((match) => {
            const top = positions[match.round]?.[match.index];
            if (top == null) return null;
            return (
              <BracketMatchCard
                key={match.id}
                match={match}
                bye={isWaitingBye(match, main)}
                onClick={onMatchClick}
                onHeight={reportHeight}
                style={{
                  position: 'absolute',
                  left: match.round * (cardW + gapX),
                  top,
                  width: cardW,
                }}
              />
            );
          })}

          <ChampionCard
            champion={champion}
            onHeight={reportChampionHeight}
            style={{
              position: 'absolute',
              left: championX,
              top: championTop,
              width: cardW,
            }}
          />
        </div>
      </div>

      {bronzeMatch ? (
        <div className="mt-4 flex flex-wrap items-center gap-4 border-y border-bracket-line bg-bracket-card px-4 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Perebutan Juara 3
            </p>
            <p className="mt-1 break-words text-[12.5px] text-fg">
              {bronzeMatch.a?.name ?? 'Menunggu'} vs {bronzeMatch.b?.name ?? 'Menunggu'}
            </p>
          </div>
          <div style={{ minHeight: CARD_H, width: CARD_W }} className="shrink-0">
            <BracketMatchCard
              match={bronzeMatch}
              onClick={onMatchClick}
              onHeight={reportHeight}
              style={{ width: '100%', minHeight: CARD_H }}
            />
          </div>
          <MatchStatusBadge status={bronzeMatch.status} />
        </div>
      ) : null}
    </div>
  );
}

const POOL_THRESHOLD = 32;
type PoolTab = 'a' | 'b' | 'final';

/**
 * Splits a bracket with more than 32 participants into two pools that meet in
 * the overall final. The draw itself stays a normal single-elimination bracket;
 * this only splits the drawing at the halfway point of every round so each pool
 * fits on screen. The pool finals feed the same final and medals.
 */
export function BracketBoard({
  matches,
  onMatchClick,
  className,
  dense = false,
}: {
  matches: MatchRow[];
  onMatchClick?: (match: MatchRow) => void;
  className?: string;
  dense?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<PoolTab>('a');
  const main = matches
    .filter((match) => !match.isBronze)
    .sort((a, b) => a.round - b.round || a.index - b.index);
  const total = participantCount(matches);
  const rounds = main.length > 0 ? Math.max(...main.map((match) => match.round)) + 1 : 0;
  const usePools = total > POOL_THRESHOLD && rounds >= 2;

  if (!usePools) {
    return (
      <BracketView matches={matches} onMatchClick={onMatchClick} className={className} dense={dense} />
    );
  }

  const cardW = dense ? 200 : CARD_W;
  const cardH = CARD_H;
  const poolRounds = rounds - 1;
  const poolSlotCount = 2 ** poolRounds;
  const finalMatch =
    main.find((match) => match.round === rounds - 1 && match.index === 0) ?? null;
  const bronzeMatch = matches.find((match) => match.isBronze) ?? null;

  const pools: MatchRow[][] = [[], []];
  for (const match of main) {
    if (match.round >= poolRounds) continue;
    const half = 2 ** (rounds - 2 - match.round);
    if (match.index < half) {
      pools[0].push(match);
    } else {
      // BracketView lays cards out by round-local index. Pool B carries the
      // global index (e.g. 16..31), so shift it back to 0..15 or its cards
      // would fall outside the positions grid.
      pools[1].push({ ...match, index: match.index - half });
    }
  }

  const tabs: Array<{ value: PoolTab; label: string; count: number | null }> = [
    { value: 'a', label: 'Pool A', count: participantCount(pools[0]) },
    { value: 'b', label: 'Pool B', count: participantCount(pools[1]) },
    { value: 'final', label: 'Final', count: null },
  ];
  const tabPanelClass = (value: PoolTab) => clsx(activeTab !== value && 'hidden');

  return (
    <div className={clsx('space-y-5', className)}>
      <div>
        <div
          role="tablist"
          aria-label="Pilih bagian bagan"
          className="grid grid-cols-3 gap-1 rounded-[5px] border border-bracket-line bg-bracket-panel p-1 sm:max-w-md"
        >
          {tabs.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              id={`bracket-tab-${item.value}`}
              aria-selected={activeTab === item.value}
              aria-controls={`bracket-${item.value}`}
              onClick={() => setActiveTab(item.value)}
              className={clsx(
                'flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-[4px] border px-1.5 py-2 text-[11px] font-semibold transition-colors duration-150 sm:text-[12px] lg:text-[12.5px]',
                activeTab === item.value
                  ? 'border-bracket-line-strong bg-bracket-card text-fg'
                  : 'border-transparent text-muted hover:bg-bracket-card hover:text-fg',
              )}
            >
              <span className="whitespace-nowrap leading-tight">{item.label}</span>
              {item.count != null ? (
                <span
                  className={clsx(
                    'shrink-0 text-[11px] font-semibold tnum lg:text-[11px]',
                    activeTab === item.value ? 'text-muted' : 'text-faint',
                  )}
                >
                  {item.count}
                </span>
              ) : (
                <Trophy
                  className={clsx(
                    'size-3.5 shrink-0 lg:size-4',
                    activeTab === item.value ? 'text-gold-ink' : 'text-gold-text',
                  )}
                  aria-hidden="true"
                />
              )}
            </button>
          ))}
        </div>
      </div>

      {[
        { value: 'a' as const, label: 'Pool A', matches: pools[0] },
        { value: 'b' as const, label: 'Pool B', matches: pools[1] },
      ].map((pool) => (
        <section
          key={pool.value}
          id={`bracket-${pool.value}`}
          role="tabpanel"
          aria-labelledby={`bracket-tab-${pool.value}`}
          className={tabPanelClass(pool.value)}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-[2px] border border-line bg-surface-2 text-[12px] font-bold text-fg">
                {pool.label.slice(-1)}
              </span>
              <div>
                <h3 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
                  {pool.label}
                </h3>
                <p className="mt-1 text-[12px] text-muted tnum">
                  {participantCount(pool.matches)} peserta • {poolSlotCount} slot
                </p>
              </div>
            </div>
            <p className="text-[12px] font-medium text-muted">Juara pool maju ke final</p>
          </div>
          <p className="mb-2.5 flex items-center gap-1.5 text-[12px] font-medium text-muted lg:hidden">
            <MoveHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
            Geser bagan untuk melihat babak berikutnya
          </p>
          <div className="p-1 sm:p-2">
            <BracketView
              matches={pool.matches}
              onMatchClick={onMatchClick}
              dense={dense}
              championLabel={`Juara ${pool.label}`}
            />
          </div>
        </section>
      ))}

      {finalMatch ? (
        <section
          id="bracket-final"
          role="tabpanel"
          aria-labelledby="bracket-tab-final"
          className={tabPanelClass('final')}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-[2px] border border-gold-line bg-gold-soft text-gold-ink">
                <Trophy className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
                  Final
                </h3>
                <p className="mt-1 text-[12px] text-muted">Juara Pool A vs Juara Pool B</p>
              </div>
            </div>
            <p className="text-[12px] font-semibold text-gold-ink">Perebutan juara umum</p>
          </div>
          <div className="grid gap-3 border-y border-gold-line bg-gold-soft p-2 sm:grid-cols-2 sm:p-3">
            <div>
              <p className="mb-1.5 px-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-gold-ink">
                Final
              </p>
              <BracketMatchCard
                match={finalMatch}
                onClick={onMatchClick}
                style={{ width: '100%', maxWidth: cardW, minHeight: cardH }}
              />
            </div>
            {bronzeMatch ? (
              <div>
                <p className="mb-1.5 px-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Perebutan Juara 3
                </p>
                <BracketMatchCard
                  match={bronzeMatch}
                  onClick={onMatchClick}
                  style={{ width: '100%', maxWidth: cardW, minHeight: cardH }}
                />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
