import clsx from 'clsx';
import { Medal as MedalIcon } from 'lucide-react';
import type { MatchRow } from '../lib/types';
import { Badge } from './ui';

function statusLabel(match: MatchRow): { label: string; className: string } {
  if (match.status === 'live') return { label: 'Live', className: 'text-aka-ink' };
  if (match.status === 'completed') return { label: 'Selesai', className: 'text-jade-ink' };
  if (match.a && match.b) return { label: 'Siap', className: 'text-ao-ink' };
  return { label: 'Menunggu', className: 'text-muted' };
}

function MatchMedalNote({ medal }: { medal: 'gold' | 'silver' }) {
  return (
    <span
      title="Catatan medali pertandingan ini"
      className={clsx(
        'inline-flex shrink-0 items-center gap-1 rounded-[5px] border px-1.5 py-0.5 text-[11px] font-semibold uppercase leading-none tracking-[0.05em]',
        medal === 'gold'
          ? 'border-gold-line bg-gold-soft text-gold-ink'
          : 'border-line bg-surface-2 text-muted-strong',
      )}
    >
      <MedalIcon className="size-3" aria-hidden="true" />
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
        'flex min-w-0 flex-col border-l-[3px] px-3 py-3',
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
      <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span
          className={clsx(
            'text-[11px] font-bold uppercase tracking-[0.12em]',
            isAka ? 'text-aka-text' : 'text-ao-text',
          )}
        >
          {isAka ? 'Aka' : 'Ao'}
        </span>
        {live || isWinner || isLoser ? (
          <span className="flex shrink-0 flex-wrap items-center gap-1.5">
            {live ? (
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-aka-ink">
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
                'grid h-6 min-w-6 place-items-center rounded-[4px] border px-1.5 text-[12px] font-bold leading-none tabular-nums',
                live && 'border-aka bg-aka text-white',
                !live && isWinner && 'border-jade bg-jade text-white',
                !live && isLoser && 'border-bracket-line bg-bracket-label text-muted-strong',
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
              'mt-1.5 block break-words text-[13px] leading-snug text-fg [overflow-wrap:anywhere]',
              isWinner ? 'font-bold' : 'font-semibold',
            )}
          >
            {entry.name}
          </span>
          <span className="mt-0.5 block break-words text-[11px] uppercase leading-snug tracking-[0.04em] text-muted [overflow-wrap:anywhere]">
            {entry.contingent}
          </span>
        </>
      ) : (
        <>
          <span className="mt-1.5 block text-[13px] font-medium italic leading-snug text-muted">
            Menunggu
          </span>
          <span className="mt-0.5 block text-[11px] uppercase leading-snug tracking-[0.04em] text-muted">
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
      <span className="flex items-center justify-between gap-2 border-b border-bracket-line bg-bracket-header px-3 py-2 md:flex-col md:justify-center md:gap-1 md:border-b-0 md:border-r md:px-2 md:py-2">
        <span className="font-display text-[20px] font-semibold leading-none text-fg tnum">
          {match.matchNo}
        </span>
        <span
          className={clsx(
            'inline-flex items-center gap-1 text-[11px] font-semibold uppercase leading-none tracking-[0.08em]',
            status.className,
          )}
        >
          {live ? <span className="size-1.5 rounded-full bg-aka" aria-hidden="true" /> : null}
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
      'cursor-pointer transition-[filter] duration-150 hover:brightness-[0.985] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-aka',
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
    'px-2.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted';

  return (
    <div className={clsx('min-w-0 space-y-3', className)}>
      <section className="min-w-0 overflow-hidden rounded-[7px] border border-bracket-line bg-bracket-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bracket-line bg-bracket-header px-3.5 py-3">
          <h3 className="font-display text-[21px] font-semibold uppercase leading-none text-fg">
            Pasangan pertandingan
          </h3>
          <Badge tone="neutral" className="shrink-0 whitespace-nowrap">
            {pairs.length} pertandingan
          </Badge>
        </div>
        <div className="grid grid-cols-2 border-b border-bracket-line bg-bracket-header/70 md:grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)]">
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
          <p className="px-3 py-8 text-center text-[13px] text-muted">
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

      <div className="border-t border-bracket-line bg-bracket-panel px-3.5 py-3">
        <p className="max-w-[64ch] text-[12px] leading-relaxed text-muted">
          Satu babak pasangan: setiap atlet bertanding sekali. Bila jumlah peserta ganjil, baris
          terakhir berisi atlet bye dan sisi kosong menunggu pemenang pertandingan pertama (M1).
          Skor langsung tampil di sisi AKA/AO saat pertandingan dimulai. Catatan medali tiap
          pertandingan: pemenang = emas, yang kalah = perak. Medali akhir seluruh peserta dihitung
          setelah semua pertandingan selesai.
        </p>
      </div>
    </div>
  );
}
