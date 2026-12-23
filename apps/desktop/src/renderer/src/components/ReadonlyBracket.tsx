import clsx from 'clsx';
import { Medal, MoveHorizontal, Trophy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { roundLabel } from '@karate/core';
import {
  isFestivalPackDraw,
  type DevicePack,
  type OperatorMatch,
  type PackEntry,
} from '../lib/pack';
import {
  isByeMatch,
  participantCount,
  splitBracket,
  type BracketPoolTab,
} from '../lib/bracket';
import { DisciplinePill, SectionLabel, StatusPill } from './ui';

const CARD_W = 224;
const CARD_H = 100;
const GAP_X = 58;
const GAP_Y = 18;
const HEADER_H = 34;

function isWaitingMatch(match: OperatorMatch): boolean {
  return !match.isBronze && !isByeMatch(match) && !(match.a && match.b);
}

function isByeAdvance(match: OperatorMatch): boolean {
  return isByeMatch(match) && !(match.a && match.b);
}

/**
 * True for a card after round 1 whose lone athlete advanced through a bye,
 * so it can be labelled "Bye". A real-match winner waiting for the other
 * branch keeps the "Menunggu" label.
 */
function isWaitingBye(match: OperatorMatch, matches: OperatorMatch[]): boolean {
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
  match: OperatorMatch;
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
      className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-dashed border-line bg-paper-soft/80 text-left"
    >
      {headerLabel ? (
        <div className="flex h-5 shrink-0 items-center justify-between border-b border-dashed border-line px-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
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
              className="break-words text-[11.5px] font-semibold text-slate-700"
              title={`${athlete.name} — ${athlete.contingent}`}
            >
              {athlete.name}
            </p>
            <p className="mt-0.5 break-words text-[10.5px] uppercase leading-tight tracking-wide text-slate-500">
              {athlete.contingent}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center px-3 text-center">
          <p className="text-[11px] font-semibold text-slate-500">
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
  entry: OperatorMatch['a'];
  score: number | null;
  winner: boolean;
  live: boolean;
}) {
  const isAka = side === 'aka';
  return (
    <div
      className={clsx(
        'flex min-h-0 flex-1 items-center gap-1.5 border-l-[3px] px-2 py-1',
        isAka ? 'border-aka/70' : 'border-ao/70',
        !entry && 'opacity-60',
        winner && (isAka ? 'bg-red-100/70' : 'bg-blue-100/70'),
        !winner && (isAka ? 'bg-red-50/35' : 'bg-blue-50/35'),
      )}
    >
      <div className="min-w-0 flex-1 leading-tight">
        {entry ? (
          <>
            <p
              className={clsx(
                'break-words text-[11.5px]',
                winner ? 'font-bold text-ink' : 'font-medium text-slate-700',
              )}
              title={`${entry.name} — ${entry.contingent}`}
            >
              {entry.name}
            </p>
            <p className="mt-0.5 break-words text-[10.5px] uppercase leading-tight tracking-wide text-slate-500">
              {entry.contingent}
            </p>
          </>
        ) : (
          <>
            <p className="text-[11.5px] font-normal italic text-slate-500">Menunggu</p>
            <p className="mt-0.5 text-[10.5px] uppercase leading-tight tracking-wide text-slate-500">
              belum ditentukan
            </p>
          </>
        )}
      </div>
      <span
        className={clsx(
          'grid h-5 min-w-5 shrink-0 place-items-center rounded-md px-1 text-[11px] font-bold tabular-nums',
          live && 'bg-rose-600 text-white',
          !live && winner && 'bg-emerald-600 text-white',
          !live && !winner && 'bg-white text-slate-600 ring-1 ring-slate-200',
        )}
      >
        {score ?? '–'}
      </span>
    </div>
  );
}

function BracketMatchCard({
  match,
  bye = false,
  style,
}: {
  match: OperatorMatch;
  bye?: boolean;
  style?: React.CSSProperties;
}) {
  if (isByeMatch(match) || isWaitingMatch(match)) {
    return <WaitingCard match={match} bye={bye} style={style} />;
  }
  const live = match.status === 'live';
  const done = match.status === 'completed';
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  return (
    <div
      style={style}
      className={clsx(
        'flex h-full w-full flex-col overflow-hidden rounded-xl border bg-white text-left shadow-sm',
        live
          ? 'border-rose-400 ring-2 ring-rose-200'
          : done
            ? 'border-slate-300'
            : 'border-slate-200',
      )}
    >
      <div className="flex h-5 shrink-0 items-center justify-between border-b border-slate-100 bg-slate-50/80 px-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
          M{match.matchNo}
        </span>
        <span
          className={clsx(
            'text-[11px] font-bold uppercase tracking-[0.12em]',
            live ? 'text-rose-600' : 'text-slate-500',
          )}
        >
          {live ? '● LIVE' : match.isBronze ? 'JUARA 3' : ''}
        </span>
      </div>
      <SideRow
        side="aka"
        entry={match.a}
        score={match.scoreA}
        winner={akaWins}
        live={live}
      />
      <div className="h-px shrink-0 bg-slate-100" />
      <SideRow
        side="ao"
        entry={match.b}
        score={match.scoreB}
        winner={aoWins}
        live={live}
      />
    </div>
  );
}

function BracketView({
  matches,
  championLabel = 'Juara',
}: {
  matches: OperatorMatch[];
  championLabel?: string;
}) {
  const cardW = CARD_W;
  const cardH = CARD_H;
  const gapX = GAP_X;
  const gapY = GAP_Y;
  const main = matches.filter((match) => !match.isBronze);
  const rounds = main.length > 0 ? Math.max(...main.map((match) => match.round)) + 1 : 0;
  const firstRound = main
    .filter((match) => match.round === 0)
    .sort((left, right) => left.index - right.index);
  const matchCount = (round: number) =>
    main.filter((match) => match.round === round && !isByeMatch(match)).length;

  const positions: number[][] = [];
  if (main.length > 0) {
    positions[0] = firstRound.map((_, index) => HEADER_H + index * (cardH + gapY));
    for (let round = 1; round < rounds; round += 1) {
      const previous = positions[round - 1];
      const count = Math.ceil(previous.length / 2);
      positions[round] = Array.from(
        { length: count },
        (_, index) => (previous[index * 2] + previous[index * 2 + 1]) / 2,
      );
    }
  }
  const bracketHeight =
    main.length > 0
      ? Math.max(
          ...positions.map((list) => Math.max(...list.map((top) => top + cardH))),
          HEADER_H + cardH,
        )
      : 0;
  const championX = rounds * (cardW + gapX);
  const totalWidth = main.length > 0 ? championX + cardW + 12 : 0;
  const totalHeight = bracketHeight + 12;
  const finalMatch = main.find((match) => match.round === rounds - 1 && match.index === 0);
  const champion = finalMatch?.winner ?? null;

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
  if (rounds > 0) {
    const finalY = positions[rounds - 1][0];
    connectors.push({
      key: 'champion',
      d: `M ${(rounds - 1) * (cardW + gapX) + cardW} ${finalY + cardH / 2} H ${
        rounds * (cardW + gapX) - gapX / 2
      } V ${finalY + cardH / 2} H ${championX}`,
    });
  }

  const bronzeMatch = matches.find((match) => match.isBronze);
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);

  useEffect(() => {
    const element = containerRef.current;
    if (!element || totalWidth <= 0) return;
    const update = () => {
      const available = element.clientWidth;
      if (!available) return;
      // Same scale rules as the web bracket: fit common brackets, but never
      // shrink a large drawing below a readable floor — it scrolls instead.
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
      <div className="rounded-2xl border border-dashed border-line bg-white/60 px-6 py-12 text-center text-sm text-slate-500">
        Bagan belum dibuat.
      </div>
    );
  }

  const finalY = positions[rounds - 1][0];

  return (
    <div className="w-full">
      <div
        ref={containerRef}
        className="scrollbar-thin relative overflow-x-auto overflow-y-hidden pb-4"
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
                stroke="#c4b7a2"
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </svg>

          {Array.from({ length: rounds }, (_, round) => (
            <div
              key={round}
              className="absolute top-0 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500"
              style={{ left: round * (cardW + gapX), width: cardW }}
            >
              <span className="inline-flex items-center gap-2 rounded-sm bg-white/80 px-2 py-1 ring-1 ring-line">
                {roundLabel(round, rounds)}
                <span className="text-[11px] font-medium text-slate-500">
                  {matchCount(round)}
                </span>
              </span>
            </div>
          ))}
          <div
            className="absolute top-0 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-700"
            style={{ left: championX, width: cardW }}
          >
            <span className="inline-flex items-center gap-1.5 rounded-sm bg-amber-50 px-2 py-1 ring-1 ring-amber-200">
              <Trophy className="size-3" /> {championLabel}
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
            className="absolute flex flex-col justify-center rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-center"
            style={{ left: championX, top: finalY, width: cardW, height: cardH }}
          >
            <Trophy className="mx-auto size-4 shrink-0 text-amber-600" />
            <p className="mt-1 break-words text-[12.5px] font-bold leading-tight text-amber-950">
              {champion?.name ?? 'Menunggu juara'}
            </p>
            <p className="break-words text-[10.5px] uppercase leading-tight tracking-wide text-amber-800">
              {champion?.contingent ?? 'Final belum selesai'}
            </p>
          </div>
        </div>
      </div>

      {bronzeMatch ? (
        <div className="mt-4 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white/70 p-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
              Perebutan Juara 3
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {bronzeMatch.a?.name ?? 'Menunggu'} vs {bronzeMatch.b?.name ?? 'Menunggu'}
            </p>
          </div>
          <div style={{ height: CARD_H, width: CARD_W }} className="shrink-0">
            <BracketMatchCard match={bronzeMatch} style={{ height: CARD_H }} />
          </div>
          <StatusPill status={bronzeMatch.status} />
        </div>
      ) : null}
    </div>
  );
}

function BracketBoard({ matches }: { matches: OperatorMatch[] }) {
  const [activeTab, setActiveTab] = useState<BracketPoolTab>('a');
  const split = splitBracket(matches);

  if (!split.usePools) {
    return <BracketView matches={matches} />;
  }

  const { pools, poolCounts, poolSlotCount, finalMatch, bronzeMatch } = split;
  const tabs: Array<{ value: BracketPoolTab; label: string; count: number | null }> = [
    { value: 'a', label: 'Pool A', count: poolCounts[0] },
    { value: 'b', label: 'Pool B', count: poolCounts[1] },
    { value: 'final', label: 'Final', count: null },
  ];
  const tabPanelClass = (value: BracketPoolTab) => clsx(activeTab !== value && 'hidden');

  return (
    <div className="space-y-5">
      <div>
        <div
          role="tablist"
          aria-label="Pilih bagian bagan"
          className="grid max-w-md grid-cols-3 gap-1 rounded-xl border border-line bg-paper-soft p-1"
        >
          {tabs.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              id={`desktop-bracket-tab-${item.value}`}
              aria-selected={activeTab === item.value}
              aria-controls={`desktop-bracket-${item.value}`}
              onClick={() => setActiveTab(item.value)}
              className={clsx(
                'flex min-w-0 items-center justify-center gap-1 rounded-lg px-2 py-2.5 text-[11.5px] font-bold uppercase tracking-[0.08em] transition',
                activeTab === item.value
                  ? 'btn-primary shadow-sm'
                  : 'text-slate-600 hover:bg-white',
              )}
            >
              <span className="whitespace-nowrap leading-tight">{item.label}</span>
              {item.count != null ? (
                <span
                  className={clsx(
                    'shrink-0 text-[10px] font-semibold tabular-nums',
                    activeTab === item.value ? 'opacity-60' : 'text-slate-400',
                  )}
                >
                  {item.count}
                </span>
              ) : (
                <Trophy
                  className={clsx(
                    'size-3.5 shrink-0',
                    activeTab === item.value ? 'text-amber-300' : 'text-amber-500',
                  )}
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
          id={`desktop-bracket-${pool.value}`}
          role="tabpanel"
          aria-labelledby={`desktop-bracket-tab-${pool.value}`}
          className={tabPanelClass(pool.value)}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="btn-primary grid size-7 place-items-center rounded-lg text-[11px] font-bold">
                {pool.label.slice(-1)}
              </span>
              <div>
                <SectionLabel>{pool.label}</SectionLabel>
                <p className="text-[11px] text-slate-500">
                  {participantCount(pool.matches)} peserta • {poolSlotCount} slot
                </p>
              </div>
            </div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Juara pool maju ke final
            </p>
          </div>
          <div className="rounded-xl border border-line bg-white/70 p-3">
            <BracketView matches={pool.matches} championLabel={`Juara ${pool.label}`} />
          </div>
        </section>
      ))}

      {finalMatch ? (
        <section
          id="desktop-bracket-final"
          role="tabpanel"
          aria-labelledby="desktop-bracket-tab-final"
          className={tabPanelClass('final')}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-7 place-items-center rounded-lg bg-amber-500 text-[11px] font-bold text-white">
                <Trophy className="size-3.5" />
              </span>
              <div>
                <SectionLabel>Final</SectionLabel>
                <p className="text-[11px] text-slate-500">Juara Pool A vs Juara Pool B</p>
              </div>
            </div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-700">
              Perebutan juara umum
            </p>
          </div>
          <div className="grid gap-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 px-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">
                Final
              </p>
              <BracketMatchCard
                match={finalMatch}
                style={{ width: '100%', maxWidth: CARD_W, height: CARD_H }}
              />
            </div>
            {bronzeMatch ? (
              <div>
                <p className="mb-1.5 px-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                  Perebutan Juara 3
                </p>
                <BracketMatchCard
                  match={bronzeMatch}
                  style={{ width: '100%', maxWidth: CARD_W, height: CARD_H }}
                />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function FestivalMedalChip({ medal }: { medal: 'gold' | 'silver' }) {
  return (
    <span
      className={clsx(
        'inline-flex w-fit items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] ring-1',
        medal === 'gold'
          ? 'bg-gold-soft text-amber-700 ring-amber-300/70'
          : 'bg-paper-deep text-slate-600 ring-line',
      )}
    >
      <Medal className="size-2.5" />
      {medal === 'gold' ? 'Emas' : 'Perak'}
    </span>
  );
}

function FestivalSideCell({
  side,
  entry,
  score,
  isWinner,
  isLoser,
  live,
}: {
  side: 'aka' | 'ao';
  entry: OperatorMatch['a'];
  score: number | null;
  isWinner: boolean;
  isLoser: boolean;
  live: boolean;
}) {
  const isAka = side === 'aka';
  return (
    <td
      className={clsx(
        'border border-line border-l-[3px] px-2 py-2 align-top',
        isAka ? 'border-l-aka bg-aka-soft/50' : 'border-l-ao bg-ao-soft/50',
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {entry ? (
            <>
              <p
                className={clsx(
                  'break-words text-[11.5px] leading-snug [overflow-wrap:anywhere]',
                  isWinner ? 'font-bold text-ink' : 'font-semibold text-slate-700',
                )}
              >
                {entry.name}
              </p>
              <p className="mt-0.5 break-words text-[10px] uppercase leading-snug tracking-wide text-slate-500 [overflow-wrap:anywhere]">
                {entry.contingent || 'Tanpa kontingen'}
              </p>
            </>
          ) : (
            <>
              <p className="text-[11.5px] font-medium italic leading-snug text-slate-500">
                Menunggu
              </p>
              <p className="mt-0.5 text-[10px] uppercase leading-snug tracking-wide text-slate-500">
                belum ditentukan
              </p>
            </>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {live || isWinner || isLoser || score != null ? (
            <span
              className={clsx(
                'grid h-5 min-w-5 place-items-center rounded-md px-1 text-[11px] font-bold tabular-nums',
                live && 'bg-rose-600 text-white',
                !live && isWinner && 'bg-emerald-600 text-white',
                !live && isLoser && 'bg-white text-slate-600 ring-1 ring-line',
                !live && !isWinner && !isLoser && 'bg-white text-slate-600 ring-1 ring-line',
              )}
            >
              {score ?? '–'}
            </span>
          ) : null}
          {isWinner ? <FestivalMedalChip medal="gold" /> : null}
          {isLoser ? <FestivalMedalChip medal="silver" /> : null}
        </div>
      </div>
    </td>
  );
}

function ReadonlyFestivalBoard({
  entries,
  matches,
}: {
  entries: PackEntry[];
  matches: OperatorMatch[];
}) {
  const pairs = matches
    .filter((match) => !match.isBronze)
    .sort((left, right) => left.matchNo - right.matchNo || left.round - right.round);
  const cellBase = 'border border-line px-2 py-1.5 align-middle';

  return (
    <div className="space-y-3">
      <div className="grid gap-3 2xl:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)]">
        <section className="min-w-0 overflow-hidden rounded-xl border border-line bg-white/70">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-paper-soft/70 px-3 py-2">
            <SectionLabel>Peserta</SectionLabel>
            <span className="text-[10px] font-semibold text-slate-500">
              {entries.length} atlet
            </span>
          </div>
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              <col className="w-10" />
              <col />
              <col className="w-[34%]" />
            </colgroup>
            <thead>
              <tr className="bg-gold-soft text-[10px] font-bold uppercase tracking-[0.08em] text-ink">
                <th className={clsx(cellBase, 'text-center')}>No</th>
                <th className={clsx(cellBase, 'text-left')}>Nama Atlet</th>
                <th className={clsx(cellBase, 'text-left')}>Kontingen</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, index) => (
                <tr key={entry.entryId} className="text-[11.5px]">
                  <td className={clsx(cellBase, 'text-center font-semibold tabular-nums text-slate-500')}>
                    {index + 1}
                  </td>
                  <td
                    className={clsx(
                      cellBase,
                      'break-words font-semibold leading-snug text-ink [overflow-wrap:anywhere]',
                    )}
                  >
                    {entry.name}
                  </td>
                  <td
                    className={clsx(
                      cellBase,
                      'break-words text-[10.5px] uppercase leading-snug tracking-wide text-slate-500 [overflow-wrap:anywhere]',
                    )}
                  >
                    {entry.contingent || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="min-w-0 overflow-hidden rounded-xl border border-line bg-white/70">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-paper-soft/70 px-3 py-2">
            <SectionLabel>Pasangan pertandingan</SectionLabel>
            <span className="text-[10px] font-semibold text-slate-500">
              {pairs.length} pertandingan
            </span>
          </div>
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              <col className="w-14" />
              <col />
              <col />
            </colgroup>
            <thead>
              <tr className="bg-gold-soft text-[10px] font-bold uppercase tracking-[0.08em] text-ink">
                <th className={clsx(cellBase, 'text-center')}>No Urut</th>
                <th className={clsx(cellBase, 'border-l-[3px] border-l-aka text-left')}>Aka</th>
                <th className={clsx(cellBase, 'border-l-[3px] border-l-ao text-left')}>Ao</th>
              </tr>
            </thead>
            <tbody>
              {pairs.map((match) => {
                const live = match.status === 'live';
                const done = match.status === 'completed';
                const ready = Boolean(match.a && match.b);
                const akaWins = Boolean(
                  done && match.winner && match.a && match.winner.entryId === match.a.entryId,
                );
                const aoWins = Boolean(
                  done && match.winner && match.b && match.winner.entryId === match.b.entryId,
                );
                const statusLabel = live
                  ? 'Live'
                  : done
                    ? 'Selesai'
                    : ready
                      ? 'Siap'
                      : 'Menunggu';
                return (
                  <tr key={match.id}>
                    <td className={clsx(cellBase, 'bg-gold-soft/50 text-center')}>
                      <span className="block font-display text-lg font-bold leading-none text-ink">
                        {match.matchNo}
                      </span>
                      <span
                        className={clsx(
                          'mt-1 block text-[9px] font-bold uppercase tracking-[0.08em]',
                          live
                            ? 'text-rose-600'
                            : done
                              ? 'text-emerald-700'
                              : ready
                                ? 'text-ao'
                                : 'text-slate-500',
                        )}
                      >
                        {statusLabel}
                      </span>
                    </td>
                    <FestivalSideCell
                      side="aka"
                      entry={match.a}
                      score={match.scoreA}
                      isWinner={akaWins}
                      isLoser={done && !akaWins && Boolean(match.b)}
                      live={live}
                    />
                    <FestivalSideCell
                      side="ao"
                      entry={match.b}
                      score={match.scoreB}
                      isWinner={aoWins}
                      isLoser={done && !aoWins && Boolean(match.a)}
                      live={live}
                    />
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>
      <p className="rounded-xl border border-line bg-paper-soft/70 px-3 py-2 text-[10.5px] leading-relaxed text-slate-500">
        Satu babak pasangan: setiap atlet bertanding sekali. Bila peserta ganjil, baris terakhir
        berisi atlet bye dan sisi kosong menunggu pemenang pertandingan pertama (M1). Catatan medali
        tiap pertandingan: pemenang = emas, yang kalah = perak. Medali akhir seluruh peserta
        dihitung setelah semua pertandingan selesai.
      </p>
    </div>
  );
}

export function ReadonlyBracket({
  matches,
  pack,
}: {
  matches: OperatorMatch[];
  pack: DevicePack | null;
}) {
  const [selectedEventId, setSelectedEventId] = useState('');
  const events = useMemo(() => {
    if (!pack) return [];
    return [...pack.events]
      .filter((event) => pack.drawsByEvent[event.id]?.draw.status === 'published')
      .sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name));
  }, [pack]);

  const matchesByEvent = useMemo(() => {
    const map = new Map<string, OperatorMatch[]>();
    for (const match of matches) {
      const list = map.get(match.eventId);
      if (list) list.push(match);
      else map.set(match.eventId, [match]);
    }
    return map;
  }, [matches]);

  const activeEventId = events.some((event) => event.id === selectedEventId)
    ? selectedEventId
    : events[0]?.id ?? '';
  const activeEvent = events.find((event) => event.id === activeEventId) ?? null;
  const eventMatches = matchesByEvent.get(activeEventId) ?? [];
  const festival = isFestivalPackDraw(pack?.drawsByEvent[activeEventId]);
  const festivalEntries = pack?.entriesByEvent[activeEventId] ?? [];
  const festivalPairCount = eventMatches.filter((match) => !match.isBronze).length;
  const playable = eventMatches.filter(
    (match) => match.status !== 'walkover' && match.status !== 'empty',
  );
  const liveCount = eventMatches.filter((match) => match.status === 'live').length;
  const doneCount = eventMatches.filter((match) => match.status === 'completed').length;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-5 py-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <SectionLabel>Bagan pertandingan</SectionLabel>
          <p className="mt-1.5 text-[11.5px] text-slate-500">
            Bagan lengkap semua nomor, termasuk peserta yang masih menunggu lawan. Undian dan
            hasil hanya dapat diubah di web.
          </p>
        </div>
        {events.length > 0 ? (
          <div className="flex items-center gap-2">
            <label
              htmlFor="readonly-bracket-event"
              className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
            >
              Nomor
            </label>
            <select
              id="readonly-bracket-event"
              value={activeEventId}
              onChange={(event) => setSelectedEventId(event.target.value)}
              className="op-input h-9 w-[340px] py-0 text-[12px] font-semibold"
            >
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {!activeEvent ? (
        <div className="op-card mt-4 px-6 py-12 text-center">
          <Trophy className="mx-auto size-7 text-gold" />
          <p className="mt-2 text-sm font-semibold text-ink">Belum ada bagan terbit</p>
          <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
            Bagan akan muncul di sini setelah panitia menerbitkan undian di web. Data yang tampil
            mengikuti paket turnamen terakhir yang tersinkron di perangkat ini.
          </p>
        </div>
      ) : (
        <>
          <div className="op-card mt-3 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DisciplinePill discipline={activeEvent.discipline as 'kata' | 'kumite'} />
                {festival ? (
                  <span className="rounded-full bg-gold-soft px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] text-gold ring-1 ring-amber-300/70">
                    Festival
                  </span>
                ) : null}
                <h1 className="font-display text-xl font-bold uppercase leading-none text-ink">
                  {activeEvent.name}
                </h1>
              </div>
              <p className="mt-1 text-[10.5px] text-slate-500">
                {activeEvent.ageGroup ?? 'Semua usia'}
                {activeEvent.weightClass ? ` • ${activeEvent.weightClass}` : ''} •{' '}
                {festival
                  ? `${festivalPairCount} pertandingan • satu babak pasangan`
                  : `${activeEvent.bracketSize ?? '—'} slot`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <ReadonlyStat
                label="Peserta"
                value={festival ? festivalEntries.length : participantCount(eventMatches)}
              />
              <ReadonlyStat label="Berjalan" value={liveCount} tone="text-red-600" />
              <ReadonlyStat
                label="Selesai"
                value={`${doneCount}/${playable.length}`}
                tone="text-emerald-700"
              />
            </div>
          </div>

          <div className="op-card mt-3 p-3">
            {festival ? (
              <ReadonlyFestivalBoard entries={festivalEntries} matches={eventMatches} />
            ) : (
              <BracketBoard matches={eventMatches} />
            )}
          </div>

          {!festival ? (
            <p className="mt-2 hidden items-center gap-1.5 text-[10px] text-slate-400 md:flex">
              <MoveHorizontal className="size-3.5 shrink-0" />
              Geser bagan ke samping untuk melihat babak berikutnya bila belum muat di layar.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

function ReadonlyStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | string;
  tone?: string;
}) {
  return (
    <div className="min-w-[76px] rounded-xl border border-line bg-paper-soft px-3 py-2">
      <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">{label}</p>
      <p className={clsx('mt-0.5 font-display text-xl font-bold leading-none', tone ?? 'text-ink')}>
        {value}
      </p>
    </div>
  );
}
