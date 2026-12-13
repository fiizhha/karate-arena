export type Role = 'admin' | 'operator';
export type Discipline = 'kata' | 'kumite';
export type Gender = 'male' | 'female' | 'mixed';
export type ThirdPlaceMode = 'two_bronze' | 'bronze_match';
export type KataMode = 'wkf' | 'flag';
export type EventStatus = 'draft' | 'open' | 'drawn' | 'running' | 'completed';
export type DrawStatus = 'draft' | 'published';
export type MatchStatus = 'pending' | 'ready' | 'live' | 'completed' | 'walkover' | 'empty';
export type Side = 'aka' | 'ao';
export type Medal = 'gold' | 'silver' | 'bronze';
export type PenaltyType = 'chukoku' | 'keikoku' | 'hansoku_chui' | 'hansoku' | 'shikkaku';

export interface AthleteRef {
  entryId: string;
  athleteId: string;
  name: string;
  contingent: string;
  contingentId?: string | null;
  seed?: number | null;
}

export interface DrawEntryInput {
  entryId: string;
  athleteId: string;
  name: string;
  contingent: string;
  contingentId?: string | null;
  seed?: number | null;
}

export interface DrawSlot {
  position: number;
  entry: AthleteRef | null;
}

export interface DrawResult {
  bracketSize: number;
  rounds: number;
  slots: DrawSlot[];
  warnings: string[];
  byes: number;
}

export interface BracketMatchSeed {
  round: number;
  index: number;
  matchNo: number;
  isBronze?: boolean;
  a: AthleteRef | null;
  b: AthleteRef | null;
  winner: AthleteRef | null;
  loser: AthleteRef | null;
  status: MatchStatus;
  scoreA?: number | null;
  scoreB?: number | null;
}

export interface Medalist {
  entry: AthleteRef;
  rank: 1 | 2 | 3 | 4;
  medal: Medal | null;
}

export interface Penalty {
  type: PenaltyType;
  at: number;
  /** True when this sanction revoked the athlete's senshu, so undoing it can restore senshu. */
  revokedSenshu?: boolean;
}

export interface KumiteSideState {
  score: number;
  senshu: boolean;
  penalties: Penalty[];
  vrUsed: number;
}

export interface KumiteState {
  kind: 'kumite';
  matchId: string;
  durationMs: number;
  remainingMs: number;
  remainingAtStart: number;
  startedAt: number | null;
  running: boolean;
  status: 'idle' | 'running' | 'paused' | 'ended';
  aka: KumiteSideState;
  ao: KumiteSideState;
  winner: Side | 'draw' | null;
  manualWinner: boolean;
  updatedAt: number;
}

export interface KataJudgeScore {
  technical: number;
  athletic: number;
}

export interface KataSideState {
  scores: KataJudgeScore[];
  votes: number;
  total: number;
}

export interface KataState {
  kind: 'kata';
  matchId: string;
  mode: KataMode;
  judgesCount: number;
  status: 'idle' | 'scoring' | 'ended';
  aka: KataSideState;
  ao: KataSideState;
  winner: Side | 'draw' | null;
  manualWinner: boolean;
  updatedAt: number;
}

export type MatchState = KumiteState | KataState;

export interface KumiteResult {
  kind: 'kumite';
  winner: Side | 'draw';
  akaScore: number;
  aoScore: number;
  senshu: Side | null;
  penalties: { aka: PenaltyType[]; ao: PenaltyType[] };
  vrUsed: { aka: number; ao: number };
  durationMs: number;
  elapsedMs: number;
  manualWinner: boolean;
}

export interface KataResult {
  kind: 'kata';
  mode: KataMode;
  winner: Side | 'draw';
  akaTotal: number;
  aoTotal: number;
  judges: {
    aka: KataJudgeScore[];
    ao: KataJudgeScore[];
  };
  votes: { aka: number; ao: number };
  manualWinner: boolean;
}

export type MatchResult = KumiteResult | KataResult;

export interface ImportedAthlete {
  no?: number | null;
  name: string;
  contingent: string;
}

export interface ImportedEvent {
  name: string;
  discipline?: Discipline | null;
  gender?: Gender | null;
  ageGroup?: string | null;
  weightClass?: string | null;
  tatami?: number | null;
  athletes: ImportedAthlete[];
  warnings?: string[];
}

export interface ImportPreview {
  events: ImportedEvent[];
  warnings: string[];
  sheetName?: string | null;
  format: 'rekap' | 'flat' | 'template' | 'formulir' | 'unknown';
}

export const POINTS = { yuko: 1, waza_ari: 2, ippon: 3 } as const;
export const MEDAL_LABEL: Record<Medal, string> = {
  gold: 'Emas',
  silver: 'Perak',
  bronze: 'Perunggu',
};
