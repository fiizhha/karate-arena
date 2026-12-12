import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Flag, Minus, Plus, Scale, Sparkles } from 'lucide-react';
import type { KataState, Side } from '@karate/core';
import type { OperatorMatch } from '../lib/pack';
import { SectionLabel } from './ui';

interface KataControlProps {
  match: OperatorMatch;
  state: KataState;
  onJudgeScore: (side: Side, index: number, technical: number, athletic: number) => void;
  onVotes: (side: Side, votes: number) => void;
  onMode: (mode: 'wkf' | 'flag') => void;
  onJudges: (count: number) => void;
  onWinner: (winner: Side | 'draw') => void;
}

function ScoreField({ value, onCommit }: { value: number; onCommit: (value: number) => void }) {
  const [text, setText] = useState(value > 0 ? String(value) : '');

  useEffect(() => {
    setText(value > 0 ? String(value) : '');
  }, [value]);

  const commit = () => {
    const parsed = Number.parseFloat(text.replace(',', '.'));
    const clean = Number.isFinite(parsed)
      ? Math.max(0, Math.min(10, Math.round(parsed * 10) / 10))
      : 0;
    setText(clean > 0 ? String(clean) : '');
    onCommit(clean);
  };

  return (
    <input
      inputMode="decimal"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
      }}
      placeholder="0.0"
      aria-label="Nilai juri"
      className="h-8 w-full rounded-md border border-white/10 bg-white/[0.05] px-1 text-center text-[12px] font-semibold tabular-nums text-white placeholder:text-white/25 focus:border-blue-400/60 focus:outline-none focus:ring-1 focus:ring-blue-400/20"
    />
  );
}

