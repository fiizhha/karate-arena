import { CircleDot, Medal as MedalIcon } from 'lucide-react';
import { Badge } from './ui';
import { competitionRoleLabel, competitionRoleTone } from '../lib/labels';
import type { CompetitionRole, EventStatus, MatchStatus, Medal } from '../lib/types';

export function CompetitionRoleBadge({
  role,
}: {
  role: CompetitionRole | string | null | undefined;
}) {
  if (!role) return null;
  return <Badge tone={competitionRoleTone(role)}>{competitionRoleLabel(role)}</Badge>;
}

export function EventStatusBadge({ status }: { status: EventStatus | string }) {
  const map: Record<string, { label: string; tone: 'neutral' | 'blue' | 'green' | 'amber' | 'ink' }> = {
    draft: { label: 'Draf', tone: 'neutral' },
    open: { label: 'Pendaftaran', tone: 'blue' },
    drawn: { label: 'Bagan Terbit', tone: 'ink' },
    running: { label: 'Berjalan', tone: 'amber' },
    completed: { label: 'Selesai', tone: 'green' },
  };
  const item = map[status] ?? { label: status, tone: 'neutral' as const };
  return <Badge tone={item.tone}>{item.label}</Badge>;
}

export function MatchStatusBadge({ status }: { status: MatchStatus | string }) {
  if (status === 'live') {
    return (
      <Badge tone="red">
        <CircleDot className="size-3 animate-pulse" /> Live
      </Badge>
    );
  }
  const map: Record<string, { label: string; tone: 'neutral' | 'blue' | 'green' | 'amber' | 'ink' }> = {
    pending: { label: 'Menunggu', tone: 'neutral' },
    ready: { label: 'Siap', tone: 'blue' },
    completed: { label: 'Selesai', tone: 'green' },
    walkover: { label: 'Menunggu', tone: 'neutral' },
    empty: { label: 'Menunggu', tone: 'neutral' },
  };
  const item = map[status] ?? { label: status, tone: 'neutral' as const };
  return <Badge tone={item.tone}>{item.label}</Badge>;
}

export function DrawStatusBadge({ status }: { status: string | null | undefined }) {
  if (status === 'published') return <Badge tone="green">Terbit</Badge>;
  if (status === 'draft') return <Badge tone="amber">Draf</Badge>;
  return <Badge tone="neutral">Belum diundi</Badge>;
}

export function DeviceStatusBadge({ status }: { status: string }) {
  return status === 'paired' ? (
    <Badge tone="green">
      <span className="size-1.5 rounded-full bg-jade" aria-hidden="true" /> Terhubung
    </Badge>
  ) : (
    <Badge tone="amber">
      <span className="size-1.5 rounded-full bg-gold" aria-hidden="true" /> Belum terpasang
    </Badge>
  );
}

export function MedalBadge({ medal }: { medal: Medal | null | undefined }) {
  if (!medal) return <Badge tone="neutral">—</Badge>;
  const map = {
    gold: { label: 'Emas', tone: 'gold' as const },
    silver: { label: 'Perak', tone: 'neutral' as const },
    bronze: { label: 'Perunggu', tone: 'amber' as const },
  };
  const item = map[medal];
  return (
    <Badge tone={item.tone}>
      <MedalIcon className="size-3" /> {item.label}
    </Badge>
  );
}
