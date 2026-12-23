import clsx from 'clsx';
import { Medal as MedalIcon } from 'lucide-react';
import type { AthleteRef, MatchRow } from '../lib/types';
import { Badge } from './ui';

function fallbackParticipants(matches: MatchRow[]): AthleteRef[] {
  const seen = new Map<string, AthleteRef>();
  for (const match of [...matches].sort((a, b) => a.matchNo - b.matchNo)) {
    for (const entry of [match.a, match.b]) {
      if (entry && !seen.has(entry.entryId)) seen.set(entry.entryId, entry);
    }
  }
  return [...seen.values()];
}

function statusLabel(match: MatchRow): { label: string; className: string } {
  if (match.status === 'live') return { label: 'Live', className: 'text-rose-600' };
  if (match.status === 'completed') return { label: 'Selesai', className: 'text-emerald-700' };
  if (match.a && match.b) return { label: 'Siap', className: 'text-ao' };
  return { label: 'Menunggu', className: 'text-slate-500' };
}

function MatchMedalNote({ medal }: { medal: 'gold' | 'silver' }) {
  return (
    <span
      title="Catatan medali pertandingan ini"
      className={clsx(
        'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] ring-1 ring-inset',
        medal === 'gold'
          ? 'bg-amber-100 text-amber-800 ring-amber-200'
          : 'bg-slate-100 text-slate-600 ring-slate-200',
      )}
    >
      <MedalIcon className="size-2.5" aria-hidden="true" />
      {medal === 'gold' ? 'Emas' : 'Perak'}
    </span>
  );
}

function FestivalSide({
  side,
  entry,
  score,
  isWinner,
  isLoser,
  live,
}: {
  side: 'aka' | 'ao';
  entry: AthleteRef | null;
  score: number | null;
  isWinner: boolean;
  isLoser: boolean;
  live: boolean;
}) {
  const isAka = side === 'aka';
  return (
    <span
      className={clsx(
        'flex min-w-0 flex-col border-l-[3px] px-3 py-2.5',
        isAka ? 'border-aka' : 'border-ao',
        isWinner
          ? isAka
            ? 'bracket-row-aka-win'
            : 'bracket-row-ao-win'
          : isAka
            ? 'bracket-row-aka'
            : 'bracket-row-ao',
      )}
    >
      <span className="flex min-w-0 items-center justify-between gap-2">
        <span
          className={clsx(
            'text-[9.5px] font-bold uppercase tracking-[0.14em]',
            isAka ? 'text-aka' : 'text-ao',
          )}
        >
          {isAka ? 'Aka' : 'Ao'}
        </span>
        {live || isWinner || isLoser ? (
          <span className="flex shrink-0 items-center gap-1.5">
            <span
              className={clsx(
                'grid h-5 min-w-5 place-items-center rounded-md px-1 text-[11px] font-bold tabular-nums',
                live && 'bg-rose-600 text-white',
                !live && isWinner && 'bg-emerald-600 text-white',
                !live && isLoser && 'bg-bracket-label text-slate-600 ring-1 ring-bracket-line',
              )}
            >
              {score ?? '–'}
            </span>
            {isWinner ? <MatchMedalNote medal="gold" /> : null}
            {isLoser ? <MatchMedalNote medal="silver" /> : null}
          </span>
        ) : null}
      </span>
      {entry ? (
        <>
          <span
            className={clsx(
              'mt-1 block break-words text-[12.5px] leading-snug [overflow-wrap:anywhere]',
              isWinner ? 'font-bold text-ink' : 'font-semibold text-ink',
            )}
          >
            {entry.name}
          </span>
          <span className="mt-0.5 block break-words text-[10.5px] uppercase leading-snug tracking-wide text-slate-500 [overflow-wrap:anywhere]">
            {entry.contingent}
          </span>
        </>
      ) : (
        <>
          <span className="mt-1 block text-[12.5px] font-medium italic leading-snug text-slate-500">
            Menunggu
          </span>
          <span className="mt-0.5 block text-[10.5px] uppercase leading-snug tracking-wide text-slate-500">
            belum ditentukan
          </span>
        </>
      )}
    </span>
  );
}

function PairRow({
  match,
  onMatchClick,
}: {
  match: MatchRow;
  onMatchClick?: (match: MatchRow) => void;
}) {
  const live = match.status === 'live';
  const done = match.status === 'completed';
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  const status = statusLabel(match);
  const clickable = Boolean(onMatchClick);
  const cells = (
    <>
      <span className="flex items-center justify-between gap-2 border-b border-bracket-line bg-bracket-header/70 px-3 py-1.5 md:flex-col md:justify-center md:gap-0.5 md:border-b-0 md:border-r md:px-2 md:py-2">
        <span className="flex items-baseline gap-1.5">
          <span className="font-display text-[18px] font-bold leading-none text-ink">
            {match.matchNo}
          </span>
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-slate-400">
            No urut
          </span>
        </span>
        <span
          className={clsx(
            'inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.1em]',
            status.className,
          )}
        >
          {live ? <span className="size-1.5 rounded-full bg-rose-500" aria-hidden="true" /> : null}
          {status.label}
        </span>
      </span>
      <FestivalSide
        side="aka"
        entry={match.a}
        score={match.scoreA}
        isWinner={done && akaWins}
        isLoser={done && !akaWins && Boolean(match.b)}
        live={live}
      />
      <span className="block border-t border-bracket-line md:border-t-0">
        <FestivalSide
          side="ao"
          entry={match.b}
          score={match.scoreB}
          isWinner={done && aoWins}
          isLoser={done && !aoWins && Boolean(match.a)}
          live={live}
        />
      </span>
    </>
  );

  const rowClass = clsx(
    'grid w-full grid-cols-1 text-left md:grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)]',
    clickable &&
      'cursor-pointer transition hover:brightness-[0.985] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-aka',
  );

  if (!clickable) {
    return <div className={rowClass}>{cells}</div>;
  }
  return (
    <button
      type="button"
      onClick={() => onMatchClick?.(match)}
      className={rowClass}
      aria-label={`Pertandingan ${match.matchNo}: ${match.a?.name ?? 'Menunggu'} melawan ${
        match.b?.name ?? 'Menunggu'
      }`}
    >
      {cells}
    </button>
  );
}

