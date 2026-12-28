/**
 * Global account role. `super_admin` (and legacy `admin`) can manage every
 * competition, `owner` (Pemilik) may create one competition of their own, and
 * `user` is a competition Admin/panitia who cannot create competitions.
 */
export type Role = 'super_admin' | 'admin' | 'owner' | 'user' | 'operator';
/** Effective role of the signed-in user for one competition. */
export type CompetitionRole = 'owner' | 'admin' | 'super_admin';
export type MemberRole = 'owner' | 'admin';
export type Discipline = 'kata' | 'kumite';
export type Gender = 'male' | 'female' | 'mixed';
export type ThirdPlaceMode = 'two_bronze' | 'bronze_match';
export type KataMode = 'wkf' | 'flag';
export type EventStatus = 'draft' | 'open' | 'drawn' | 'running' | 'completed';
export type MatchStatus = 'pending' | 'ready' | 'live' | 'completed' | 'walkover' | 'empty';
export type Medal = 'gold' | 'silver' | 'bronze';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role | string;
  isSuperAdmin?: boolean;
}

export interface Competition {
  id: string;
  slug: string;
  name: string;
  venue: string | null;
  city: string | null;
  organizer: string | null;
  startDate: string | null;
  endDate: string | null;
  logoUrl: string | null;
  status: string;
  settings: Record<string, unknown>;
  createdAt: string;
  eventCount?: number;
  athleteCount?: number;
  /** Effective role of the signed-in user for this competition. */
  myRole?: CompetitionRole;
  /** True when the signed-in user may perform owner-only actions (delete, reset, members, Sheets setup). */
  canManage?: boolean;
  /** Name of the competition owner, when known. */
  ownerName?: string | null;
}

export interface CompetitionMember {
  userId: string;
  name: string;
  email: string;
  role: MemberRole;
  createdAt: string;
}

export interface CompetitionInvitation {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  createdAt: string;
  expired: boolean;
}

export interface InvitationCreated {
  invitation: CompetitionInvitation;
  token: string;
  path: string;
}

export interface CompetitionListResponse {
  competitions: Competition[];
  /** True when the signed-in account may create a competition right now. */
  canCreateCompetition: boolean;
}

/** Account-level invitation that creates (or promotes) an Owner account. */
export interface AccountInvitation {
  id: string;
  email: string;
  expiresAt: string;
  createdAt: string;
  expired: boolean;
}

export interface AccountInvitationCreated {
  invitation: AccountInvitation;
  token: string;
  path: string;
}

/**
 * A public invitation can either join a competition as Admin (`competition`)
 * or become an Owner who may create one competition (`owner`).
 */
export interface InvitationPreview {
  kind: 'competition' | 'owner';
  competitionId?: string;
  competitionName?: string;
  competitionSlug?: string;
  competitionVenue?: string | null;
  competitionCity?: string | null;
  competitionStatus?: string;
  email: string;
  role: string;
  expiresAt: string;
  existingAccount: boolean;
}

export interface InvitationAcceptResult {
  kind: 'competition' | 'owner';
  token: string;
  user: User;
  competition?: { id: string; slug: string; name: string };
  joined?: boolean;
}

export interface EventSummary {
  id: string;
  competitionId: string;
  name: string;
  code: string | null;
  discipline: Discipline;
  gender: Gender;
  ageGroup: string | null;
  weightClass: string | null;
  bracketSize: number | null;
  thirdPlaceMode: ThirdPlaceMode;
  kataMode: KataMode;
  matchDurationSec: number;
  judgesCount: number;
  tatami: number | null;
  status: EventStatus;
  sortOrder: number;
  entryCount?: number;
  format?: 'festival' | 'regular';
  drawStatus?: 'draft' | 'published' | null;
  drawId?: string | null;
  matchCount?: number;
  completedCount?: number;
  competitionName?: string;
  competitionSlug?: string;
  competitionVenue?: string | null;
}

export interface Contingent {
  id: string;
  name: string;
  shortName: string | null;
  color: string | null;
  logoUrl: string | null;
  athleteCount?: number;
}

export interface Athlete {
  id: string;
  name: string;
  gender: Gender | 'male' | 'female' | null;
  birthDate: string | null;
  weight: string | null;
  bibNo: number | null;
  contingentId: string | null;
  contingentName: string | null;
  entryCount?: number;
}

export interface AthleteRef {
  entryId: string;
  athleteId: string;
  name: string;
  contingent: string;
  contingentId?: string | null;
  seed?: number | null;
}

export interface EntryRow {
  entryId: string;
  athleteId: string;
  name: string;
  contingent: string | null;
  contingentId: string | null;
  seed: number | null;
  status: string;
}

export interface MatchRow {
  id: string;
  eventId: string;
  drawId?: string;
  round: number;
  index: number;
  matchNo: number;
  isBronze: boolean;
  label: string;
  a: AthleteRef | null;
  b: AthleteRef | null;
  winner: AthleteRef | null;
  loser: AthleteRef | null;
  status: MatchStatus;
  scoreA: number | null;
  scoreB: number | null;
  result: Record<string, unknown> | null;
  tatami: number | null;
  orderNo: number | null;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt?: string | null;
}

export interface DrawSlot {
  position: number;
  entry: AthleteRef | null;
}

export interface Draw {
  id: string;
  eventId: string;
  version: number;
  status: 'draft' | 'published';
  method: string;
  settings: Record<string, unknown>;
  createdAt: string;
  publishedAt: string | null;
}

export interface EventResult {
  id?: string;
  rank: number;
  medal: Medal | null;
  entryId: string;
  athleteName?: string;
  name?: string;
  contingent: string | null;
}

export interface DrawBundle {
  event: EventSummary;
  draw: Draw | null;
  slots: DrawSlot[];
  matches: MatchRow[];
  results: EventResult[];
  warnings?: string[];
  bracketSize?: number;
  byes?: number;
}

export interface Device {
  id: string;
  name: string;
  tatami: number;
  pairingCode: string;
  status: string;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface ImportedAthlete {
  no?: number | null;
  name: string;
  contingent: string;
}

export interface ImportedEvent {
  name: string;
  discipline: Discipline | null;
  gender: Gender | null;
  ageGroup: string | null;
  weightClass: string | null;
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

export interface ImportSheet {
  name: string;
  eventCount: number;
  athleteCount: number;
  preview: ImportPreview;
}

export interface BracketSheetConfig {
  spreadsheetUrl: string | null;
  webAppUrl: string | null;
  token: string | null;
  hasToken?: boolean;
  configured: boolean;
  lastExportAt: string | null;
}

export interface SheetExportResult {
  ok: boolean;
  sheetName: string;
  gid: number | null;
  spreadsheetUrl: string | null;
  sheetUrl: string | null;
}

export interface SheetExportAllResult {
  ok: boolean;
  exported: number;
  failed: Array<{ eventId: string; eventName: string; error: string }>;
  sheets: Array<{
    eventId: string;
    eventName: string;
    sheetName: string;
    gid: number | null;
    sheetUrl: string | null;
  }>;
  spreadsheetUrl: string | null;
}

export interface PublicCompetition extends Competition {
  eventCount: number;
  athleteCount: number;
}

export interface PublicMatch extends MatchRow {
  eventName: string;
  discipline: Discipline;
}

export interface MedalRow {
  contingent: string;
  contingentId: string | null;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
}

export interface PublicResultRow {
  eventId: string;
  eventName: string;
  rank: number;
  medal: Medal | null;
  athleteName: string;
  contingent: string | null;
}
