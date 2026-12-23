import clsx from 'clsx';
import type { MedalRow } from '../lib/types';

function rankClass(index: number): string {
  if (index === 0) return 'bg-amber-100 text-amber-800';
  if (index === 1) return 'bg-slate-200 text-slate-700';
  if (index === 2) return 'bg-orange-100 text-orange-800';
  return 'bg-slate-100 text-slate-500';
}

/**
 * Full festival standings table. Festival medals only produce gold and silver,
 * so the table omits the bronze column and is meant to sit in its own card,
 * separate from the main contingent medal table.
 */
export function FestivalMedalTable({
  rows,
  className,
}: {
  rows: MedalRow[];
  className?: string;
}) {
  return (
    <div className={clsx('min-w-0', className)}>
      <table className="w-full text-left text-[12px]">
        <thead>
          <tr className="border-b border-line text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500 sm:text-[12px] sm:tracking-[0.14em]">
            <th className="w-10 px-2 py-2.5 sm:w-auto sm:px-4">#</th>
            <th className="px-1.5 py-2.5 sm:px-2">Kontingen</th>
            <th className="px-1.5 py-2.5 text-center text-gold sm:px-2">E</th>
            <th className="px-1.5 py-2.5 text-center sm:px-2">P</th>
            <th className="px-2 py-2.5 text-center sm:px-4">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={row.contingentId ?? row.contingent}
              className={clsx(
                'border-b border-line/60 last:border-0',
                index < 3 && 'bg-paper-soft',
              )}
            >
              <td className="px-2 py-2.5 sm:px-4">
                <span
                  className={clsx(
                    'grid size-6 place-items-center rounded-sm text-[12px] font-bold',
                    rankClass(index),
                  )}
                >
                  {index + 1}
                </span>
              </td>
              <td className="break-words px-1.5 py-2.5 font-semibold leading-snug text-ink sm:px-2">
                {row.contingent}
              </td>
              <td className="px-1.5 py-2.5 text-center font-bold text-gold sm:px-2">
                {row.gold}
              </td>
              <td className="px-1.5 py-2.5 text-center text-slate-600 sm:px-2">
                {row.silver}
              </td>
              <td className="px-2 py-2.5 text-center font-bold text-ink sm:px-4">
                {row.total}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Compact festival standings list used in sidebars and summary cards.
 */
export function FestivalMedalList({
  rows,
  limit = 8,
  className,
}: {
  rows: MedalRow[];
  limit?: number;
  className?: string;
}) {
  return (
    <div className={clsx('space-y-1', className)}>
      {rows.slice(0, limit).map((row, index) => (
        <div
          key={row.contingentId ?? row.contingent}
          className={clsx(
            'flex items-center gap-3 rounded-xl px-2.5 py-2',
            index < 3 ? 'bg-paper-soft' : '',
          )}
        >
          <span
            className={clsx(
              'grid size-6 shrink-0 place-items-center rounded-sm text-[12px] font-bold',
              rankClass(index),
            )}
          >
            {index + 1}
          </span>
          <span className="min-w-0 flex-1 break-words text-[11.5px] font-semibold leading-snug text-ink">
            {row.contingent}
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[10.5px] font-bold">
            <span className="text-gold">{row.gold} emas</span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-500">{row.silver} perak</span>
          </span>
        </div>
      ))}
    </div>
  );
}

export const FESTIVAL_STANDINGS_NOTE =
  'Medali festival dihitung terpisah dan tidak masuk klasemen utama.';