function KataSideCard({
  side,
  match,
  state,
  onJudgeScore,
  onVotes,
}: {
  side: Side;
  match: OperatorMatch;
  state: KataState;
  onJudgeScore: (side: Side, index: number, technical: number, athletic: number) => void;
  onVotes: (side: Side, votes: number) => void;
}) {
  const isAka = side === 'aka';
  const athlete = isAka ? match.a : match.b;
  const data = isAka ? state.aka : state.ao;
  const won = state.winner === side;
  const judges = Array.from({ length: state.judgesCount }, (_, index) => data.scores[index]);

  return (
    <section
      className={clsx(
        'relative overflow-hidden rounded-2xl border p-4',
        isAka
          ? 'border-red-400/25 bg-[linear-gradient(160deg,rgba(220,38,38,0.16),rgba(13,21,38,0.9)_58%)]'
          : 'border-blue-400/25 bg-[linear-gradient(160deg,rgba(37,99,235,0.16),rgba(13,21,38,0.9)_58%)]',
        won && 'ring-2 ring-amber-300/70',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span
            className={clsx(
              'inline-flex rounded-full px-2 py-0.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] ring-1',
              isAka
                ? 'bg-red-500/15 text-red-300 ring-red-400/30'
                : 'bg-blue-500/15 text-blue-300 ring-blue-400/30',
            )}
          >
            {isAka ? 'AKA' : 'AO'}
          </span>
          <p className="mt-1.5 truncate font-display text-xl font-bold uppercase leading-tight text-white">
            {athlete?.name ?? 'Menunggu'}
          </p>
          <p className="truncate text-[10px] uppercase tracking-[0.12em] text-white/40">
            {athlete?.contingent ?? 'Peserta belum ditentukan'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/35">
            {state.mode === 'flag' ? 'Bendera' : 'Total'}
          </p>
          <p
            className={clsx(
              'font-display text-[2.8rem] font-bold leading-none tabular-nums',
              isAka ? 'text-red-400' : 'text-blue-400',
            )}
          >
            {state.mode === 'flag' ? data.votes : data.total.toFixed(2)}
          </p>
          {won ? (
            <span className="mt-1 inline-flex rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-amber-950">
              Menang
            </span>
          ) : null}
        </div>
      </div>

      {state.mode === 'wkf' ? (
        <div className="mt-3">
          <div className="grid grid-cols-[34px_1fr_1fr] items-center gap-1.5 px-0.5 pb-1">
            <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-white/35">Juri</span>
            <span className="text-center text-[9px] font-bold uppercase tracking-[0.1em] text-white/35">
              Teknik
            </span>
            <span className="text-center text-[9px] font-bold uppercase tracking-[0.1em] text-white/35">
              Atletik
            </span>
          </div>
          <div className="space-y-1">
            {judges.map((judge, index) => (
              <div key={index} className="grid grid-cols-[34px_1fr_1fr] items-center gap-1.5">
                <span className="font-display text-[11px] font-bold text-white/50">J{index + 1}</span>
                <ScoreField
                  value={judge?.technical ?? 0}
                  onCommit={(value) =>
                    onJudgeScore(side, index, value, judge?.athletic ?? 0)
                  }
                />
                <ScoreField
                  value={judge?.athletic ?? 0}
                  onCommit={(value) =>
                    onJudgeScore(side, index, judge?.technical ?? 0, value)
                  }
                />
              </div>
            ))}
          </div>
          <p className="mt-2 flex items-start gap-1 text-[9px] leading-relaxed text-white/35">
            <Scale className="mt-0.5 size-2.5 shrink-0" />
            Nilai akhir = rata-rata teknik (70%) + atletik (30%), trimming nilai teratas dan
            terbawah.
          </p>
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center justify-between">
            <div>
              <SectionLabel>Suara juri</SectionLabel>
              <p className="mt-0.5 text-[10px] text-white/35">
                Maksimal {state.judgesCount} bendera
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onVotes(side, Math.max(0, data.votes - 1))}
                disabled={data.votes <= 0}
                className="grid size-9 place-items-center rounded-lg border border-white/10 bg-white/[0.05] text-white/60 transition hover:border-white/25 hover:text-white disabled:opacity-40"
                aria-label="Kurangi suara"
              >
                <Minus className="size-4" />
              </button>
              <span
                className={clsx(
                  'grid size-12 place-items-center rounded-xl font-display text-2xl font-bold tabular-nums text-white',
                  isAka ? 'bg-red-600' : 'bg-blue-600',
                )}
              >
                {data.votes}
              </span>
              <button
                type="button"
                onClick={() => onVotes(side, Math.min(state.judgesCount, data.votes + 1))}
                disabled={data.votes >= state.judgesCount}
                className="grid size-9 place-items-center rounded-lg border border-white/10 bg-white/[0.05] text-white/60 transition hover:border-white/25 hover:text-white disabled:opacity-40"
                aria-label="Tambah suara"
              >
                <Plus className="size-4" />
              </button>
            </div>
          </div>
          <div className="mt-3 flex gap-1.5">
            {Array.from({ length: state.judgesCount }, (_, index) => (
              <span
                key={index}
                className={clsx(
                  'flex h-6 flex-1 items-center justify-center rounded-md ring-1',
                  index < data.votes
                    ? isAka
                      ? 'bg-red-600 text-white ring-red-600'
                      : 'bg-blue-600 text-white ring-blue-600'
                    : 'bg-white/[0.04] text-white/20 ring-white/10',
                )}
              >
                <Flag className="size-3" />
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function KataControl({
  match,
  state,
  onJudgeScore,
  onVotes,
  onMode,
  onJudges,
  onWinner,
}: KataControlProps) {
  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
        <div className="flex items-center gap-2">
          <SectionLabel>Mode penilaian</SectionLabel>
          <div className="flex rounded-lg bg-white/[0.05] p-0.5">
            {(
              [
                ['wkf', 'WKF'],
                ['flag', 'Bendera'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => onMode(value)}
                disabled={state.status === 'ended'}
                className={clsx(
                  'rounded-md px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] transition disabled:opacity-40',
                  state.mode === value
                    ? 'bg-white/10 text-white shadow-sm ring-1 ring-white/10'
                    : 'text-white/45 hover:text-white',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-white/40">
          Juri
          <select
            value={state.judgesCount}
            onChange={(event) => onJudges(Number(event.target.value))}
            disabled={state.status === 'ended'}
            className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 text-[11px] font-semibold text-white focus:border-blue-400/60 focus:outline-none disabled:opacity-40"
          >
            {[1, 3, 5, 7].map((count) => (
              <option key={count} value={count} className="bg-[#0d1526]">
                {count}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <KataSideCard
          side="aka"
          match={match}
          state={state}
          onJudgeScore={onJudgeScore}
          onVotes={onVotes}
        />
        <KataSideCard
          side="ao"
          match={match}
          state={state}
          onJudgeScore={onJudgeScore}
          onVotes={onVotes}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-amber-400" />
          <div>
            <SectionLabel>Pemenang</SectionLabel>
            <p className="text-[11px] text-white/40">
              {state.manualWinner
                ? 'Dipilih manual oleh operator'
                : state.winner === 'aka' || state.winner === 'ao'
                  ? `Otomatis: ${state.winner === 'aka' ? match.a?.name ?? 'AKA' : match.b?.name ?? 'AO'}`
                  : state.mode === 'flag'
                    ? 'Perolehan bendera imbang — pilih pemenang'
                    : 'Nilai masih imbang — lengkapi penilaian juri'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['aka', match.a?.name ?? 'AKA'],
              ['draw', 'Seri'],
              ['ao', match.b?.name ?? 'AO'],
            ] as Array<[Side | 'draw', string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => onWinner(value)}
              className={clsx(
                'max-w-[170px] truncate rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition',
                state.winner === value
                  ? value === 'aka'
                    ? 'border-red-500 bg-red-600 text-white'
                    : value === 'ao'
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-white/40 bg-white/15 text-white'
                  : 'border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white',
              )}
            >
              {value === 'aka' ? `AKA · ${label}` : value === 'ao' ? `AO · ${label}` : label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
