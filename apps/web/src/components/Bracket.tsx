import clsx from 'clsx';
import { MoveHorizontal, Trophy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { roundLabel } from '@karate/core';
import type { MatchRow } from '../lib/types';
import { MatchStatusBadge } from './StatusBadge';

const CARD_W = 224;
const CARD_H = 100;
const GAP_X = 58;
const GAP_Y = 18;
const HEADER_H = 34;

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
}: {
  match: MatchRow;
  bye?: boolean;
  style?: React.CSSProperties;
}) {
  // A first-round bye is an empty box labelled "Bye": the athlete who advances
  // without playing is listed directly in the next round instead. Bye cards in
  // later rounds are labelled "Bye"; other unready slots read "Menunggu".
  const firstRoundBye = match.round === 0 && isByeMatch(match);
  const athlete = firstRoundBye ? null : match.winner ?? match.a ?? match.b;
  const headerLabel = firstRoundBye ? null : bye ? 'Bye' : 'Menunggu';
  return (
    <div
      style={style}
      className="flex h-full w-full flex-col overflow-hidden rounded-[10px] border border-dashed border-bracket-dash bg-bracket-wait text-left"
    >
      {headerLabel ? (
        <div className="flex h-5 shrink-0 items-center justify-between border-b border-dashed border-bracket-dash px-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            {headerLabel}
          </span>
        </div>
      ) : null}
      {athlete ? (
        <div
          className={clsx(
            'flex min-h-0 flex-1 items-center gap-2 border-l-[3px] px-2 py-1',
            match.a ? 'border-aka/40' : 'border-ao/40',
          )}
        >
          <div className="min-w-0 flex-1 leading-tight">
            <p
              className="break-words text-[11.5px] font-semibold text-fg"
              title={`${athlete.name} — ${athlete.contingent}`}
            >
              {athlete.name}
            </p>
            <p className="mt-0.5 break-words text-[10.5px] uppercase leading-tight tracking-[0.04em] text-muted">
              {athlete.contingent}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center px-3 text-center">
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
        'flex min-h-0 flex-1 items-center gap-1.5 border-l-[3px] px-2 py-1',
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
                'break-words text-[11.5px] text-fg',
                winner ? 'font-bold' : 'font-medium',
              )}
              title={`${entry.name} — ${entry.contingent}`}
            >
              {entry.name}
            </p>
            <p className="mt-0.5 break-words text-[10.5px] uppercase leading-tight tracking-[0.04em] text-muted">
              {entry.contingent}
            </p>
          </>
        ) : (
          <>
            <p className="text-[11.5px] font-normal italic text-muted">Menunggu</p>
            <p className="mt-0.5 text-[10.5px] uppercase leading-tight tracking-[0.04em] text-muted">
              belum ditentukan
            </p>
          </>
        )}
      </div>
      <span
        className={clsx(
          'grid h-5 min-w-5 shrink-0 place-items-center rounded-[6px] border px-1 text-[11px] font-bold tnum',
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

export function BracketMatchCard({
  match,
  onClick,
  className,
  style,
  bye = false,
}: {
  match: MatchRow;
  onClick?: (match: MatchRow) => void;
  className?: string;
  style?: React.CSSProperties;
  bye?: boolean;
}) {
  const live = match.status === 'live';
  const done = match.status === 'completed';
  if (isByeMatch(match) || isWaitingMatch(match)) {
    return <WaitingCard match={match} bye={bye} style={style} />;
  }
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  const akaLabel = match.a?.name ?? 'Menunggu';
  const aoLabel = match.b?.name ?? 'Menunggu';
  const content = (
    <div
      className={clsx(
        'flex h-full w-full flex-col overflow-hidden rounded-[12px] border bg-bracket-card text-left transition-[border-color,box-shadow] duration-150',
        live
          ? 'border-aka ring-2 ring-aka/25'
          : done
            ? 'border-bracket-line-strong'
            : 'border-bracket-line',
        onClick && 'cursor-pointer hover:border-bracket-line-strong',
        className,
      )}
    >
      <div className="flex h-5 shrink-0 items-center justify-between border-b border-bracket-line bg-bracket-header px-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted tnum">
          M{match.matchNo}
        </span>
        <span
          className={clsx(
            'text-[11px] font-semibold uppercase tracking-[0.08em]',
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
      className="group text-left"
      aria-label={`Pertandingan ${match.matchNo}: ${akaLabel} melawan ${aoLabel}`}
    >
      {content}
    </button>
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
  const cardH = CARD_H;
  const gapX = dense ? 48 : GAP_X;
  const gapY = dense ? 14 : GAP_Y;
  const main = matches.filter((match) => !match.isBronze);
  if (main.length === 0) {
    return (
      <div className="rounded-[14px] border border-dashed border-bracket-dash bg-bracket-panel px-6 py-12 text-center text-[13px] text-muted">
        Bagan belum dibuat.
      </div>
    );
  }
  const rounds = Math.max(...main.map((match) => match.round)) + 1;
  const firstRound = main.filter((match) => match.round === 0).sort((a, b) => a.index - b.index);
  const matchCount = (round: number) =>
    main.filter((match) => match.round === round && !isByeMatch(match)).length;
  const positions: number[][] = [firstRound.map((_, index) => HEADER_H + index * (cardH + gapY))];
  for (let round = 1; round < rounds; round += 1) {
    const previous = positions[round - 1];
    const count = Math.ceil(previous.length / 2);
    positions[round] = Array.from(
      { length: count },
      (_, index) => (previous[index * 2] + previous[index * 2 + 1]) / 2,
    );
  }
  const bracketHeight = Math.max(
    ...positions.map((list) => Math.max(...list.map((top) => top + cardH))),
    HEADER_H + cardH,
  );
  const championX = rounds * (cardW + gapX);
  const totalWidth = championX + cardW + 12;
  const totalHeight = bracketHeight + 12;
  const finalMatch = main.find((match) => match.round === rounds - 1 && match.index === 0);
  const champion = finalMatch?.winner ?? null;

  const cardByRound = new Map<string, MatchRow>();
  for (const match of main) cardByRound.set(`${match.round}:${match.index}`, match);

  const connectors: Array<{ key: string; d: string }> = [];
  for (let round = 1; round < rounds; round += 1) {
    const targetX = round * (cardW + gapX);
    const matchesInRound = positions[round].length;
    for (let index = 0; index < matchesInRound; index += 1) {
      const targetY = positions[round][index] + cardH / 2;
      for (const feederIndex of [index * 2, index * 2 + 1]) {
        const feederY = positions[round - 1][feederIndex];
        if (feederY == null) continue;
        const sourceX = (round - 1) * (cardW + gapX) + cardW;
        const midX = targetX - gapX / 2;
        connectors.push({
          key: `${round}-${index}-${feederIndex}`,
          d: `M ${sourceX} ${feederY + cardH / 2} H ${midX} V ${targetY} H ${targetX}`,
        });
      }
    }
  }
  const finalY = positions[rounds - 1][0];
  connectors.push({
    key: 'champion',
    d: `M ${(rounds - 1) * (cardW + gapX) + cardW} ${finalY + cardH / 2} H ${
      rounds * (cardW + gapX) - gapX / 2
    } V ${finalY + cardH / 2} H ${championX}`,
  });

  const bronzeMatch = matches.find((match) => match.isBronze);
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);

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
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [totalWidth]);

  return (
    <div className={clsx('w-full', className)}>
      <div
        ref={containerRef}
        className="relative overflow-x-auto overflow-y-hidden pb-4 scrollbar-thin"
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
              <span className="inline-flex items-center gap-2 rounded-[6px] border border-bracket-line bg-bracket-label px-2 py-1">
                {roundLabel(round, rounds)}
                <span className="text-[11px] font-semibold text-muted tnum">{matchCount(round)}</span>
              </span>
            </div>
          ))}
          <div
            className="absolute top-0 text-[11px] font-semibold uppercase tracking-[0.1em] text-gold-ink"
            style={{ left: championX, width: cardW }}
          >
            <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-gold-line bg-gold-soft px-2 py-1">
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
                style={{
                  position: 'absolute',
                  left: match.round * (cardW + gapX),
                  top,
                  width: cardW,
                  height: cardH,
                }}
              />
            );
          })}

          <div
            className="absolute flex flex-col justify-center rounded-[12px] border border-gold-line bg-gold-soft px-2 py-1 text-center text-gold-ink"
            style={{ left: championX, top: finalY, width: cardW, height: cardH }}
          >
            <Trophy className="mx-auto size-4 shrink-0" aria-hidden="true" />
            <p className="mt-1 break-words text-[12.5px] font-bold leading-tight">
              {champion?.name ?? 'Menunggu juara'}
            </p>
            <p className="break-words text-[10.5px] uppercase leading-tight tracking-[0.04em] opacity-85">
              {champion?.contingent ?? 'Final belum selesai'}
            </p>
          </div>
        </div>
      </div>

      {bronzeMatch ? (
        <div className="mt-4 flex flex-wrap items-center gap-4 rounded-[14px] border border-bracket-line bg-bracket-card p-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Perebutan Juara 3
            </p>
            <p className="mt-1 break-words text-[12.5px] text-fg">
              {bronzeMatch.a?.name ?? 'Menunggu'} vs {bronzeMatch.b?.name ?? 'Menunggu'}
            </p>
          </div>
          <div style={{ height: CARD_H, width: CARD_W }} className="shrink-0">
            <BracketMatchCard match={bronzeMatch} onClick={onMatchClick} style={{ height: CARD_H }} />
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
          className="grid grid-cols-3 gap-1 rounded-[12px] border border-bracket-line bg-bracket-panel p-1 sm:max-w-md"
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
                'flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-[9px] border px-1.5 py-2 text-[11px] font-semibold transition-colors duration-150 sm:text-[11.5px] lg:text-[12.5px]',
                activeTab === item.value
                  ? 'border-bracket-line-strong bg-bracket-card text-fg shadow-sm'
                  : 'border-transparent text-muted hover:bg-bracket-card hover:text-fg',
              )}
            >
              <span className="whitespace-nowrap leading-tight">{item.label}</span>
              {item.count != null ? (
                <span
                  className={clsx(
                    'shrink-0 text-[10.5px] font-semibold tnum lg:text-[11px]',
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
              <span className="grid size-8 shrink-0 place-items-center rounded-[8px] border border-line bg-surface-2 text-[12px] font-bold text-fg">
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
            <p className="text-[11.5px] font-medium text-muted">Juara pool maju ke final</p>
          </div>
          <p className="mb-2.5 flex items-center gap-1.5 text-[11.5px] font-medium text-muted lg:hidden">
            <MoveHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
            Geser bagan untuk melihat babak berikutnya
          </p>
          <div className="rounded-[12px] border border-bracket-line p-2 sm:p-3">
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
              <span className="grid size-8 shrink-0 place-items-center rounded-[8px] border border-gold-line bg-gold-soft text-gold-ink">
                <Trophy className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
                  Final
                </h3>
                <p className="mt-1 text-[12px] text-muted">Juara Pool A vs Juara Pool B</p>
              </div>
            </div>
            <p className="text-[11.5px] font-semibold text-gold-ink">Perebutan juara umum</p>
          </div>
          <div className="grid gap-3 rounded-[12px] border border-gold-line bg-gold-soft p-2 sm:grid-cols-2 sm:p-3">
            <div>
              <p className="mb-1.5 px-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-gold-ink">
                Final
              </p>
              <BracketMatchCard
                match={finalMatch}
                onClick={onMatchClick}
                style={{ width: '100%', maxWidth: cardW, height: cardH }}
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
                  style={{ width: '100%', maxWidth: cardW, height: cardH }}
                />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
