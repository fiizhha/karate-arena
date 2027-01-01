import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Flag, Minus, Plus, Scale, Settings2, Sparkles } from 'lucide-react';
import type { KataState, Side } from '@karate/core';
import type { OperatorMatch } from '../lib/pack';
import { SectionLabel } from './ui';

interface KataControlProps {
  match: OperatorMatch;
  state: KataState;
  onJudgeScore: (side: Side, index: number, technical: number, athletic: number) => void;
  onVotes: (side: Side, votes: number) => void;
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
      className="h-8 w-full rounded-md border border-line bg-white px-1 text-center text-[12px] font-semibold tabular-nums text-ink placeholder:text-slate-300 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
    />
  );
}

function hasKataJudging(state: KataState): boolean {
  if (state.mode === 'flag') return state.aka.votes + state.ao.votes > 0;
  return [state.aka, state.ao].some(
    (side) =>
      side.total > 0 ||
      side.scores.some((judge) => judge.technical > 0 || judge.athletic > 0),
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
  const judged = hasKataJudging(state);
  const judges = Array.from({ length: state.judgesCount }, (_, index) => data.scores[index]);

  return (
    <section
      className={clsx(
        'relative overflow-hidden rounded-xl border bg-white',
        isAka ? 'border-red-200' : 'border-blue-200',
        won && 'ring-2 ring-gold/70',
      )}
    >
      <div className={clsx('h-1', isAka ? 'bg-aka' : 'bg-ao')} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span
              className={clsx(
                'inline-flex rounded-md px-2 py-0.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] ring-1',
                isAka
                  ? 'bg-aka-soft text-red-700 ring-red-200'
                  : 'bg-ao-soft text-blue-700 ring-blue-200',
              )}
            >
              {isAka ? 'AKA' : 'AO'}
            </span>
            <p className="mt-1.5 truncate font-display text-xl font-bold uppercase leading-tight text-ink">
              {athlete?.name ?? 'Menunggu'}
            </p>
            <p className="truncate text-[10px] uppercase tracking-[0.12em] text-slate-500">
              {athlete?.contingent ?? 'Peserta belum ditentukan'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              {state.mode === 'flag' ? 'Bendera' : 'Total'}
            </p>
            <p
              className={clsx(
                'font-display text-[2.8rem] font-bold leading-none tabular-nums',
                isAka ? 'text-aka' : 'text-ao',
              )}
            >
              {state.mode === 'flag'
                ? judged
                  ? data.votes
                  : '–'
                : judged
                  ? data.total.toFixed(2)
                  : '–'}
            </p>
            {won ? (
              <span className="mt-1 inline-flex rounded-full bg-gold px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-white">
                Menang
              </span>
            ) : null}
          </div>
        </div>

        {state.mode === 'wkf' ? (
          <div className="mt-3">
            <div className="grid grid-cols-[34px_1fr_1fr] items-center gap-1.5 px-0.5 pb-1">
              <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-slate-400">
                Juri
              </span>
              <span className="text-center text-[9px] font-bold uppercase tracking-[0.1em] text-slate-400">
                Teknik
              </span>
              <span className="text-center text-[9px] font-bold uppercase tracking-[0.1em] text-slate-400">
                Atletik
              </span>
            </div>
            <div className="space-y-1">
              {judges.map((judge, index) => (
                <div key={index} className="grid grid-cols-[34px_1fr_1fr] items-center gap-1.5">
                  <span className="font-display text-[11px] font-bold text-slate-500">
                    J{index + 1}
                  </span>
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
            <p className="mt-2 flex items-start gap-1 text-[9px] leading-relaxed text-slate-500">
              <Scale className="mt-0.5 size-2.5 shrink-0" />
              Nilai akhir = rata-rata teknik (70%) + atletik (30%), trimming nilai teratas dan
              terbawah.
            </p>
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-line bg-paper-soft p-3">
            <div className="flex items-center justify-between">
              <div>
                <SectionLabel>Suara juri</SectionLabel>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Maksimal {state.judgesCount} bendera
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onVotes(side, Math.max(0, data.votes - 1))}
                  disabled={data.votes <= 0}
                  className="grid size-9 place-items-center rounded-lg border border-line bg-white text-slate-600 transition hover:border-slate-300 hover:text-ink disabled:opacity-40"
                  aria-label="Kurangi suara"
                >
                  <Minus className="size-4" />
                </button>
                <span
                  className={clsx(
                    'grid size-12 place-items-center rounded-lg font-display text-2xl font-bold tabular-nums text-white',
                    isAka ? 'bg-aka' : 'bg-ao',
                  )}
                >
                  {data.votes}
                </span>
                <button
                  type="button"
                  onClick={() => onVotes(side, Math.min(state.judgesCount, data.votes + 1))}
                  disabled={data.votes >= state.judgesCount}
                  className="grid size-9 place-items-center rounded-lg border border-line bg-white text-slate-600 transition hover:border-slate-300 hover:text-ink disabled:opacity-40"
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
                        ? 'bg-aka text-white ring-aka'
                        : 'bg-ao text-white ring-ao'
                      : 'bg-white text-slate-300 ring-line',
                  )}
                >
                  <Flag className="size-3" />
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function KataControl({
  match,
  state,
  onJudgeScore,
  onVotes,
  onJudges,
  onWinner,
}: KataControlProps) {
  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2">
        <div className="flex items-center gap-2">
          <SectionLabel>Mode penilaian</SectionLabel>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-paper-deep px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-ink ring-1 ring-line">
            <Settings2 className="size-3 text-slate-400" />
            {state.mode === 'flag' ? 'Bendera' : 'WKF'}
          </span>
          <span className="hidden text-[10px] text-slate-400 sm:inline">
            Diatur di pengaturan operator
          </span>
        </div>
        <label className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">
          Juri
          <select
            value={state.judgesCount}
            onChange={(event) => onJudges(Number(event.target.value))}
            disabled={state.status === 'ended'}
            className="rounded-lg border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink focus:border-ink focus:outline-none disabled:opacity-40"
          >
            {[1, 3, 5, 7].map((count) => (
              <option key={count} value={count}>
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

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-gold" />
          <div>
            <SectionLabel>Pemenang</SectionLabel>
            <p className="text-[11px] text-slate-500">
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
                    ? 'border-aka bg-aka text-white'
                    : value === 'ao'
                      ? 'border-ao bg-ao text-white'
                      : 'winner-neutral-active'
                  : 'border-line bg-white text-slate-600 hover:border-slate-300 hover:text-ink',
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
