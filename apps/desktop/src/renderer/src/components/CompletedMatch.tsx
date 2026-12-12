import { useEffect } from 'react';
import clsx from 'clsx';
import { ArrowRight, CheckCircle2, Clock3, MonitorPlay, RotateCw, Trophy } from 'lucide-react';
import { PENALTY_SHORT, type PenaltyType } from '@karate/core';
import type { ScoreboardNextUp } from '@karate/scoreboard';
import type { DeviceSession } from '../lib/session';
import type { OperatorMatch, PackEvent } from '../lib/pack';
import { publishScoreboard } from '../lib/display';
import { resultScoreboardData } from '../lib/scoreboard-data';
import { Button, DisciplinePill, SectionLabel, StatusPill } from './ui';

interface CompletedMatchProps {
  match: OperatorMatch;
  event: PackEvent | null;
  session: DeviceSession;
  nextUp: ScoreboardNextUp | null;
  displayOpen: boolean;
  onOpenDisplay: () => void;
  onRefresh: () => void;
  onNext: () => void;
}

interface StoredResult {
  kind?: string;
  akaScore?: number;
  aoScore?: number;
  akaTotal?: number;
  aoTotal?: number;
  senshu?: 'aka' | 'ao' | null;
  penalties?: { aka?: PenaltyType[]; ao?: PenaltyType[] };
  votes?: { aka?: number; ao?: number };
  mode?: 'wkf' | 'flag';
  manualWinner?: boolean;
  elapsedMs?: number;
}

