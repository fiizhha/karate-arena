import clsx from 'clsx';
import type { MedalRow } from '../lib/types';

function rankClass(index: number): string {
  if (index === 0) return 'border-gold-line bg-gold-soft text-gold-ink';
  if (index === 1) return 'border-line-strong bg-surface-3 text-muted-strong';
  if (index === 2) return 'border-line bg-surface-2 text-gold-ink';
  return 'border-line bg-surface-2 text-muted';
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
      <table className="w-full text-left text-[12.5px] tnum">
        <thead>
          <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            <th className="w-10 px-2 py-2.5 sm:w-auto sm:px-4">#</th>
            <th className="px-1.5 py-2.5 sm:px-2">Kontingen</th>
            <th className="px-1.5 py-2.5 text-center text-gold-ink sm:px-2">E</th>
            <th className="px-1.5 py-2.5 text-center sm:px-2">P</th>
            <th className="px-2 py-2.5 text-center sm:px-4">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={row.contingentId ?? row.contingent}
              className={clsx(
                'border-b border-line/70 last:border-0',
                index < 3 && 'bg-surface-2',
              )}
            >
              <td className="px-2 py-2.5 sm:px-4">
                <span
                  className={clsx(
                    'grid size-7 place-items-center rounded-[8px] border text-[12px] font-bold',
                    rankClass(index),
                  )}
                >
                  {index + 1}
                </span>
              </td>
              <td className="break-words px-1.5 py-2.5 font-semibold leading-snug text-fg sm:px-2">
                {row.contingent}
              </td>
              <td className="px-1.5 py-2.5 text-center font-bold text-gold-ink sm:px-2">
                {row.gold}
              </td>
              <td className="px-1.5 py-2.5 text-center text-muted-strong sm:px-2">
                {row.silver}
              </td>
              <td className="px-2 py-2.5 text-center font-bold text-fg sm:px-4">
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
            'flex items-center gap-3 rounded-[10px] px-2.5 py-2',
            index < 3 && 'bg-surface-2',
          )}
        >
          <span
            className={clsx(
              'grid size-7 shrink-0 place-items-center rounded-[8px] border text-[12px] font-bold',
              rankClass(index),
            )}
          >
            {index + 1}
          </span>
          <span className="min-w-0 flex-1 break-words text-[12.5px] font-semibold leading-snug text-fg">
            {row.contingent}
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-semibold tnum">
            <span className="text-gold-ink">{row.gold} emas</span>
            <span className="text-faint" aria-hidden="true">
              ·
            </span>
            <span className="text-muted">{row.silver} perak</span>
          </span>
        </div>
      ))}
    </div>
  );
}

export const FESTIVAL_STANDINGS_NOTE =
  'Medali festival dihitung terpisah dan tidak masuk klasemen utama.';
