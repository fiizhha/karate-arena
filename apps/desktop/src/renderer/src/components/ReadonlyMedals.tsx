import clsx from 'clsx';
import { Medal } from 'lucide-react';
import { useMemo } from 'react';
import type { DevicePack } from '../lib/pack';
import { DisciplinePill, SectionLabel } from './ui';

const MEDAL_STYLES: Record<string, { label: string; className: string }> = {
  gold: {
    label: 'Emas',
    className: 'bg-amber-50 text-amber-700 ring-amber-200',
  },
  silver: {
    label: 'Perak',
    className: 'bg-slate-100 text-slate-600 ring-line',
  },
  bronze: {
    label: 'Perunggu',
    className: 'bg-orange-50 text-orange-700 ring-orange-200',
  },
};

export function ReadonlyMedals({ pack }: { pack: DevicePack | null }) {
  const groups = useMemo(() => {
    if (!pack) return [];
    const events = [...pack.events].sort(
      (left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
    );
    return events.flatMap((event) => {
      const results = pack.drawsByEvent[event.id]?.results ?? [];
      if (results.length === 0) return [];
      const entries = new Map(
        (pack.entriesByEvent[event.id] ?? []).map((entry) => [entry.entryId, entry]),
      );
      const rows = [...results]
        .sort((left, right) => left.rank - right.rank)
        .map((result) => ({
          key: `${result.entryId}:${result.rank}`,
          rank: result.rank,
          medal: result.medal,
          name: entries.get(result.entryId)?.name ?? 'Peserta',
          contingent: entries.get(result.entryId)?.contingent ?? '',
        }));
      return [{ event, rows }];
    });
  }, [pack]);

  return (
    <div className="mx-auto w-full max-w-[1200px] px-5 py-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <SectionLabel>Perolehan medali</SectionLabel>
          <p className="mt-1.5 text-[11.5px] text-slate-500">
            Ringkasan juara tiap nomor berdasarkan hasil yang sudah tercatat. Koreksi hasil hanya
            dapat dilakukan di web.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-semibold text-slate-500 ring-1 ring-line">
          <Medal className="size-3 text-gold" />
          {groups.length} nomor selesai
        </span>
      </div>

      {groups.length === 0 ? (
        <div className="op-card mt-3 px-6 py-12 text-center">
          <Medal className="mx-auto size-7 text-gold" />
          <p className="mt-2 text-sm font-semibold text-ink">Belum ada hasil medali</p>
          <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
            Medali akan tampil di sini setelah pertandingan final setiap nomor selesai.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 xl:grid-cols-2">
          {groups.map(({ event, rows }) => (
            <section key={event.id} className="op-card overflow-hidden">
              <div className="flex items-start gap-2 border-b border-line bg-paper-soft/60 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <DisciplinePill discipline={event.discipline as 'kata' | 'kumite'} />
                    <h2 className="min-w-0 font-display text-base font-bold uppercase leading-tight text-ink">
                      {event.name}
                    </h2>
                  </div>
                </div>
              </div>
              <div className="divide-y divide-line">
                {rows.map((row) => {
                  const style = row.medal ? MEDAL_STYLES[row.medal] : null;
                  return (
                    <div key={row.key} className="flex items-center gap-3 px-4 py-2.5">
                      <span
                        className={clsx(
                          'inline-flex w-[118px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] ring-1',
                          style?.className ?? 'bg-paper-soft text-slate-500 ring-line',
                        )}
                      >
                        {style?.label ?? `Peringkat ${row.rank}`}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-semibold text-ink" title={row.name}>
                          {row.name}
                        </p>
                        <p className="truncate text-[10px] uppercase tracking-[0.08em] text-slate-400">
                          {row.contingent || 'Tanpa kontingen'}
                        </p>
                      </div>
                      <span className="shrink-0 font-display text-base font-bold text-slate-500">
                        #{row.rank}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
