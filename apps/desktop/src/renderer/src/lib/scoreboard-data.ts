import { PENALTY_SHORT, type KataState, type KumiteState, type PenaltyType } from '@karate/core';
import type { ScoreboardAthlete, ScoreboardData, ScoreboardNextUp } from '@karate/scoreboard';
import type { DeviceSession } from './session';
import type { OperatorMatch, PackEvent } from './pack';

export interface DisplayContext {
  session: DeviceSession;
  match: OperatorMatch;
  event: PackEvent | null;
  nextUp: ScoreboardNextUp | null;
}

function sideAthlete(
  name: string,
  contingent: string,
  extra: Partial<ScoreboardAthlete>,
): ScoreboardAthlete {
  return { name, contingent, score: 0, ...extra };
}

export function kumiteScoreboardData(state: KumiteState, ctx: DisplayContext): ScoreboardData {
  return {
    kind: 'kumite',
    competitionName: ctx.session.competition.name,
    eventName: ctx.match.eventName,
    roundLabel: ctx.match.label,
    matchNo: ctx.match.matchNo,
    tatami: ctx.session.device.tatami,
    status: state.status,
    clockMs: state.remainingMs,
    durationMs: state.durationMs,
    running: state.running,
    aka: sideAthlete(ctx.match.a?.name ?? 'AKA', ctx.match.a?.contingent ?? '', {
      score: state.aka.score,
      senshu: state.aka.senshu,
      penalties: state.aka.penalties.map((penalty) => PENALTY_SHORT[penalty.type]),
      vrUsed: state.aka.vrUsed,
    }),
    ao: sideAthlete(ctx.match.b?.name ?? 'AO', ctx.match.b?.contingent ?? '', {
      score: state.ao.score,
      senshu: state.ao.senshu,
      penalties: state.ao.penalties.map((penalty) => PENALTY_SHORT[penalty.type]),
      vrUsed: state.ao.vrUsed,
    }),
    winner: state.winner,
    nextUp: ctx.nextUp,
  };
}

export function kataScoreboardData(state: KataState, ctx: DisplayContext): ScoreboardData {
  return {
    kind: 'kata',
    competitionName: ctx.session.competition.name,
    eventName: ctx.match.eventName,
    roundLabel: ctx.match.label,
    matchNo: ctx.match.matchNo,
    tatami: ctx.session.device.tatami,
    status: state.status === 'ended' ? 'ended' : state.status === 'scoring' ? 'scoring' : 'idle',
    kataMode: state.mode,
    judgesCount: state.judgesCount,
    aka: sideAthlete(ctx.match.a?.name ?? 'AKA', ctx.match.a?.contingent ?? '', {
      score: state.aka.total,
      total: state.aka.total,
      votes: state.aka.votes,
      judges: state.aka.scores,
    }),
    ao: sideAthlete(ctx.match.b?.name ?? 'AO', ctx.match.b?.contingent ?? '', {
      score: state.ao.total,
      total: state.ao.total,
      votes: state.ao.votes,
      judges: state.ao.scores,
    }),
    winner: state.winner,
    nextUp: ctx.nextUp,
  };
}

export function resultScoreboardData(
  match: OperatorMatch,
  event: PackEvent | null,
  session: DeviceSession,
  nextUp: ScoreboardNextUp | null,
): ScoreboardData {
  const result = match.result as
    | {
        kind?: string;
        akaScore?: number;
        aoScore?: number;
        akaTotal?: number;
        aoTotal?: number;
        senshu?: 'aka' | 'ao' | null;
        penalties?: { aka?: PenaltyType[]; ao?: PenaltyType[] };
        vrUsed?: { aka?: number; ao?: number };
        judges?: { aka?: Array<{ technical: number; athletic: number }>; ao?: Array<{ technical: number; athletic: number }> };
        votes?: { aka?: number; ao?: number };
        mode?: 'wkf' | 'flag';
        winner?: 'aka' | 'ao' | 'draw';
      }
    | null;
  const winner: 'aka' | 'ao' | null =
    match.winner && match.a && match.winner.entryId === match.a.entryId
      ? 'aka'
      : match.winner && match.b && match.winner.entryId === match.b.entryId
        ? 'ao'
        : null;

  if (match.discipline === 'kata') {
    return {
      kind: 'kata',
      competitionName: session.competition.name,
      eventName: match.eventName,
      roundLabel: match.label,
      matchNo: match.matchNo,
      tatami: session.device.tatami,
      status: 'ended',
      kataMode: result?.mode ?? (event?.kataMode === 'flag' ? 'flag' : 'wkf'),
      judgesCount: event?.judgesCount ?? 5,
      aka: sideAthlete(match.a?.name ?? 'AKA', match.a?.contingent ?? '', {
        score: result?.akaTotal ?? match.scoreA ?? 0,
        total: result?.akaTotal ?? match.scoreA ?? 0,
        votes: result?.votes?.aka ?? 0,
        judges: result?.judges?.aka ?? [],
      }),
      ao: sideAthlete(match.b?.name ?? 'AO', match.b?.contingent ?? '', {
        score: result?.aoTotal ?? match.scoreB ?? 0,
        total: result?.aoTotal ?? match.scoreB ?? 0,
        votes: result?.votes?.ao ?? 0,
        judges: result?.judges?.ao ?? [],
      }),
      winner,
      nextUp,
    };
  }

  return {
    kind: 'kumite',
    competitionName: session.competition.name,
    eventName: match.eventName,
    roundLabel: match.label,
    matchNo: match.matchNo,
    tatami: session.device.tatami,
    status: 'ended',
    clockMs: 0,
    durationMs: (event?.matchDurationSec ?? 180) * 1000,
    aka: sideAthlete(match.a?.name ?? 'AKA', match.a?.contingent ?? '', {
      score: result?.akaScore ?? match.scoreA ?? 0,
      senshu: result?.senshu === 'aka',
      penalties: (result?.penalties?.aka ?? []).map((penalty) => PENALTY_SHORT[penalty]),
      vrUsed: result?.vrUsed?.aka ?? 0,
    }),
    ao: sideAthlete(match.b?.name ?? 'AO', match.b?.contingent ?? '', {
      score: result?.aoScore ?? match.scoreB ?? 0,
      senshu: result?.senshu === 'ao',
      penalties: (result?.penalties?.ao ?? []).map((penalty) => PENALTY_SHORT[penalty]),
      vrUsed: result?.vrUsed?.ao ?? 0,
    }),
    winner,
    nextUp,
  };
}

export function idleScoreboardData(
  competitionName: string,
  tatami: number | null,
  nextUp: ScoreboardNextUp | null,
  message?: string,
): ScoreboardData {
  return {
    kind: 'idle',
    competitionName,
    tatami,
    status: 'idle',
    message,
    nextUp,
  };
}
