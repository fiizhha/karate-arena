import clsx from 'clsx';
import { MoveHorizontal, Trophy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { roundLabel } from '@karate/core';
import type { DevicePack, OperatorMatch } from '../lib/pack';
import {
  isByeMatch,
  participantCount,
  splitBracket,
  type BracketPoolTab,
} from '../lib/bracket';
import { DisciplinePill, SectionLabel, StatusPill } from './ui';

const CARD_W = 224;
const CARD_H = 82;
const GAP_X = 58;
const GAP_Y = 18;
const HEADER_H = 34;

function isWaitingMatch(match: OperatorMatch): boolean {
  return !match.isBronze && !isByeMatch(match) && !(match.a && match.b);
}

function ByeCard({ match, style }: { match: OperatorMatch; style?: React.CSSProperties }) {
  const athlete = match.winner ?? match.a ?? match.b;
  const isEmpty = match.status === 'empty';
  return (
    <div
      style={style}
      className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-dashed border-line bg-paper-soft/80 text-left"
    >
      <div className="flex h-5 shrink-0 items-center justify-between border-b border-dashed border-line px-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
          {isEmpty ? 'Kosong' : 'Bye'}
        </span>
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
          {isEmpty ? 'Tanpa peserta' : 'Lolos otomatis'}
        </span>
      </div>
      {athlete ? (
        <div
          className={clsx(
            'flex flex-1 items-center gap-2 border-l-[3px] px-2',
            match.a ? 'border-aka/40' : 'border-ao/40',
          )}
        >
          <div className="min-w-0 flex-1 leading-none">
            <p
              className="truncate text-[11.5px] font-semibold text-slate-700"
              title={`${athlete.name} — ${athlete.contingent}`}
            >
              {athlete.name}
            </p>
            <p className="mt-0.5 truncate text-[11px] uppercase tracking-wide text-slate-500">
              {athlete.contingent}
            </p>
          </div>
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.1em] text-emerald-700">
            Maju
          </span>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center px-3 text-center">
          <p className="text-[11px] font-semibold text-slate-500">Tidak ada peserta</p>
        </div>
      )}
    </div>
  );
}

