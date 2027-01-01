import clsx from 'clsx';
import { formatClock } from '@karate/core';

export type ScoreboardSide = 'aka' | 'ao';

export interface ScoreboardAthlete {
  name: string;
  contingent: string;
  score: number;
  senshu?: boolean;
  penalties?: string[];
  vrUsed?: number;
  total?: number;
  votes?: number;
  judges?: Array<{ technical: number; athletic: number }>;
}

export interface ScoreboardNextUp {
  eventName: string;
  roundLabel: string;
  a: string;
  b: string;
}

export interface ScoreboardData {
  kind: 'kumite' | 'kata' | 'idle';
  competitionName: string;
  eventName?: string;
  roundLabel?: string;
  matchNo?: number;
  tatami?: number | null;
  status?: 'idle' | 'running' | 'paused' | 'ended' | 'scoring';
  clockMs?: number;
  durationMs?: number;
  running?: boolean;
  kataMode?: 'wkf' | 'flag';
  judgesCount?: number;
  aka?: ScoreboardAthlete | null;
  ao?: ScoreboardAthlete | null;
  winner?: ScoreboardSide | 'draw' | null;
  message?: string;
  nextUp?: ScoreboardNextUp | null;
}

const SIDE_STYLES = {
  aka: {
    label: 'AKA',
    accent: 'text-red-400',
    chip: 'bg-red-500/15 text-red-200 ring-red-400/30',
    panel:
      'border-red-500/35 bg-[linear-gradient(160deg,rgba(220,38,38,0.28),rgba(69,10,10,0.18)_55%,rgba(5,11,24,0.2))]',
    glow: 'shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_80px_-20px_rgba(239,68,68,0.55)]',
  },
  ao: {
    label: 'AO',
    accent: 'text-blue-400',
    chip: 'bg-blue-500/15 text-blue-200 ring-blue-400/30',
    panel:
      'border-blue-500/35 bg-[linear-gradient(160deg,rgba(37,99,235,0.28),rgba(15,23,42,0.25)_55%,rgba(5,11,24,0.2))]',
    glow: 'shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_80px_-20px_rgba(59,130,246,0.55)]',
  },
} as const;

const PENALTY_SLOTS = ['C1', 'C2', 'C3', 'H', 'S'] as const;
const SCORE_PLACEHOLDER = '–';

/**
 * A kata board has no score until the judges actually start scoring. For flag
 * voting that means at least one flag has been awarded; for WKF at least one
 * judge has entered a value. A valid 0 (for example the losing side of a 5–0
 * flag decision) is still shown once judging exists.
 */
function hasKataJudging(data: ScoreboardData): boolean {
  if (data.kind !== 'kata') return true;
  if (data.kataMode === 'flag') {
    return (
      (data.aka?.votes ?? 0) + (data.ao?.votes ?? 0) > 0 ||
      (data.aka?.score ?? 0) + (data.ao?.score ?? 0) > 0
    );
  }
  return [data.aka, data.ao].some(
    (athlete) =>
      (athlete?.total ?? 0) > 0 ||
      (athlete?.score ?? 0) > 0 ||
      (athlete?.judges ?? []).some(
        (judge) => judge.technical > 0 || judge.athletic > 0,
      ),
  );
}

