import clsx from 'clsx';
import {
  Flag,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Square,
  Video,
} from 'lucide-react';
import {
  PENALTY_LABEL,
  PENALTY_SHORT,
  calculateKumiteWinner,
  formatClock,
  type KumiteState,
  type PenaltyType,
  type Side,
} from '@karate/core';
import type { OperatorMatch } from '../lib/pack';
import { Button, SectionLabel } from './ui';

const PENALTIES: PenaltyType[] = ['chukoku', 'keikoku', 'hansoku_chui', 'hansoku', 'shikkaku'];

interface KumiteControlProps {
  match: OperatorMatch;
  state: KumiteState;
  onScore: (side: Side, points: 1 | 2 | 3) => void;
  onPenalty: (side: Side, type: PenaltyType) => void;
  onSenshu: (side: Side) => void;
  onVideoReview: (side: Side) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onAdjust: (deltaMs: number) => void;
  onEnd: () => void;
  onWinner: (winner: Side | 'draw') => void;
}

function SidePanel({
  side,
  match,
  state,
  onScore,
  onPenalty,
  onSenshu,
  onVideoReview,
}: {
  side: Side;
  match: OperatorMatch;
  state: KumiteState;
  onScore: (side: Side, points: 1 | 2 | 3) => void;
  onPenalty: (side: Side, type: PenaltyType) => void;
  onSenshu: (side: Side) => void;
  onVideoReview: (side: Side) => void;
}) {
  const isAka = side === 'aka';
  const athlete = isAka ? match.a : match.b;
  const data = isAka ? state.aka : state.ao;
  const won = state.winner === side;

  return (
    <section
      className={clsx(
        'relative overflow-hidden rounded-2xl border p-3.5',
        isAka
          ? 'border-red-200 bg-[linear-gradient(160deg,rgba(254,226,226,0.75),rgba(255,255,255,0.9))]'
          : 'border-blue-200 bg-[linear-gradient(160deg,rgba(219,234,254,0.75),rgba(255,255,255,0.9))]',
        won && 'ring-2 ring-amber-400/80',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={clsx(
            'rounded-full px-2 py-0.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] ring-1',
            isAka
              ? 'bg-red-100 text-red-700 ring-red-200'
              : 'bg-blue-100 text-blue-700 ring-blue-200',
          )}
        >
          {isAka ? 'AKA' : 'AO'}
        </span>
        <div className="flex items-center gap-1">
          {data.senshu ? (
            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-amber-700 ring-1 ring-amber-200">
              Senshu
            </span>
          ) : null}
          {won ? (
            <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-amber-950">
              Menang
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-2 min-h-[46px]">
        <p className="truncate font-display text-[1.35rem] font-bold uppercase leading-tight text-ink">
          {athlete?.name ?? 'Menunggu'}
        </p>
        <p className="truncate text-[10px] uppercase tracking-[0.12em] text-slate-400">
          {athlete?.contingent ?? 'Peserta belum ditentukan'}
        </p>
      </div>

      <div className="mt-1 flex items-end justify-between">
        <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-400">Skor</p>
        <p
          className={clsx(
            'font-display text-[4.2rem] font-bold leading-[0.8] tabular-nums',
            isAka ? 'text-red-600' : 'text-blue-600',
          )}
        >
          {data.score}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {([1, 2, 3] as const).map((points) => (
          <button
            key={points}
            type="button"
            onClick={() => onScore(side, points)}
            className={clsx('score-key', isAka ? 'score-key-aka' : 'score-key-ao')}
            aria-label={`Tambah ${points} poin untuk ${isAka ? 'AKA' : 'AO'}`}
          >
            +{points}
          </button>
        ))}
      </div>

      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onSenshu(side)}
          className={clsx(
            'flex h-9 items-center justify-center gap-1.5 rounded-lg border text-[11px] font-semibold transition active:scale-[0.97]',
            data.senshu
              ? 'border-amber-300 bg-amber-100 text-amber-800'
              : 'border-line bg-white text-slate-600 hover:border-amber-200 hover:bg-amber-50',
          )}
        >
          <Flag className="size-3.5" />
          Senshu
        </button>
        <button
          type="button"
          onClick={() => onVideoReview(side)}
          className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.97]"
        >
          <Video className="size-3.5" />
          VR · {data.vrUsed}
        </button>
      </div>

      <div className="mt-2.5">
        <div className="flex items-center justify-between">
          <SectionLabel>Penalti</SectionLabel>
          <span className="text-[9px] text-slate-400">
            {data.penalties.length > 0
              ? data.penalties.map((penalty) => PENALTY_SHORT[penalty.type]).join(' · ')
              : 'Belum ada'}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {PENALTIES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => onPenalty(side, type)}
              title={PENALTY_LABEL[type]}
              className="penalty-key"
            >
              {PENALTY_SHORT[type]}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function KumiteControl({
  match,
  state,
  onScore,
  onPenalty,
  onSenshu,
  onVideoReview,
  onToggleTimer,
  onResetTimer,
  onAdjust,
  onEnd,
  onWinner,
}: KumiteControlProps) {
  const critical = state.remainingMs <= 30_000 && state.status !== 'ended';
  const autoWinner = calculateKumiteWinner(state);
  const progress = Math.max(
    0,
    Math.min(100, (state.remainingMs / Math.max(1, state.durationMs)) * 100),
  );

  return (
    <div className="mt-4">
      <div className="grid gap-3 lg:grid-cols-[1fr_250px_1fr]">
        <SidePanel
          side="aka"
          match={match}
          state={state}
          onScore={onScore}
          onPenalty={onPenalty}
          onSenshu={onSenshu}
          onVideoReview={onVideoReview}
        />

        <div className="flex flex-col items-center justify-between rounded-2xl border border-ink/80 bg-ink px-3.5 py-4 text-white shadow-lg">
          <div className="text-center">
            <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/40">
              Waktu
            </p>
            <p
              className={clsx(
                'mt-1 font-display text-[3.2rem] font-bold leading-none tabular-nums tracking-tight',
                critical && 'text-red-400',
                state.status === 'paused' && 'opacity-60',
              )}
            >
              {formatClock(state.remainingMs)}
            </p>
            <div className="mx-auto mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={clsx(
                  'h-full rounded-full transition-[width] duration-200',
                  critical ? 'bg-red-500' : 'bg-emerald-400',
                )}
                style={{ width: `${progress}%` }}
              />
            </div>
            <span
              className={clsx(
                'mt-2 inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] ring-1',
                state.status === 'running'
                  ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30'
                  : state.status === 'ended'
                    ? 'bg-white/10 text-white/50 ring-white/15'
                    : 'bg-amber-400/10 text-amber-300 ring-amber-400/30',
              )}
            >
              {state.status === 'running'
                ? 'Berjalan'
                : state.status === 'ended'
                  ? 'Selesai'
                  : 'Jeda'}
            </span>
          </div>

          <div className="mt-3 w-full space-y-1.5">
            <Button
              variant="gold"
              className="w-full"
              onClick={onToggleTimer}
              disabled={state.status === 'ended'}
            >
              {state.running ? <Pause className="size-4" /> : <Play className="size-4" />}
              {state.running ? 'Jeda' : state.status === 'idle' ? 'Mulai' : 'Lanjutkan'}
            </Button>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => onAdjust(-10_000)}
                className="flex h-8 items-center justify-center gap-0.5 rounded-lg bg-white/[0.06] text-[10px] font-semibold text-white/70 transition hover:bg-white/10 active:scale-[0.97]"
                title="Kurangi 10 detik"
              >
                <Minus className="size-2.5" />10
              </button>
              <button
                type="button"
                onClick={onResetTimer}
                className="flex h-8 items-center justify-center rounded-lg bg-white/[0.06] text-white/70 transition hover:bg-white/10 active:scale-[0.97]"
                title="Reset waktu"
              >
                <RotateCcw className="size-3" />
              </button>
              <button
                type="button"
                onClick={() => onAdjust(10_000)}
                className="flex h-8 items-center justify-center gap-0.5 rounded-lg bg-white/[0.06] text-[10px] font-semibold text-white/70 transition hover:bg-white/10 active:scale-[0.97]"
                title="Tambah 10 detik"
              >
                <Plus className="size-2.5" />10
              </button>
            </div>
            <Button
              variant="danger"
              size="sm"
              className="w-full"
              onClick={onEnd}
              disabled={state.status === 'ended'}
            >
              <Square className="size-3 fill-current" />
              Akhiri pertandingan
            </Button>
          </div>
          <p className="mt-2 text-[8.5px] uppercase tracking-[0.16em] text-white/25">
            Durasi {Math.round(state.durationMs / 1000)} detik
          </p>
        </div>

        <SidePanel
          side="ao"
          match={match}
          state={state}
          onScore={onScore}
          onPenalty={onPenalty}
          onSenshu={onSenshu}
          onVideoReview={onVideoReview}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white/70 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-4 text-amber-600" />
          <div>
            <SectionLabel>Pemenang</SectionLabel>
            <p className="text-[11px] text-slate-500">
              {state.manualWinner
                ? 'Dipilih manual oleh operator'
                : autoWinner === 'draw'
                  ? 'Skor imbang — pilih pemenang sebelum menyimpan'
                  : `Otomatis: ${autoWinner === 'aka' ? match.a?.name ?? 'AKA' : match.b?.name ?? 'AO'}`}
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
                    ? 'border-red-600 bg-red-600 text-white'
                    : value === 'ao'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-ink bg-ink text-white'
                  : 'border-line bg-white text-slate-600 hover:border-slate-300',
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