function WaitingCard({ match, style }: { match: OperatorMatch; style?: React.CSSProperties }) {
  const athlete = match.a ?? match.b;
  const akaSide = Boolean(match.a);
  return (
    <div
      style={style}
      className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-dashed border-slate-300 bg-white/60 text-left"
    >
      <div className="flex h-5 shrink-0 items-center justify-between border-b border-dashed border-slate-200 px-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
          Menunggu
        </span>
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
          Lawan
        </span>
      </div>
      {athlete ? (
        <div
          className={clsx(
            'flex flex-1 items-center gap-2 border-l-[3px] px-2',
            akaSide ? 'border-aka/40' : 'border-ao/40',
          )}
        >
          <div className="min-w-0 flex-1 leading-none">
            <p
              className="truncate text-[11.5px] font-semibold text-slate-700"
              title={`${athlete.name} — ${athlete.contingent}`}
            >
              {athlete.name}
            </p>
            <p className="mt-0.5 truncate text-[11px] uppercase tracking-wide text-slate-500">
              {athlete.contingent}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-3 text-center">
          <p className="text-[11px] font-semibold text-slate-500">Peserta menyusul</p>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.1em] text-slate-400">
            dari babak sebelumnya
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
  bye,
}: {
  side: 'aka' | 'ao';
  entry: OperatorMatch['a'];
  score: number | null;
  winner: boolean;
  live: boolean;
  bye: boolean;
}) {
  const isAka = side === 'aka';
  const emptyLabel = bye ? 'BYE' : 'Menunggu';
  const emptyHint = bye ? 'tanpa lawan' : 'belum ditentukan';
  return (
    <div
      className={clsx(
        'flex h-[30px] items-center gap-1.5 border-l-[3px] px-2',
        isAka ? 'border-aka/70' : 'border-ao/70',
        !entry && 'opacity-60',
        winner && (isAka ? 'bg-red-100/70' : 'bg-blue-100/70'),
        !winner && (isAka ? 'bg-red-50/35' : 'bg-blue-50/35'),
      )}
    >
      <div className="min-w-0 flex-1 leading-none">
        <p
          className={clsx(
            'truncate text-[11.5px]',
            winner ? 'font-bold text-ink' : 'font-medium text-slate-700',
            !entry && 'italic font-normal text-slate-500',
          )}
          title={entry ? `${entry.name} — ${entry.contingent}` : emptyLabel}
        >
          {entry?.name ?? emptyLabel}
        </p>
        {entry ? (
          <p className="mt-0.5 truncate text-[11px] uppercase tracking-wide text-slate-500">
            {entry.contingent}
          </p>
        ) : (
          <p className="mt-0.5 text-[11px] uppercase tracking-wide text-slate-500">
            {emptyHint}
          </p>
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
  style,
}: {
  match: OperatorMatch;
  style?: React.CSSProperties;
}) {
  if (isByeMatch(match)) return <ByeCard match={match} style={style} />;
  if (isWaitingMatch(match)) return <WaitingCard match={match} style={style} />;
  const live = match.status === 'live';
  const done = match.status === 'completed';
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  // Byes only exist in the first round of the main bracket. Empty slots in later
  // rounds are simply waiting for a winner from the previous round.
  const byeSlot = !match.isBronze && (match.round === 0 || match.status === 'empty');
  const akaBye = byeSlot && !match.a;
  const aoBye = byeSlot && !match.b;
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
        bye={akaBye}
      />
      <div className="h-px bg-slate-100" />
      <SideRow
        side="ao"
        entry={match.b}
        score={match.scoreB}
        winner={aoWins}
        live={live}
        bye={aoBye}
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
            className="absolute flex flex-col justify-center overflow-hidden rounded-lg border border-amber-300 bg-amber-50 px-3 text-center"
            style={{ left: championX, top: finalY, width: cardW, height: cardH }}
          >
            <Trophy className="mx-auto size-4 text-amber-600" />
            <p className="mt-1 truncate text-[13px] font-bold text-amber-950">
              {champion?.name ?? 'Menunggu juara'}
            </p>
            <p className="truncate text-[11px] uppercase tracking-wide text-amber-800">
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
          <div className="h-[82px] w-[200px] shrink-0">
            <BracketMatchCard match={bronzeMatch} style={{ height: 82 }} />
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
              <span className="truncate">{item.label}</span>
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
            Bagan lengkap semua nomor, termasuk bye dan peserta yang menunggu lawan. Undian dan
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
                <h1 className="font-display text-xl font-bold uppercase leading-none text-ink">
                  {activeEvent.name}
                </h1>
              </div>
              <p className="mt-1 text-[10.5px] text-slate-500">
                {activeEvent.ageGroup ?? 'Semua usia'}
                {activeEvent.weightClass ? ` • ${activeEvent.weightClass}` : ''} •{' '}
                {activeEvent.bracketSize ?? '—'} slot
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <ReadonlyStat label="Peserta" value={participantCount(eventMatches)} />
              <ReadonlyStat label="Berjalan" value={liveCount} tone="text-red-600" />
              <ReadonlyStat
                label="Selesai"
                value={`${doneCount}/${playable.length}`}
                tone="text-emerald-700"
              />
            </div>
          </div>

          <div className="op-card mt-3 p-3">
            <BracketBoard matches={eventMatches} />
          </div>

          <p className="mt-2 hidden items-center gap-1.5 text-[10px] text-slate-400 md:flex">
            <MoveHorizontal className="size-3.5 shrink-0" />
            Geser bagan ke samping untuk melihat babak berikutnya bila belum muat di layar.
          </p>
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