/**
 * Festival draw board: two tables side by side on wide screens (participants
 * on the left, pairs on the right) that stack on phones without horizontal
 * scrolling. Completed matches show the per-match medal note (winner = gold,
 * loser = silver); final medals are listed separately after every match ends.
 */
export function FestivalBoard({
  matches,
  participants,
  onMatchClick,
  className,
  dense = false,
}: {
  matches: MatchRow[];
  participants?: AthleteRef[];
  onMatchClick?: (match: MatchRow) => void;
  className?: string;
  dense?: boolean;
}) {
  const pairs = matches
    .filter((match) => !match.isBronze)
    .sort((a, b) => a.matchNo - b.matchNo || a.round - b.round || a.index - b.index);
  const people =
    participants && participants.length > 0 ? participants : fallbackParticipants(pairs);

  const headerCell =
    'px-3 py-2 text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-500';

  return (
    <div className={clsx('min-w-0 space-y-3', className)}>
      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-bracket-line bg-bracket-card">
          <div className="flex items-center justify-between gap-2 border-b border-bracket-line bg-bracket-header px-3 py-2">
            <p className="eyebrow">Peserta</p>
            <Badge tone="neutral" className="shrink-0 whitespace-nowrap">
              {people.length} atlet
            </Badge>
          </div>
          <div className="hidden grid-cols-[44px_minmax(0,1fr)_minmax(0,1.05fr)] border-b border-bracket-line bg-bracket-header/60 md:grid">
            <span className={clsx(headerCell, 'text-center')}>No</span>
            <span className={headerCell}>Nama Atlet</span>
            <span className={headerCell}>Kontingen</span>
          </div>
          {people.length === 0 ? (
            <p className="px-3 py-6 text-center text-[11.5px] text-slate-500">
              Belum ada peserta.
            </p>
          ) : (
            <ol className="divide-y divide-bracket-line/70">
              {people.map((entry, index) => (
                <li
                  key={entry.entryId}
                  className="grid grid-cols-[36px_minmax(0,1fr)] items-start gap-x-1 px-1 py-2 md:grid-cols-[44px_minmax(0,1fr)_minmax(0,1.05fr)] md:items-center md:gap-x-0 md:px-0"
                >
                  <span className="pt-0.5 text-center text-[11.5px] font-bold tabular-nums text-slate-500 md:pt-0">
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={clsx(
                        'block break-words leading-snug text-ink [overflow-wrap:anywhere]',
                        dense ? 'text-[12px] font-semibold' : 'text-[12.5px] font-semibold',
                      )}
                    >
                      {entry.name}
                    </span>
                    <span className="mt-0.5 block break-words text-[10.5px] uppercase leading-snug tracking-wide text-slate-500 [overflow-wrap:anywhere] md:hidden">
                      {entry.contingent || 'Tanpa kontingen'}
                    </span>
                  </span>
                  <span className="hidden min-w-0 break-words px-3 text-[11.5px] leading-snug text-slate-600 [overflow-wrap:anywhere] md:block">
                    {entry.contingent || 'Tanpa kontingen'}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="min-w-0 overflow-hidden rounded-2xl border border-bracket-line bg-bracket-card">
          <div className="flex items-center justify-between gap-2 border-b border-bracket-line bg-bracket-header px-3 py-2">
            <p className="eyebrow">Pasangan pertandingan</p>
            <Badge tone="neutral" className="shrink-0 whitespace-nowrap">
              {pairs.length} pertandingan
            </Badge>
          </div>
          <div className="hidden grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)] border-b border-bracket-line bg-bracket-header/60 md:grid">
            <span className={clsx(headerCell, 'text-center')}>No Urut</span>
            <span className={clsx(headerCell, 'border-l-[3px] border-aka/50')}>Aka</span>
            <span className={clsx(headerCell, 'border-l-[3px] border-ao/50')}>Ao</span>
          </div>
          {pairs.length === 0 ? (
            <p className="px-3 py-6 text-center text-[11.5px] text-slate-500">
              Belum ada pasangan pertandingan.
            </p>
          ) : (
            <div className="divide-y divide-bracket-line">
              {pairs.map((match) => (
                <PairRow key={match.id} match={match} onMatchClick={onMatchClick} />
              ))}
            </div>
          )}
        </section>
      </div>

      <p className="rounded-xl border border-bracket-line bg-bracket-panel px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
        Satu babak pasangan: setiap atlet bertanding sekali. Bila jumlah peserta ganjil, baris
        terakhir berisi atlet bye dan sisi kosong menunggu pemenang pertandingan pertama (M1).
        Catatan medali tiap pertandingan: pemenang = emas, yang kalah = perak. Medali akhir seluruh
        peserta dihitung setelah semua pertandingan selesai.
      </p>
    </div>
  );
}