export function CompletedMatch({
  match,
  event,
  session,
  nextUp,
  displayOpen,
  onOpenDisplay,
  onRefresh,
  onNext,
}: CompletedMatchProps) {
  const result = (match.result ?? {}) as StoredResult;
  const isKata = match.discipline === 'kata';
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  const akaScore = isKata ? result.akaTotal ?? match.scoreA ?? 0 : result.akaScore ?? match.scoreA ?? 0;
  const aoScore = isKata ? result.aoTotal ?? match.scoreB ?? 0 : result.aoScore ?? match.scoreB ?? 0;
  const scoreLabel = (value: number) => (isKata ? value.toFixed(2) : String(value));
  const completedLabel = match.completedAt
    ? new Date(match.completedAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

  useEffect(() => {
    publishScoreboard(resultScoreboardData(match, event, session, nextUp), true);
  }, [match, event, session, nextUp]);

  return (
    <div className="mx-auto max-w-3xl animate-fade">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <DisciplinePill discipline={match.discipline} />
            <StatusPill status={match.status} />
            <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-white/35">
              M{match.matchNo} · {match.label}
            </span>
          </div>
          <h1 className="mt-1.5 font-display text-[2rem] font-bold uppercase leading-none tracking-tight text-white">
            {match.eventName}
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-[12px] text-white/40">
            <CheckCircle2 className="size-3.5 text-emerald-400" />
            Hasil sudah tercatat · {completedLabel}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="gold" size="sm" onClick={onNext}>
            <ArrowRight className="size-3.5" />
            Pertandingan berikutnya
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            className="border-white/15 bg-white/[0.06] text-white/80 hover:border-white/25 hover:bg-white/10"
          >
            <RotateCw className="size-3.5" />
            Segarkan
          </Button>
          <Button
            variant={displayOpen ? 'primary' : 'outline'}
            size="sm"
            className={
              displayOpen
                ? 'bg-amber-400 text-amber-950 hover:bg-amber-300'
                : 'border-white/15 bg-white/[0.06] text-white/80 hover:border-white/25 hover:bg-white/10'
            }
            onClick={() => {
              if (!displayOpen) onOpenDisplay();
              publishScoreboard(resultScoreboardData(match, event, session, nextUp), true);
            }}
          >
            <MonitorPlay className="size-3.5" />
            {displayOpen ? 'Tampilkan hasil' : 'Buka layar'}
          </Button>
        </div>
      </div>

      <div className="op-card mt-4 overflow-hidden">
        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch">
          <div
            className={clsx(
              'flex flex-col justify-between gap-4 p-4',
              akaWins ? 'bg-red-500/[0.09]' : 'bg-transparent',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-red-500/15 px-2 py-0.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-red-300 ring-1 ring-red-400/30">
                AKA
              </span>
              {akaWins ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-amber-950">
                  <Trophy className="size-2.5" /> Pemenang
                </span>
              ) : null}
            </div>
            <div>
              <p className="font-display text-[1.7rem] font-bold uppercase leading-tight text-white">
                {match.a?.name ?? 'AKA'}
              </p>
              <p className="truncate text-[10px] uppercase tracking-[0.12em] text-white/35">
                {match.a?.contingent}
              </p>
            </div>
            <p className="font-display text-[3.6rem] font-bold leading-none tabular-nums text-red-400">
              {scoreLabel(akaScore)}
            </p>
          </div>

          <div className="flex flex-col items-center justify-center gap-2 border-x border-white/10 bg-white/[0.03] px-5 py-4">
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-white/35">
              {isKata ? 'Kata' : 'Kumite'}
            </p>
            <span className="grid size-10 place-items-center rounded-full bg-amber-400 text-amber-950">
              <Trophy className="size-4" />
            </span>
            <p className="text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-white/50">
              {akaWins ? 'AKA menang' : aoWins ? 'AO menang' : 'Hasil tercatat'}
            </p>
            {result.manualWinner ? (
              <p className="text-[9px] uppercase tracking-[0.1em] text-white/35">Keputusan operator</p>
            ) : null}
          </div>

          <div
            className={clsx(
              'flex flex-col justify-between gap-4 p-4 text-right',
              aoWins ? 'bg-blue-500/[0.09]' : 'bg-transparent',
            )}
          >
            <div className="flex items-center justify-between">
              {aoWins ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-amber-950">
                  <Trophy className="size-2.5" /> Pemenang
                </span>
              ) : (
                <span />
              )}
              <span className="rounded-full bg-blue-500/15 px-2 py-0.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-blue-300 ring-1 ring-blue-400/30">
                AO
              </span>
            </div>
            <div>
              <p className="font-display text-[1.7rem] font-bold uppercase leading-tight text-white">
                {match.b?.name ?? 'AO'}
              </p>
              <p className="truncate text-[10px] uppercase tracking-[0.12em] text-white/35">
                {match.b?.contingent}
              </p>
            </div>
            <p className="font-display text-[3.6rem] font-bold leading-none tabular-nums text-blue-400">
              {scoreLabel(aoScore)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-white/10 bg-white/[0.02] px-4 py-3 sm:grid-cols-4">
          <div>
            <SectionLabel>Disiplin</SectionLabel>
            <p className="mt-1 text-[12px] font-semibold capitalize text-white/70">
              {match.discipline}
              {isKata ? ` · ${result.mode === 'flag' ? 'Bendera' : 'WKF'}` : ''}
            </p>
          </div>
          <div>
            <SectionLabel>{isKata ? 'Suara / total' : 'Senshu'}</SectionLabel>
            <p className="mt-1 text-[12px] font-semibold text-white/70">
              {isKata
                ? result.mode === 'flag'
                  ? `${result.votes?.aka ?? 0} — ${result.votes?.ao ?? 0}`
                  : `${scoreLabel(akaScore)} — ${scoreLabel(aoScore)}`
                : result.senshu === 'aka'
                  ? match.a?.name ?? 'AKA'
                  : result.senshu === 'ao'
                    ? match.b?.name ?? 'AO'
                    : 'Tidak ada'}
            </p>
          </div>
          <div>
            <SectionLabel>Penalti</SectionLabel>
            <p className="mt-1 text-[12px] font-semibold text-white/70">
              {result.penalties
                ? `${(result.penalties.aka ?? []).map((p) => PENALTY_SHORT[p]).join(' ') || '—'} / ${
                    (result.penalties.ao ?? []).map((p) => PENALTY_SHORT[p]).join(' ') || '—'
                  }`
                : '—'}
            </p>
          </div>
          <div>
            <SectionLabel>Durasi</SectionLabel>
            <p className="mt-1 flex items-center gap-1 text-[12px] font-semibold text-white/70">
              <Clock3 className="size-3 text-white/35" />
              {result.elapsedMs
                ? `${Math.floor(result.elapsedMs / 60_000)}:${String(
                    Math.floor((result.elapsedMs % 60_000) / 1000),
                  ).padStart(2, '0')}`
                : event
                  ? `${Math.round(event.matchDurationSec / 60)} menit`
                  : '—'}
            </p>
          </div>
        </div>
      </div>

      <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[11px] leading-relaxed text-white/40">
        Hasil terkunci untuk menjaga konsistensi bagan. Bila perlu dikoreksi, admin dapat
        mereset pertandingan dari halaman nomor pertandingan di web, lalu operator menilai ulang.
      </p>
    </div>
  );
}
