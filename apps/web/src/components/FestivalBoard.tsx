import clsx from 'clsx';
import { Medal as MedalIcon } from 'lucide-react';
import type { MatchRow } from '../lib/types';
import { Badge } from './ui';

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
  entry: MatchRow['a'];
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
            {live ? (
              <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-rose-600">
                Skor
              </span>
            ) : null}
            <span
              aria-label={
                live
                  ? `Skor ${isAka ? 'Aka' : 'Ao'} ${score ?? 0}`
                  : isAka
                    ? `Skor Aka ${score ?? '–'}`
                    : `Skor Ao ${score ?? '–'}`
              }
              className={clsx(
                'grid h-5 min-w-5 place-items-center rounded-md px-1 text-[11px] font-bold tabular-nums',
                live && 'bg-rose-600 text-white',
                !live && isWinner && 'bg-emerald-600 text-white',
                !live && isLoser && 'bg-bracket-label text-slate-600 ring-1 ring-bracket-line',
              )}
            >
              {live ? score ?? 0 : score ?? '–'}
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
        <span className="font-display text-[18px] font-bold leading-none text-ink">
          {match.matchNo}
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
 * Festival draw board: one round of pairs sorted by match number. Only the
 * pair table is shown; participant details are listed in the event page and
 * spreadsheet export. The "No Urut" label appears once in the column header,
 * not on every row. Live matches show the running score on both sides, and
 * completed matches show the per-match medal note (winner = gold, loser =
 * silver); final medals are listed separately after every match ends.
 */
export function FestivalBoard({
  matches,
  onMatchClick,
  className,
}: {
  matches: MatchRow[];
  onMatchClick?: (match: MatchRow) => void;
  className?: string;
}) {
  const pairs = matches
    .filter((match) => !match.isBronze)
    .sort((a, b) => a.matchNo - b.matchNo || a.round - b.round || a.index - b.index);

  const headerCell =
    'px-3 py-2 text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-500';

  return (
    <div className={clsx('min-w-0 space-y-3', className)}>
      <section className="min-w-0 overflow-hidden rounded-2xl border border-bracket-line bg-bracket-card">
        <div className="flex items-center justify-between gap-2 border-b border-bracket-line bg-bracket-header px-3 py-2">
          <p className="eyebrow">Pasangan pertandingan</p>
          <Badge tone="neutral" className="shrink-0 whitespace-nowrap">
            {pairs.length} pertandingan
          </Badge>
        </div>
        <div className="grid grid-cols-2 border-b border-bracket-line bg-bracket-header/60 md:grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)]">
          <span className={clsx(headerCell, 'text-left md:text-center')}>No Urut</span>
          <span className={clsx(headerCell, 'text-right md:hidden')}>Status</span>
          <span className={clsx(headerCell, 'hidden border-l-[3px] border-aka/50 md:block')}>
            Aka
          </span>
          <span className={clsx(headerCell, 'hidden border-l-[3px] border-ao/50 md:block')}>
            Ao
          </span>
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

      <p className="rounded-xl border border-bracket-line bg-bracket-panel px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
        Satu babak pasangan: setiap atlet bertanding sekali. Bila jumlah peserta ganjil, baris
        terakhir berisi atlet bye dan sisi kosong menunggu pemenang pertandingan pertama (M1).
        Skor langsung tampil di sisi AKA/AO saat pertandingan dimulai. Catatan medali tiap
        pertandingan: pemenang = emas, yang kalah = perak. Medali akhir seluruh peserta dihitung
        setelah semua pertandingan selesai.
      </p>
    </div>
  );
}
