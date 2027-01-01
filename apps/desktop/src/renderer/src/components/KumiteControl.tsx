import { useEffect, useRef } from 'react';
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
import { cancelKumiteCues, scheduleKumiteCues, unlockAudio } from '../lib/sound';
import { Button, SectionLabel } from './ui';

const PENALTIES: PenaltyType[] = ['chukoku', 'keikoku', 'hansoku_chui', 'hansoku', 'shikkaku'];
const DURATION_PRESETS = [60, 90, 120, 150, 180] as const;
const ATOSHI_THRESHOLD_MS = 15_000;

interface KumiteControlProps {
  match: OperatorMatch;
  state: KumiteState;
  soundsEnabled: boolean;
  onScore: (side: Side, points: 1 | 2 | 3) => void;
  onRemoveScore: (side: Side) => void;
  onPenalty: (side: Side, type: PenaltyType) => void;
  onSenshu: (side: Side) => void;
  onVideoReview: (side: Side) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onAdjust: (deltaMs: number) => void;
  onDuration: (seconds: number) => void;
  onEnd: () => void;
  onWinner: (winner: Side | 'draw') => void;
}

function SidePanel({
  side,
  match,
  state,
  onScore,
  onRemoveScore,
  onPenalty,
  onSenshu,
  onVideoReview,
}: {
  side: Side;
  match: OperatorMatch;
  state: KumiteState;
  onScore: (side: Side, points: 1 | 2 | 3) => void;
  onRemoveScore: (side: Side) => void;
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
        'relative overflow-hidden rounded-xl border bg-white',
        isAka ? 'border-red-200' : 'border-blue-200',
        won && 'ring-2 ring-gold/70',
      )}
    >
      <div className={clsx('h-1', isAka ? 'bg-aka' : 'bg-ao')} />
      <div className="p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span
            className={clsx(
              'rounded-md px-2 py-0.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] ring-1',
              isAka
                ? 'bg-aka-soft text-red-700 ring-red-200'
                : 'bg-ao-soft text-blue-700 ring-blue-200',
            )}
          >
            {isAka ? 'AKA' : 'AO'}
          </span>
          <div className="flex items-center gap-1">
            {data.senshu ? (
              <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-amber-700 ring-1 ring-amber-200">
                Senshu
              </span>
            ) : null}
            {won ? (
              <span className="rounded-full bg-gold px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-white">
                Menang
              </span>
            ) : null}
          </div>
        </div>

        <div className="mt-2 min-h-[46px]">
          <p className="truncate font-display text-[1.35rem] font-bold uppercase leading-tight text-ink">
            {athlete?.name ?? 'Menunggu'}
          </p>
          <p className="truncate text-[10px] uppercase tracking-[0.12em] text-slate-500">
            {athlete?.contingent ?? 'Peserta belum ditentukan'}
          </p>
        </div>

        <div className="mt-1 flex items-end justify-between">
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Skor
          </p>
          <p
            className={clsx(
              'font-display text-[4.2rem] font-bold leading-[0.8] tabular-nums',
              isAka ? 'text-aka' : 'text-ao',
            )}
          >
            {data.score}
          </p>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {(
            [
              [1, 'YUKO'],
              [2, 'WAZA-ARI'],
              [3, 'IPPON'],
            ] as const
          ).map(([points, label]) => (
            <button
              key={points}
              type="button"
              onClick={() => onScore(side, points)}
              className={clsx(
                'score-key flex-col gap-0.5 text-[11px] leading-none',
                isAka ? 'score-key-aka' : 'score-key-ao',
              )}
              aria-label={`Tambah ${label} (${points} poin) untuk ${isAka ? 'AKA' : 'AO'}`}
            >
              <span>{label}</span>
              <span className="text-[10px] font-bold opacity-60">+{points}</span>
            </button>
          ))}
        </div>

        <div className="mt-2 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onSenshu(side)}
            className={clsx(
              'flex h-9 items-center justify-center gap-1.5 rounded-lg border text-[11px] font-semibold transition active:scale-[0.97]',
              data.senshu
                ? 'border-amber-300 bg-amber-50 text-amber-700'
                : 'border-line bg-white text-slate-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700',
            )}
          >
            <Flag className="size-3.5" />
            Senshu
          </button>
          <button
            type="button"
            onClick={() => onVideoReview(side)}
            className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-paper-soft hover:text-ink active:scale-[0.97]"
          >
            <Video className="size-3.5" />
            VR · {data.vrUsed}
          </button>
          <button
            type="button"
            onClick={() => onRemoveScore(side)}
            disabled={data.score <= 0}
            title="Koreksi: kurangi 1 poin. Penalti tidak berubah."
            className="flex h-9 items-center justify-center gap-1 rounded-lg border border-line bg-white text-[11px] font-semibold text-slate-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35"
          >
            −1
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
            {PENALTIES.map((type) => {
              const active = data.penalties.some((penalty) => penalty.type === type);
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => onPenalty(side, type)}
                  aria-pressed={active}
                  title={
                    active
                      ? `Hapus ${PENALTY_LABEL[type]}`
                      : `Catat ${PENALTY_LABEL[type]} — klik lagi untuk menghapus`
                  }
                  className={clsx('penalty-key', active && 'penalty-key-active')}
                >
                  {PENALTY_SHORT[type]}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function KumiteControl({
  match,
  state,
  soundsEnabled,
  onScore,
  onRemoveScore,
  onPenalty,
  onSenshu,
  onVideoReview,
  onToggleTimer,
  onResetTimer,
  onAdjust,
  onDuration,
  onEnd,
  onWinner,
}: KumiteControlProps) {
  const critical = state.remainingMs <= ATOSHI_THRESHOLD_MS && state.status !== 'ended';
  const timeUp = state.remainingMs <= 0 && state.status !== 'ended';
  const atoshi = state.running && state.remainingMs > 0 && critical;
  const autoWinner = calculateKumiteWinner(state);
  const progress = Math.max(
    0,
    Math.min(100, (state.remainingMs / Math.max(1, state.durationMs)) * 100),
  );

  // Cue scheduling is anchored to the running clock's epoch timestamps so the
  // warning lands at exactly 15.000s remaining and time-up at exactly 0.000s,
  // independent of the UI refresh interval. The warning is considered handled
  // once its scheduled moment passes so pausing inside the last 15 seconds does
  // not replay it on resume.
  const warnedRef = useRef(state.running && state.remainingMs <= ATOSHI_THRESHOLD_MS);
  const warnedTimerRef = useRef<number | null>(null);
  const matchIdRef = useRef(state.matchId);

  useEffect(
    () => () => {
      if (warnedTimerRef.current != null) {
        window.clearTimeout(warnedTimerRef.current);
        warnedTimerRef.current = null;
      }
      cancelKumiteCues();
    },
    [],
  );

  useEffect(() => {
    const clearWarnTimer = () => {
      if (warnedTimerRef.current != null) {
        window.clearTimeout(warnedTimerRef.current);
        warnedTimerRef.current = null;
      }
    };

    const switchedMatch = matchIdRef.current !== state.matchId;
    if (switchedMatch) {
      matchIdRef.current = state.matchId;
      warnedRef.current = false;
      cancelKumiteCues();
    }

    if (!soundsEnabled) {
      clearWarnTimer();
      cancelKumiteCues();
      return;
    }

    // The clock tick that reaches 0 turns a running match into paused. Keep
    // the just-started time-up audio alive instead of cancelling it with the
    // state change.
    if (
      !switchedMatch &&
      !state.running &&
      state.status === 'paused' &&
      state.remainingMs <= 0
    ) {
      return;
    }

    clearWarnTimer();

    if (!state.running || state.startedAt == null) {
      cancelKumiteCues();
      if (state.status === 'idle' || state.status === 'ended') {
        warnedRef.current = false;
      } else if (state.status === 'paused' && state.remainingMs > ATOSHI_THRESHOLD_MS) {
        warnedRef.current = false;
      }
      return;
    }

    cancelKumiteCues();

    const now = Date.now();
    const remaining = Math.max(0, state.remainingAtStart - (now - state.startedAt));
    const timeUpAt = state.startedAt + state.remainingAtStart;

    if (remaining > ATOSHI_THRESHOLD_MS) {
      warnedRef.current = false;
    }

    let atoshiAt: number | null = null;
    if (remaining > 0 && !warnedRef.current) {
      if (remaining > ATOSHI_THRESHOLD_MS) {
        atoshiAt = state.startedAt + (state.remainingAtStart - ATOSHI_THRESHOLD_MS);
        warnedTimerRef.current = window.setTimeout(
          () => {
            warnedRef.current = true;
            warnedTimerRef.current = null;
          },
          Math.max(0, atoshiAt - Date.now()),
        );
      } else {
        // Starting or resuming a clock already inside the last 15 seconds
        // without a prior warning plays the cue immediately.
        atoshiAt = now;
        warnedRef.current = true;
      }
    }

    scheduleKumiteCues({
      atoshiAt,
      timeUpAt: timeUpAt > now ? timeUpAt : now,
    });
  }, [
    state.matchId,
    state.running,
    state.startedAt,
    state.remainingAtStart,
    state.status,
    soundsEnabled,
  ]);

  return (
    <div className="mt-4">
      <div className="grid gap-3 lg:grid-cols-[1fr_250px_1fr]">
        <SidePanel
          side="aka"
          match={match}
          state={state}
          onScore={onScore}
          onRemoveScore={onRemoveScore}
          onPenalty={onPenalty}
          onSenshu={onSenshu}
          onVideoReview={onVideoReview}
        />

        <div className="flex flex-col items-center justify-between rounded-xl border border-ink bg-ink px-3.5 py-4 text-white shadow-lg">
          <div className="w-full text-center">
            <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-white/40">
              Waktu
            </p>
            <p
              className={clsx(
                'mt-1 font-display text-[3.2rem] font-bold leading-none tabular-nums tracking-tight',
                critical && 'text-red-400',
                state.status === 'paused' && !timeUp && 'opacity-60',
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
                timeUp
                  ? 'bg-red-500/15 text-red-300 ring-red-400/30'
                  : state.status === 'running'
                    ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30'
                    : state.status === 'ended'
                      ? 'bg-white/10 text-white/50 ring-white/15'
                      : 'bg-amber-400/10 text-amber-300 ring-amber-400/30',
              )}
            >
              {timeUp
                ? 'Waktu habis'
                : state.status === 'running'
                  ? 'Berjalan'
                  : state.status === 'ended'
                    ? 'Selesai'
                    : 'Jeda'}
            </span>
            {atoshi ? (
              <p className="mt-1.5 animate-pulse text-[9px] font-bold uppercase tracking-[0.18em] text-red-300">
                Atoshi baraku
              </p>
            ) : null}
          </div>

          <div className="mt-3 w-full space-y-1.5">
            <Button
              variant="gold"
              className="w-full"
              onClick={() => {
                unlockAudio();
                onToggleTimer();
              }}
              disabled={state.status === 'ended'}
            >
              {state.running ? <Pause className="size-4" /> : <Play className="size-4" />}
              {state.running ? 'Jeda' : state.status === 'idle' ? 'Mulai' : 'Lanjutkan'}
            </Button>
            <div className="grid grid-cols-5 gap-1">
              {DURATION_PRESETS.map((seconds) => {
                const active = state.durationMs === seconds * 1000;
                return (
                  <button
                    key={seconds}
                    type="button"
                    onClick={() => onDuration(seconds)}
                    disabled={state.status !== 'idle'}
                    title={
                      state.status === 'idle'
                        ? `Atur durasi ${seconds} detik`
                        : 'Jeda dan reset pertandingan untuk mengubah durasi'
                    }
                    className={clsx(
                      'h-7 rounded-md text-[9px] font-bold tabular-nums transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35',
                      active
                        ? 'bg-amber-300 text-amber-950'
                        : 'bg-white/[0.06] text-white/60 hover:bg-white/10',
                    )}
                  >
                    {`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}
                  </button>
                );
              })}
            </div>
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
          onRemoveScore={onRemoveScore}
          onPenalty={onPenalty}
          onSenshu={onSenshu}
          onVideoReview={onVideoReview}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-2.5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-4 text-gold" />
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
