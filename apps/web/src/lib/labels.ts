import type { CompetitionRole, Discipline, Gender } from './types';

export function disciplineLabel(value: Discipline): string {
  return value === 'kata' ? 'Kata' : 'Kumite';
}

export function competitionRoleLabel(role: CompetitionRole | string | null | undefined): string {
  if (role === 'owner') return 'Pemilik';
  if (role === 'super_admin') return 'Super admin';
  if (role === 'admin') return 'Admin';
  return 'Panitia';
}

export function competitionRoleTone(
  role: CompetitionRole | string | null | undefined,
): 'ink' | 'blue' | 'gold' | 'neutral' {
  if (role === 'owner') return 'ink';
  if (role === 'super_admin') return 'gold';
  if (role === 'admin') return 'blue';
  return 'neutral';
}

export function genderLabel(value: Gender | string | null | undefined): string {
  if (value === 'male') return 'Putra';
  if (value === 'female') return 'Putri';
  if (value === 'mixed') return 'Campuran';
  return '—';
}

export function eventMeta(event: {
  discipline?: string;
  gender?: string;
  ageGroup?: string | null;
  weightClass?: string | null;
}): string {
  return [
    event.ageGroup,
    disciplineLabel((event.discipline as Discipline) ?? 'kata'),
    event.gender ? genderLabel(event.gender) : null,
    event.weightClass,
  ]
    .filter(Boolean)
    .join(' • ');
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (Math.abs(minutes) < 1) return 'baru saja';
  if (Math.abs(minutes) < 60) return `${minutes} menit lalu`;
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return `${hours} jam lalu`;
  const days = Math.round(hours / 24);
  return `${days} hari lalu`;
}