function PenaltyChips({ penalties }: { penalties?: string[] }) {
  const counts = new Map<string, number>();
  for (const penalty of penalties ?? []) {
    counts.set(penalty, (counts.get(penalty) ?? 0) + 1);
  }
  return (
    <div className="grid w-full grid-cols-5 gap-1.5 sm:gap-2">
      {PENALTY_SLOTS.map((label) => {
        const count = counts.get(label) ?? 0;
        const active = count > 0;
        return (
          <span
            key={label}
            className={clsx(
              'relative grid h-[clamp(2.75rem,4.1vw,4.5rem)] w-full place-items-center rounded-xl font-display text-[clamp(1.15rem,2.1vw,2.35rem)] font-bold leading-none ring-1',
              active
                ? 'bg-amber-400 text-amber-950 ring-amber-200 shadow-[0_0_30px_-6px_rgba(251,191,36,0.7)]'
                : 'bg-white/[0.035] text-white/25 ring-white/10',
            )}
          >
            {label}
            {count > 1 ? (
              <span className="absolute right-1 top-1 rounded-md bg-amber-950/20 px-1 font-sans text-[0.43em] font-bold leading-[1.35]">
                ×{count}
              </span>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

function FlagMark({ filled, className }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M6 21V3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M6 4h11l-3 4 3 4H6Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function JudgeGrid({
  judges,
  judgesCount,
  tone,
}: {
  judges?: Array<{ technical: number; athletic: number }>;
  judgesCount: number;
  tone: 'aka' | 'ao';
}) {
  const scores = Array.from({ length: judgesCount }, (_, index) => judges?.[index]);
  return (
    <div
      className={clsx(
        'grid gap-1.5',
        judgesCount > 5 ? 'grid-cols-7' : 'grid-cols-5',
      )}
    >
      {scores.map((judge, index) => (
        <div
          key={index}
          className="rounded-lg border border-white/10 bg-white/[0.045] px-1 py-1.5 text-center"
        >
          <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/35">
            J{index + 1}
          </p>
          <p
            className={clsx(
              'font-display text-[clamp(1rem,1.5vw,1.5rem)] font-bold leading-none',
              tone === 'aka' ? 'text-red-100' : 'text-blue-100',
            )}
          >
            {judge?.technical ? judge.technical.toFixed(1) : '–'}
          </p>
          <p className="mt-0.5 text-[9px] leading-none text-white/40">
            A {judge?.athletic ? judge.athletic.toFixed(1) : '–'}
          </p>
        </div>
      ))}
    </div>
  );
}

function AthletePanel({
  side,
  athlete,
  kataMode,
  judgesCount,
  winner,
  leading,
  judged,
}: {
  side: ScoreboardSide;
  athlete?: ScoreboardAthlete | null;
  kataMode?: 'wkf' | 'flag';
  judgesCount: number;
  winner?: ScoreboardSide | 'draw' | null;
  leading: boolean;
  judged: boolean;
}) {
  const styles = SIDE_STYLES[side];
  const won = winner === side;
  const votes = athlete?.votes ?? 0;
  const total = athlete?.total ?? 0;
  return (
    <section
      className={clsx(
        'relative flex min-w-0 flex-col overflow-hidden rounded-2xl border p-4 sm:p-5',
        styles.panel,
        styles.glow,
        won && 'ring-2 ring-amber-300/80',
        !leading && winner && !won && 'opacity-75',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={clsx(
            'rounded-full px-2.5 py-1 font-display text-[13px] font-bold uppercase tracking-[0.22em] ring-1',
            styles.chip,
          )}
        >
          {styles.label}
        </span>
        <div className="flex items-center gap-1.5">
          {athlete?.senshu ? (
            <span className="rounded-full bg-amber-400/15 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300 ring-1 ring-amber-300/30">
              Senshu
            </span>
          ) : null}
          {won ? (
            <span className="rounded-full bg-amber-300 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-950">
              Pemenang
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-3 min-h-0">
        <h2 className="font-display text-[clamp(2rem,3.6vw,4.2rem)] font-bold uppercase leading-[0.92] tracking-[-0.01em] text-white">
          {athlete?.name ?? 'Menunggu'}
        </h2>
        <p className="mt-1 truncate text-[clamp(0.7rem,1vw,1rem)] font-medium uppercase tracking-[0.18em] text-white/45">
          {athlete?.contingent ?? 'Peserta belum ditentukan'}
        </p>
      </div>

      {kataMode === 'flag' ? (
        <>
          <div className="flex min-h-0 flex-1 items-center justify-center py-2">
            <p
              className={clsx(
                'font-display text-[clamp(6.5rem,15vw,14rem)] font-bold leading-[0.8] tabular-nums',
                styles.accent,
              )}
            >
              {judged ? votes : SCORE_PLACEHOLDER}
            </p>
          </div>
          <div className="mt-auto">
            <p className="mb-2 text-center text-[clamp(0.65rem,0.9vw,0.85rem)] font-semibold uppercase tracking-[0.24em] text-white/45">
              Perolehan bendera
            </p>
            <div
              className="grid w-full gap-1.5 sm:gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, judgesCount)}, minmax(0, 1fr))`,
              }}
              role="img"
              aria-label={
                judged
                  ? `${votes} dari ${judgesCount} bendera`
                  : `Belum ada penilaian dari ${judgesCount} bendera`
              }
            >
              {Array.from({ length: judgesCount }, (_, index) => {
                const filled = index < votes;
                return (
                  <span
                    key={index}
                    className={clsx(
                      'grid h-[clamp(3.8rem,6.8vw,7rem)] w-full place-items-center rounded-xl ring-1',
                      filled
                        ? side === 'aka'
                          ? 'bg-red-500/15 ring-red-400/35'
                          : 'bg-blue-500/15 ring-blue-400/35'
                        : 'bg-white/[0.035] ring-white/10',
                    )}
                  >
                    <FlagMark
                      filled={filled}
                      className={clsx(
                        'size-[clamp(2.35rem,4.5vw,4.75rem)] shrink-0',
                        filled ? styles.accent : 'text-white/20',
                      )}
                    />
                  </span>
                );
              })}
            </div>
          </div>
        </>
      ) : kataMode === 'wkf' ? (
        <>
          <div className="flex min-h-0 flex-1 items-center justify-center py-2">
            <p
              className={clsx(
                'font-display text-[clamp(5.5rem,13vw,13rem)] font-bold leading-[0.8] tabular-nums',
                styles.accent,
              )}
            >
              {judged ? total.toFixed(2) : SCORE_PLACEHOLDER}
            </p>
          </div>
          <p className="mb-1.5 text-center text-[clamp(0.65rem,0.9vw,0.85rem)] font-semibold uppercase tracking-[0.24em] text-white/45">
            Total penilaian
          </p>
          <JudgeGrid judges={athlete?.judges} judgesCount={judgesCount} tone={side} />
        </>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 items-center justify-center py-2">
            <div className="relative inline-flex items-center justify-center">
              {athlete?.senshu ? (
                <span
                  aria-label="Senshu"
                  className="absolute right-full top-1 mr-2 size-0 border-x-[clamp(0.55rem,0.95vw,1rem)] border-b-[clamp(0.95rem,1.7vw,1.8rem)] border-x-transparent border-b-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.55)] sm:mr-3"
                />
              ) : null}
              <p
                className={clsx(
                  'font-display text-[clamp(6.5rem,15.5vw,15rem)] font-bold leading-[0.8] tabular-nums',
                  styles.accent,
                )}
              >
                {athlete?.score ?? 0}
              </p>
            </div>
          </div>
          <div className="mb-2 flex items-end justify-between gap-3">
            <p className="text-[clamp(0.65rem,0.9vw,0.85rem)] font-semibold uppercase tracking-[0.24em] text-white/45">
              Penalti
            </p>
            <p className="text-[clamp(0.6rem,0.8vw,0.75rem)] font-semibold uppercase tracking-[0.18em] text-white/30">
              Video review · {athlete?.vrUsed ?? 0}
            </p>
          </div>
          <PenaltyChips penalties={athlete?.penalties} />
        </>
      )}
    </section>
  );
}

function LiveDot({ label = 'Live' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/60">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/70" />
        <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
      </span>
      {label}
    </span>
  );
}

function TrophyMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
      <path d="M8 5H4.8A2.8 2.8 0 0 0 7 9h1M16 5h3.2A2.8 2.8 0 0 1 17 9h-1" />
      <path d="M12 13v4M8.5 20h7M10 17h4l1 3H9l1-3Z" />
    </svg>
  );
}

function WinnerOverlay({ data, winner }: { data: ScoreboardData; winner: ScoreboardSide | 'draw' }) {
  const side = winner === 'draw' ? null : winner;
  const athlete = side === 'aka' ? data.aka : side === 'ao' ? data.ao : null;
  const flagKata = data.kind === 'kata' && data.kataMode === 'flag';
  const kataUnjudged = data.kind === 'kata' && !hasKataJudging(data);
  const displayScore = (candidate?: ScoreboardAthlete | null) => {
    if (kataUnjudged) return SCORE_PLACEHOLDER;
    return flagKata ? candidate?.votes ?? 0 : candidate?.score ?? 0;
  };
  const accent = side === 'aka' ? 'text-red-300' : side === 'ao' ? 'text-blue-300' : 'text-white/70';
  const accentRing =
    side === 'aka'
      ? 'bg-red-500/15 text-red-300 ring-red-400/40'
      : side === 'ao'
        ? 'bg-blue-500/15 text-blue-300 ring-blue-400/40'
        : 'bg-white/10 text-white/70 ring-white/20';

  return (
    <div className="absolute inset-0 z-20 grid place-items-center px-6 text-center">
      <div aria-hidden="true" className="absolute inset-0 bg-[#050b18]/90 backdrop-blur-[2px]" />
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          backgroundImage:
            winner === 'aka'
              ? 'radial-gradient(ellipse at 50% 42%, rgba(220,38,38,0.26), transparent 46%)'
              : winner === 'ao'
                ? 'radial-gradient(ellipse at 50% 42%, rgba(37,99,235,0.26), transparent 46%)'
                : 'radial-gradient(ellipse at 50% 42%, rgba(245,158,11,0.18), transparent 46%)',
        }}
      />
      <div className="relative flex flex-col items-center">
        <span className="rounded-full border border-white/15 bg-white/[0.05] px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.32em] text-white/50">
          {side ? `${SIDE_STYLES[side].label} · Pemenang` : 'Hasil pertandingan'}
        </span>
        <div
          className={clsx(
            'mt-7 grid size-20 place-items-center rounded-full ring-2 sm:size-24',
            accentRing,
          )}
        >
          <TrophyMark className="size-10 sm:size-12" />
        </div>
        <p className="mt-6 text-[10px] font-bold uppercase tracking-[0.42em] text-amber-300/80">
          Pemenang
        </p>
        <h1
          className={clsx(
            'mt-3 max-w-[16ch] font-display text-[clamp(3.4rem,9vw,9rem)] font-bold uppercase leading-[0.84]',
            side ? 'text-white' : 'text-amber-100',
          )}
        >
          {winner === 'draw' ? 'Seri' : athlete?.name ?? 'Pemenang'}
        </h1>
        <p className="mt-3 text-[clamp(0.8rem,1.4vw,1.15rem)] font-medium uppercase tracking-[0.26em] text-white/45">
          {winner === 'draw' ? 'Hasil imbang' : athlete?.contingent || '—'}
        </p>

        {winner !== 'draw' ? (
          <div className="mt-8 flex items-stretch overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] shadow-2xl">
            <div className={clsx('px-7 py-4 sm:px-9', side === 'aka' && 'bg-red-500/10')}>
              <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-red-300/70">Aka</p>
              <p className={clsx('mt-1 font-display text-4xl font-bold leading-none tabular-nums sm:text-5xl', side === 'aka' ? 'text-red-300' : 'text-white/45')}>
                {displayScore(data.aka)}
              </p>
              <p className="mt-1 max-w-24 truncate text-[9px] uppercase tracking-[0.12em] text-white/35">
                {data.aka?.name ?? 'AKA'}
              </p>
            </div>
            <div className="grid place-items-center border-x border-white/10 px-4 text-[10px] font-bold uppercase tracking-[0.2em] text-white/25">
              vs
            </div>
            <div className={clsx('px-7 py-4 sm:px-9', side === 'ao' && 'bg-blue-500/10')}>
              <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-blue-300/70">Ao</p>
              <p className={clsx('mt-1 font-display text-4xl font-bold leading-none tabular-nums sm:text-5xl', side === 'ao' ? 'text-blue-300' : 'text-white/45')}>
                {displayScore(data.ao)}
              </p>
              <p className="mt-1 max-w-24 truncate text-[9px] uppercase tracking-[0.12em] text-white/35">
                {data.ao?.name ?? 'AO'}
              </p>
            </div>
          </div>
        ) : null}

        <p className={clsx('mt-7 text-[10px] font-semibold uppercase tracking-[0.28em]', accent)}>
          Hasil resmi
          {data.tatami ? ` · Tatami ${data.tatami}` : ''}
          {data.eventName ? ` · ${data.eventName}` : ''}
        </p>
      </div>
    </div>
  );
}

export function Scoreboard({ data }: { data: ScoreboardData }) {
  const isKumite = data.kind === 'kumite';
  const isKata = data.kind === 'kata';
  const judgesCount = data.judgesCount ?? 5;
  const clock = data.clockMs ?? 0;
  const critical = isKumite && clock <= 30_000 && data.status !== 'ended';
  const timeUp = isKumite && clock <= 0 && data.status !== 'ended';
  const winner = data.status === 'ended' ? data.winner : null;
  const kataJudged = hasKataJudging(data);
  const akaLeading = (data.aka?.score ?? 0) > (data.ao?.score ?? 0);
  const aoLeading = (data.ao?.score ?? 0) > (data.aka?.score ?? 0);

  return (
    <div className="relative flex h-dvh w-screen select-none flex-col overflow-hidden bg-[#050b18] text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(ellipse at 8% 0%, rgba(220,38,38,0.2), transparent 34%), radial-gradient(ellipse at 92% 0%, rgba(37,99,235,0.2), transparent 34%), radial-gradient(ellipse at 50% 110%, rgba(217,119,6,0.12), transparent 40%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
          maskImage: 'radial-gradient(ellipse at center, black 35%, transparent 80%)',
        }}
      />

      <header className="relative z-10 flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid size-9 shrink-0 grid-cols-2 gap-0.5 rounded-lg bg-white/[0.06] p-1 ring-1 ring-white/10">
            <span className="rounded-[2px] bg-red-500" />
            <span className="rounded-[2px] bg-white/80" />
            <span className="rounded-[2px] bg-white/80" />
            <span className="rounded-[2px] bg-blue-500" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold uppercase tracking-[0.22em] text-white">
              Tatami Arena
            </p>
            <p className="truncate text-[10px] uppercase tracking-[0.18em] text-white/40">
              {data.competitionName}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          {data.tatami ? (
            <span className="rounded-full bg-amber-300 px-4 py-1.5 font-display text-sm font-bold uppercase tracking-[0.16em] text-amber-950">
              Tatami {data.tatami}
            </span>
          ) : null}
          <LiveDot label={data.status === 'ended' ? 'Selesai' : 'Live'} />
        </div>
      </header>

      {data.kind === 'idle' ? (
        <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="grid size-16 grid-cols-2 gap-1 rounded-2xl bg-white/[0.06] p-2 ring-1 ring-white/10">
            <span className="rounded bg-red-500" />
            <span className="rounded bg-white/85" />
            <span className="rounded bg-white/85" />
            <span className="rounded bg-blue-500" />
          </div>
          <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.4em] text-amber-300/80">
            Tatami Arena
          </p>
          <h1 className="mt-3 font-display text-[clamp(3rem,7vw,7rem)] font-bold uppercase leading-none">
            Menunggu Pertandingan
          </h1>
          <p className="mt-4 max-w-xl text-sm text-white/50">
            {data.message ?? 'Papan skor akan aktif saat operator memulai pertandingan.'}
          </p>
          {data.nextUp ? (
            <div className="mt-10 w-full max-w-2xl rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-left">
              <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-white/40">
                Berikutnya · {data.nextUp.roundLabel}
              </p>
              <p className="mt-1 font-display text-xl font-semibold uppercase text-white/80">
                {data.nextUp.eventName}
              </p>
              <p className="mt-3 font-display text-2xl font-bold uppercase">
                <span className="text-red-400">{data.nextUp.a}</span>
                <span className="px-3 text-white/25">vs</span>
                <span className="text-blue-400">{data.nextUp.b}</span>
              </p>
            </div>
          ) : null}
        </main>
      ) : (
        <main className="relative z-10 grid flex-1 grid-cols-[1fr_minmax(220px,0.55fr)_1fr] gap-3 px-3 pb-3 pt-3 sm:gap-4 sm:px-4">
          <AthletePanel
            side="aka"
            athlete={data.aka}
            kataMode={isKata ? data.kataMode : undefined}
            judgesCount={judgesCount}
            winner={winner}
            leading={akaLeading || !aoLeading}
            judged={kataJudged}
          />

          <section className="flex min-w-0 flex-col items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-4 text-center">
            <div className="w-full">
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.22em] text-white/40">
                {data.roundLabel ?? 'Pertandingan'}
                {data.matchNo ? ` · M${data.matchNo}` : ''}
              </p>
              <p className="mt-1 line-clamp-2 font-display text-[clamp(0.9rem,1.4vw,1.35rem)] font-semibold uppercase leading-tight text-white/85">
                {data.eventName ?? '—'}
              </p>
            </div>

            {isKumite ? (
              <div className="flex w-full flex-1 flex-col items-center justify-center">
                <p
                  className={clsx(
                    'font-display text-[clamp(3.4rem,5.6vw,7rem)] font-bold leading-none tabular-nums tracking-tight',
                    critical ? 'text-red-400' : 'text-white',
                    data.status === 'paused' && 'opacity-50',
                  )}
                >
                  {formatClock(clock)}
                </p>
                <div className="mt-3 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-white/10">
                  <div
                    className={clsx(
                      'h-full rounded-full transition-[width] duration-200',
                      critical ? 'bg-red-500' : 'bg-emerald-400',
                    )}
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, (clock / Math.max(1, data.durationMs ?? 180_000)) * 100),
                      )}%`,
                    }}
                  />
                </div>
                <p
                  className={clsx(
                    'mt-3 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.24em] ring-1',
                    data.status === 'running'
                      ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30'
                      : data.status === 'ended'
                        ? 'bg-white/10 text-white/60 ring-white/15'
                        : 'bg-amber-400/10 text-amber-300 ring-amber-400/30',
                  )}
                >
                  {data.status === 'running'
                    ? 'Berjalan'
                    : data.status === 'ended'
                      ? 'Selesai'
                      : timeUp
                        ? 'Waktu habis'
                        : 'Jeda'}
                </p>
              </div>
            ) : (
              <div className="flex w-full flex-1 flex-col items-center justify-center">
                <p className="font-display text-[clamp(3rem,6vw,6rem)] font-bold uppercase leading-none text-amber-300">
                  Kata
                </p>
                <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-white/40">
                  {data.kataMode === 'flag' ? 'Voting bendera' : 'WKF · 5 juri'}
                </p>
                {winner ? (
                  <div className="mt-5 rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-2">
                    <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-amber-300/70">
                      Pemenang
                    </p>
                    <p className="mt-1 font-display text-xl font-bold uppercase text-amber-200">
                      {winner === 'draw'
                        ? 'Seri'
                        : winner === 'aka'
                          ? data.aka?.name
                          : data.ao?.name}
                    </p>
                  </div>
                ) : null}
              </div>
            )}

            <div className="w-full">
              {winner && isKumite ? (
                <div className="mb-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-amber-300/70">
                    Pemenang
                  </p>
                  <p className="mt-0.5 truncate font-display text-lg font-bold uppercase text-amber-200">
                    {winner === 'draw'
                      ? 'Seri'
                      : winner === 'aka'
                        ? data.aka?.name
                        : data.ao?.name}
                  </p>
                </div>
              ) : null}
              {data.nextUp ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left">
                  <p className="text-[8px] font-semibold uppercase tracking-[0.22em] text-white/35">
                    Berikutnya
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-white/70">
                    {data.nextUp.a} vs {data.nextUp.b}
                  </p>
                </div>
              ) : (
                <p className="text-[9px] uppercase tracking-[0.22em] text-white/25">
                  Tatami Arena
                </p>
              )}
            </div>
          </section>

          <AthletePanel
            side="ao"
            athlete={data.ao}
            kataMode={isKata ? data.kataMode : undefined}
            judgesCount={judgesCount}
            winner={winner}
            leading={aoLeading || !akaLeading}
            judged={kataJudged}
          />
        </main>
      )}

      <footer className="relative z-10 flex items-center justify-between border-t border-white/10 px-5 py-2 text-[9px] uppercase tracking-[0.22em] text-white/30 sm:px-8">
        <span>Tatami Arena · Papan Skor Resmi</span>
        <span>{data.status === 'ended' ? 'Hasil tersimpan' : 'Siaran langsung'}</span>
      </footer>

      {winner ? <WinnerOverlay data={data} winner={winner} /> : null}
    </div>
  );
}
