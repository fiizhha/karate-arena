import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  LayoutGrid,
  MapPin,
  Medal as MedalIcon,
  MonitorSmartphone,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Sheet,
  ShieldCheck,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Users,
  Wand2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { formatDate, isFestivalEvent } from '@karate/core';
import { api, formatApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { useRoom } from '../lib/socket';
import { eventMeta, genderLabel, relativeTime } from '../lib/labels';
import type {
  Athlete,
  BracketSheetConfig,
  Competition,
  Contingent,
  Device,
  EventSummary,
  MedalRow,
  SheetExportAllResult,
} from '../lib/types';
import { AthleteModal } from '../components/AthleteModal';
import { BracketSheetDialog } from '../components/BracketSheetDialog';
import { CreateEventModal } from '../components/CreateEventModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FESTIVAL_STANDINGS_NOTE, FestivalMedalList } from '../components/FestivalMedalTable';
import { DrawStatusBadge, DeviceStatusBadge, EventStatusBadge, MedalBadge } from '../components/StatusBadge';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  ProgressBar,
  Select,
  Spinner,
  StatCard,
  Tabs,
  buttonClass,
} from '../components/ui';

interface CompetitionResponse {
  competition: Competition;
  events: EventSummary[];
}

interface ScheduleMatch {
  matchId: string;
  eventId: string;
  eventName: string;
  discipline: string;
  round: number;
  matchNo: number;
  isBronze: boolean;
  status: string;
  tatami: number | null;
  orderNo: number | null;
  startedAt: string | null;
}

interface ScheduleEventBlock {
  eventId: string;
  eventName: string;
  matches: ScheduleMatch[];
  orderNo: number;
}

/** Group a tatami queue into contiguous event blocks in running order. */
function buildEventBlocks(matches: ScheduleMatch[]): ScheduleEventBlock[] {
  const blocks = new Map<string, ScheduleEventBlock>();
  for (const match of matches) {
    const block = blocks.get(match.eventId);
    if (block) {
      block.matches.push(match);
      block.orderNo = Math.min(block.orderNo, match.orderNo ?? block.orderNo);
      continue;
    }
    blocks.set(match.eventId, {
      eventId: match.eventId,
      eventName: match.eventName,
      matches: [match],
      orderNo: match.orderNo ?? Number.MAX_SAFE_INTEGER,
    });
  }
  return [...blocks.values()]
    .sort((a, b) => a.orderNo - b.orderNo)
    .map((block) => ({
      ...block,
      matches: [...block.matches].sort(
        (a, b) => (a.orderNo ?? 0) - (b.orderNo ?? 0) || a.matchNo - b.matchNo,
      ),
    }));
}

type EventCategoryFilter = 'all' | 'kata' | 'kumite' | 'festival-kata' | 'festival-kumite';

function isFestivalSummary(event: EventSummary) {
  return event.format === 'festival' || isFestivalEvent(event);
}

function eventCategory(event: EventSummary): Exclude<EventCategoryFilter, 'all'> {
  if (isFestivalSummary(event)) {
    return event.discipline === 'kata' ? 'festival-kata' : 'festival-kumite';
  }
  return event.discipline;
}

const TAB_ITEMS = [
  { value: 'ringkasan', label: 'Ringkasan' },
  { value: 'nomor', label: 'Nomor Pertandingan' },
  { value: 'peserta', label: 'Peserta' },
  { value: 'jadwal', label: 'Jadwal' },
  { value: 'perangkat', label: 'Perangkat' },
  { value: 'pengaturan', label: 'Pengaturan' },
];

const TATAMI_OPTIONS = Array.from({ length: 20 }, (_value, index) => index + 1);

function matchesEventSearch(event: EventSummary, term: string) {
  return (
    event.name.toLowerCase().includes(term) ||
    (event.code ?? '').toLowerCase().includes(term) ||
    eventMeta(event).toLowerCase().includes(term)
  );
}

export function CompetitionPage() {
  const { competitionId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') ?? 'ringkasan';
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [athleteModalOpen, setAthleteModalOpen] = useState(false);
  const [editingAthlete, setEditingAthlete] = useState<Athlete | null>(null);
  const [deleteAthlete, setDeleteAthlete] = useState<Athlete | null>(null);
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [deleteDevice, setDeleteDevice] = useState<Device | null>(null);
  const [deleteCompetitionOpen, setDeleteCompetitionOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [eventSearch, setEventSearch] = useState('');
  const [scheduleSearch, setScheduleSearch] = useState('');
  const [scheduleTatamiFilter, setScheduleTatamiFilter] = useState('all');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetSelection, setResetSelection] = useState({
    schedule: false,
    results: false,
    draws: false,
  });
  const [contingentFilter, setContingentFilter] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<EventCategoryFilter>('all');
  const [deviceForm, setDeviceForm] = useState({ name: '', tatami: '1' });
  const [exporting, setExporting] = useState(false);
  const [sheetDialogOpen, setSheetDialogOpen] = useState(false);
  const [lastSheetExport, setLastSheetExport] = useState<SheetExportAllResult | null>(null);
  const [exportingEventId, setExportingEventId] = useState<string | null>(null);
  const [settingsForm, setSettingsForm] = useState({
    name: '',
    venue: '',
    city: '',
    organizer: '',
    startDate: '',
    endDate: '',
    status: 'open',
  });

  const setTab = (value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    setSearchParams(next, { replace: true });
  };

  const competitionQuery = useQuery({
    queryKey: ['competition', competitionId],
    queryFn: () => api<CompetitionResponse>(`/competitions/${competitionId}`),
    enabled: Boolean(competitionId),
  });
  const competition = competitionQuery.data?.competition;
  const events = competitionQuery.data?.events ?? [];

  const athletesQuery = useQuery({
    queryKey: ['athletes', competitionId],
    queryFn: () =>
      api<{ athletes: Athlete[] }>(`/competitions/${competitionId}/athletes`),
    enabled: Boolean(competitionId) && (tab === 'peserta' || tab === 'ringkasan'),
  });
  const contingentsQuery = useQuery({
    queryKey: ['contingents', competitionId],
    queryFn: () =>
      api<{ contingents: Contingent[] }>(`/competitions/${competitionId}/contingents`),
    enabled: Boolean(competitionId) && tab === 'peserta',
  });
  const devicesQuery = useQuery({
    queryKey: ['devices', competitionId],
    queryFn: () => api<{ devices: Device[] }>(`/competitions/${competitionId}/devices`),
    enabled: Boolean(competitionId) && tab === 'perangkat',
  });
  const scheduleQuery = useQuery({
    queryKey: ['schedule', competitionId],
    queryFn: () =>
      api<{ matches: ScheduleMatch[] }>(`/competitions/${competitionId}/schedule`),
    enabled: Boolean(competitionId) && tab === 'jadwal',
  });
  const publicQuery = useQuery({
    queryKey: ['public-competition', competition?.slug],
    queryFn: () =>
      api<{
        medalTable: MedalRow[];
        festivalMedalTable?: MedalRow[];
        events: EventSummary[];
      }>(`/public/competitions/${competition?.slug}`),
    enabled: Boolean(competition?.slug) && tab === 'ringkasan',
  });
  const bracketSheetQuery = useQuery({
    queryKey: ['bracket-sheet', competitionId],
    queryFn: () =>
      api<{ config: BracketSheetConfig }>(`/competitions/${competitionId}/bracket-sheet`),
    enabled: Boolean(competitionId) && tab === 'pengaturan',
  });
  const bracketSheetConfig = bracketSheetQuery.data?.config;

  useEffect(() => {
    if (!competition) return;
    setSettingsForm({
      name: competition.name,
      venue: competition.venue ?? '',
      city: competition.city ?? '',
      organizer: competition.organizer ?? '',
      startDate: competition.startDate ?? '',
      endDate: competition.endDate ?? '',
      status: competition.status,
    });
    document.title = `${competition.name} — Tatami Arena`;
  }, [competition]);

  const athletes = athletesQuery.data?.athletes ?? [];
  const contingents = contingentsQuery.data?.contingents ?? [];
  const devices = devicesQuery.data?.devices ?? [];

  const filteredAthletes = useMemo(() => {
    const term = search.trim().toLowerCase();
    return athletes.filter((athlete) => {
      if (contingentFilter && athlete.contingentId !== contingentFilter) return false;
      if (!term) return true;
      return (
        athlete.name.toLowerCase().includes(term) ||
        (athlete.contingentName ?? '').toLowerCase().includes(term)
      );
    });
  }, [athletes, search, contingentFilter]);

  const filteredEvents = useMemo(() => {
    const term = eventSearch.trim().toLowerCase();
    return events.filter((event) => {
      if (disciplineFilter !== 'all' && eventCategory(event) !== disciplineFilter) return false;
      return !term || matchesEventSearch(event, term);
    });
  }, [events, disciplineFilter, eventSearch]);

  const scheduleGroups = useMemo(() => {
    const matches = scheduleQuery.data?.matches ?? [];
    const groups = new Map<number, { events: EventSummary[]; matches: ScheduleMatch[] }>();
    const groupFor = (tatami: number) => {
      let group = groups.get(tatami);
      if (!group) {
        group = { events: [], matches: [] };
        groups.set(tatami, group);
      }
      return group;
    };
    for (const event of events) {
      if (event.tatami == null) continue;
      groupFor(event.tatami).events.push(event);
    }
    for (const match of matches) {
      if (match.tatami == null) continue;
      groupFor(match.tatami).matches.push(match);
    }
    return [...groups.entries()].sort((a, b) => a[0] - b[0]);
  }, [events, scheduleQuery.data]);

  const unplacedEvents = useMemo(() => events.filter((event) => event.tatami == null), [events]);

  const scheduleTatamiOptions = useMemo(
    () => scheduleGroups.map(([tatami]) => tatami),
    [scheduleGroups],
  );
  const activeScheduleTatami = scheduleTatamiOptions.some(
    (tatami) => String(tatami) === scheduleTatamiFilter,
  )
    ? scheduleTatamiFilter
    : 'all';
  const scheduleSearchTerm = scheduleSearch.trim().toLowerCase();
  const visibleScheduleGroups = useMemo(() => {
    const scopedGroups =
      activeScheduleTatami === 'all'
        ? scheduleGroups
        : scheduleGroups.filter(([tatami]) => String(tatami) === activeScheduleTatami);
    if (!scheduleSearchTerm) return scopedGroups;
    return scopedGroups
      .map(([tatami, group]) => {
        const matchingEvents = group.events.filter((event) =>
          matchesEventSearch(event, scheduleSearchTerm),
        );
        const matchingIds = new Set(matchingEvents.map((event) => event.id));
        const matchingMatches = group.matches.filter(
          (match) =>
            matchingIds.has(match.eventId) ||
            match.eventName.toLowerCase().includes(scheduleSearchTerm),
        );
        return [tatami, { events: matchingEvents, matches: matchingMatches }] as const;
      })
      .filter(([, group]) => group.events.length > 0 || group.matches.length > 0);
  }, [scheduleGroups, scheduleSearchTerm, activeScheduleTatami]);

  const visibleUnplacedEvents = useMemo(() => {
    if (activeScheduleTatami !== 'all') return [];
    if (!scheduleSearchTerm) return unplacedEvents;
    return unplacedEvents.filter((event) => matchesEventSearch(event, scheduleSearchTerm));
  }, [unplacedEvents, scheduleSearchTerm, activeScheduleTatami]);

  useRoom(competition?.slug ? `comp:${competition.slug}` : null, {
    'schedule:update': () => {
      void queryClient.invalidateQueries({ queryKey: ['schedule', competitionId] });
    },
    'match:update': () => {
      void queryClient.invalidateQueries({ queryKey: ['schedule', competitionId] });
      void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
    },
    'draw:update': () => {
      void queryClient.invalidateQueries({ queryKey: ['schedule', competitionId] });
      void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
    },
  });

  const stats = useMemo(() => {
    const drawn = events.filter((event) => event.drawStatus === 'published').length;
    const running = events.filter((event) => event.status === 'running').length;
    const completedMatches = events.reduce((sum, event) => sum + (event.completedCount ?? 0), 0);
    const totalMatches = events.reduce((sum, event) => sum + (event.matchCount ?? 0), 0);
    return { drawn, running, completedMatches, totalMatches };
  }, [events]);

  const invalidateCompetition = () => {
    void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
    void queryClient.invalidateQueries({ queryKey: ['competitions'] });
  };

  const invalidateSchedule = () => {
    void queryClient.invalidateQueries({ queryKey: ['schedule', competitionId] });
    void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
    void queryClient.invalidateQueries({ queryKey: ['draw'] });
  };

  const deleteAthleteMutation = useMutation({
    mutationFn: (athleteId: string) => api(`/athletes/${athleteId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['athletes', competitionId] });
      void queryClient.invalidateQueries({ queryKey: ['contingents', competitionId] });
      invalidateCompetition();
      toast('Atlet dihapus.', { tone: 'success' });
      setDeleteAthlete(null);
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const createDeviceMutation = useMutation({
    mutationFn: () =>
      api<{ device: Device }>(`/competitions/${competitionId}/devices`, {
        method: 'POST',
        body: JSON.stringify({
          name: deviceForm.name.trim(),
          tatami: Number(deviceForm.tatami) || 1,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['devices', competitionId] });
      setDeviceModalOpen(false);
      setDeviceForm({ name: '', tatami: '1' });
      toast('Perangkat ditambahkan. Masukkan kode pairing di aplikasi desktop.', {
        tone: 'success',
      });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const regenerateMutation = useMutation({
    mutationFn: (deviceId: string) =>
      api<{ device: Device }>(`/devices/${deviceId}/regenerate`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['devices', competitionId] });
      toast('Kode pairing baru dibuat.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const deleteDeviceMutation = useMutation({
    mutationFn: (deviceId: string) => api(`/devices/${deviceId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['devices', competitionId] });
      setDeleteDevice(null);
      toast('Perangkat dihapus.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const settingsMutation = useMutation({
    mutationFn: () =>
      api<{ competition: Competition }>(`/competitions/${competitionId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: settingsForm.name.trim(),
          venue: settingsForm.venue.trim() || null,
          city: settingsForm.city.trim() || null,
          organizer: settingsForm.organizer.trim() || null,
          startDate: settingsForm.startDate || null,
          endDate: settingsForm.endDate || null,
          status: settingsForm.status,
        }),
      }),
    onSuccess: () => {
      invalidateCompetition();
      toast('Pengaturan kompetisi disimpan.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const resetCompetitionMutation = useMutation({
    mutationFn: (selection: typeof resetSelection) =>
      api<{
        ok: boolean;
        scheduleCleared: number;
        resultsReset: number;
        drawsReset: number;
      }>(`/competitions/${competitionId}/reset`, {
        method: 'POST',
        body: JSON.stringify(selection),
      }),
    onSuccess: (_data, selection) => {
      const labels = [
        selection.schedule ? 'jadwal' : null,
        selection.results ? 'hasil pertandingan' : null,
        selection.draws ? 'bagan' : null,
      ].filter((label): label is string => Boolean(label));
      invalidateCompetition();
      invalidateSchedule();
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
      void queryClient.invalidateQueries({ queryKey: ['public-competition'] });
      void queryClient.invalidateQueries({ queryKey: ['public-schedule'] });
      void queryClient.invalidateQueries({ queryKey: ['public-live'] });
      void queryClient.invalidateQueries({ queryKey: ['public-results'] });
      void queryClient.invalidateQueries({ queryKey: ['public-bracket'] });
      setResetOpen(false);
      setResetSelection({ schedule: false, results: false, draws: false });
      toast(`Reset selesai: ${labels.join(', ')}.`, { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const deleteCompetitionMutation = useMutation({
    mutationFn: () => api(`/competitions/${competitionId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
      toast('Kompetisi dihapus.', { tone: 'success' });
      navigate('/');
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const placeEventMutation = useMutation({
    mutationFn: ({
      eventId,
      eventName,
      tatami,
    }: {
      eventId: string;
      eventName: string;
      tatami: number | null;
    }) =>
      api(`/events/${eventId}`, {
        method: 'PATCH',
        body: JSON.stringify({ tatami }),
      }),
    onSuccess: (_data, variables) => {
      invalidateSchedule();
      toast(
        variables.tatami == null
          ? `${variables.eventName} dilepas dari tatami.`
          : `Tatami ${variables.tatami} untuk nomor ${variables.eventName} berhasil ditambahkan.`,
        { tone: 'success' },
      );
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const reorderMutation = useMutation({
    mutationFn: ({ tatami, matchIds }: { tatami: number; matchIds: string[] }) =>
      api(`/competitions/${competitionId}/schedule/${tatami}`, {
        method: 'PUT',
        body: JSON.stringify({ matchIds }),
      }),
    onSuccess: () => invalidateSchedule(),
    onError: (error) => {
      toast(formatApiError(error), { tone: 'error' });
      void scheduleQuery.refetch();
    },
  });

  const autoOrderMutation = useMutation({
    mutationFn: (tatami: number) =>
      api(`/competitions/${competitionId}/schedule/${tatami}/auto`, { method: 'POST' }),
    onSuccess: (_data, tatami) => {
      invalidateSchedule();
      toast(`Urutan Tatami ${tatami} disusun ulang mengikuti bagan.`, { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const moveEventBlock = (
    tatami: number,
    matches: ScheduleMatch[],
    eventId: string,
    direction: -1 | 1,
  ) => {
    const blocks = buildEventBlocks(matches);
    const index = blocks.findIndex((block) => block.eventId === eventId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[target]] = [next[target], next[index]];
    reorderMutation.mutate({
      tatami,
      matchIds: next.flatMap((block) => block.matches.map((match) => match.matchId)),
    });
  };

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(`${label} disalin ke clipboard.`, { tone: 'success' });
    } catch {
      toast('Browser tidak mengizinkan akses clipboard.', { tone: 'error' });
    }
  };

  const onExport = async () => {
    if (!competition || exportingEventId) return;
    setExporting(true);
    try {
      const result = await api<SheetExportAllResult>(
        `/competitions/${competitionId}/export/sheets`,
        { method: 'POST' },
      );
      setLastSheetExport(result);
      void queryClient.invalidateQueries({ queryKey: ['bracket-sheet', competitionId] });
      if (result.failed.length > 0) {
        toast(`${result.exported} nomor diekspor, ${result.failed.length} gagal.`, {
          tone: 'error',
          description: result.failed
            .slice(0, 2)
            .map((item) => `${item.eventName}: ${item.error}`)
            .join(' · '),
        });
      } else {
        toast(`${result.exported} nomor diekspor ke Google Sheets.`, { tone: 'success' });
      }
    } catch (error) {
      toast(formatApiError(error), { tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const onExportEvent = async (event: EventSummary) => {
    if (exportingEventId || exporting) return;
    setExportingEventId(event.id);
    try {
      const result = await api<{
        ok: boolean;
        sheetName: string;
        sheetUrl: string | null;
        spreadsheetUrl: string | null;
      }>(`/events/${event.id}/export/sheets`, { method: 'POST' });
      void queryClient.invalidateQueries({ queryKey: ['bracket-sheet', competitionId] });
      toast(`Bagan ${event.name} dikirim ke spreadsheet panitia.`, {
        tone: 'success',
        description: `Tab "${result.sheetName}" sudah diperbarui.`,
      });
    } catch (error) {
      toast(formatApiError(error), { tone: 'error' });
    } finally {
      setExportingEventId(null);
    }
  };

  if (competitionQuery.isLoading) {
    return (
      <div className="grid place-items-center rounded-2xl border border-line bg-white/60 py-24">
        <Spinner className="size-8" />
      </div>
    );
  }

  if (competitionQuery.isError || !competition) {
    return (
      <div className="space-y-4">
        <Link to="/" className={buttonClass('secondary', 'sm')}>
          <ArrowLeft className="size-4" /> Kembali
        </Link>
        <EmptyState
          icon={Trophy}
          title="Kompetisi tidak ditemukan"
          description={formatApiError(competitionQuery.error)}
          action={
            <Button onClick={() => void competitionQuery.refetch()} icon={RefreshCw}>
              Coba lagi
            </Button>
          }
        />
      </div>
    );
  }

  const publicUrl = `${window.location.origin}/live/${competition.slug}`;
  const resetOptions = [
    {
      key: 'schedule' as const,
      title: 'Reset jadwal & antrean tatami',
      description:
        'Melepas semua nomor dari tatami dan menghapus urutan giliran. Bagan dan hasil pertandingan tidak berubah.',
    },
    {
      key: 'results' as const,
      title: 'Reset hasil pertandingan',
      description:
        'Menghapus skor, pemenang, dan medali. Bagan, peserta, penempatan tatami, serta urutan giliran tetap; seluruh pertandingan kembali ke babak awal.',
    },
    {
      key: 'draws' as const,
      title: 'Reset bagan (kembali belum diundi)',
      description:
        'Menghapus semua bagan dan hasil. Peserta tetap tersimpan dan semua nomor kembali belum diundi.',
    },
  ];
  const hasResetSelection =
    resetSelection.schedule || resetSelection.results || resetSelection.draws;

  return (
    <div className="space-y-6">
      <PageHeader
        back={
          <Link to="/" className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-ink">
            <ArrowLeft className="size-3.5" /> Dashboard
          </Link>
        }
        eyebrow={
          <span className="inline-flex flex-wrap items-center gap-2">
            Workspace kompetisi
            <EventStatusBadge status={competition.status} />
          </span>
        }
        title={competition.name}
        description={
          <span className="flex flex-wrap items-start gap-x-4 gap-y-1">
            <span className="inline-flex min-w-0 max-w-full items-start gap-1.5">
              <CalendarDays className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
              <span className="min-w-0 break-words">
                {formatDate(competition.startDate)}
                {competition.endDate ? ` — ${formatDate(competition.endDate)}` : ''}
              </span>
            </span>
            <span className="inline-flex min-w-0 max-w-full items-start gap-1.5">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
              <span className="min-w-0 break-words">
                {[competition.venue, competition.city].filter(Boolean).join(', ') ||
                  'Lokasi belum diisi'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-3.5 shrink-0 text-slate-400" />
              {competition.athleteCount ?? 0} atlet
            </span>
          </span>
        }
        actions={
          <>
            <Link to={`/kompetisi/${competitionId}/import`}>
              <Button variant="secondary" icon={FileSpreadsheet}>
                Impor peserta
              </Button>
            </Link>
            <Button
              variant="secondary"
              icon={Sheet}
              loading={exporting}
              disabled={Boolean(exportingEventId)}
              onClick={onExport}
            >
              Export ke Sheets
            </Button>
            <Button icon={Plus} onClick={() => setEventModalOpen(true)}>
              Tambah nomor
            </Button>
          </>
        }
      />

      {lastSheetExport ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-emerald-700 ring-1 ring-emerald-200">
            <Sheet className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-emerald-900">
              {lastSheetExport.exported} nomor diekspor ke Google Sheets
            </p>
            <p className="text-[11px] text-emerald-800/80">
              {lastSheetExport.failed.length > 0
                ? `${lastSheetExport.failed.length} nomor gagal: ${lastSheetExport.failed
                    .slice(0, 3)
                    .map((item) => item.eventName)
                    .join(', ')}.`
                : 'Setiap nomor mendapat tab sendiri di spreadsheet panitia.'}
            </p>
          </div>
          {lastSheetExport.spreadsheetUrl ? (
            <a
              href={lastSheetExport.spreadsheetUrl}
              target="_blank"
              rel="noreferrer"
              className={buttonClass('secondary', 'sm')}
            >
              Buka spreadsheet <ArrowUpRight className="size-3.5" />
            </a>
          ) : null}
        </div>
      ) : null}

      <Card className="overflow-hidden p-0">
        <Tabs
          items={TAB_ITEMS.map((item) =>
            item.value === 'nomor'
              ? { ...item, count: events.length }
              : item.value === 'peserta'
                ? { ...item, count: competition.athleteCount ?? 0 }
                : item,
          )}
          value={tab}
          onChange={setTab}
          className="px-3 pt-1 sm:px-5"
        />
      </Card>

      {tab === 'ringkasan' ? (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Nomor pertandingan" value={events.length} icon={ClipboardList} tone="ink" />
            <StatCard label="Atlet terdaftar" value={competition.athleteCount ?? 0} icon={Users} tone="ao" />
            <StatCard label="Bagan terbit" value={stats.drawn} icon={LayoutGrid} tone="aka" hint={`${events.length - stats.drawn} belum diundi`} />
            <StatCard label="Pertandingan selesai" value={stats.completedMatches} icon={Activity} tone="green" hint={`dari ${stats.totalMatches} pertandingan`} />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <Card className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="eyebrow">Progres nomor</p>
                  <h2 className="mt-1 break-words font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                    Status pertandingan
                  </h2>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setTab('nomor')} className="shrink-0">
                  Lihat semua
                </Button>
              </div>
              <div className="mt-4 space-y-3">
                {events.length === 0 ? (
                  <EmptyState
                    icon={ClipboardList}
                    title="Belum ada nomor"
                    description="Tambahkan nomor pertandingan untuk mulai mendaftarkan peserta."
                    action={<Button size="sm" icon={Plus} onClick={() => setEventModalOpen(true)}>Tambah nomor</Button>}
                  />
                ) : (
                  events.slice(0, 5).map((event) => {
                    const total = event.matchCount ?? 0;
                    const done = event.completedCount ?? 0;
                    const percent = total > 0 ? (done / total) * 100 : 0;
                    return (
                      <Link
                        key={event.id}
                        to={`/kompetisi/${competitionId}/nomor/${event.id}`}
                        className="group block rounded-xl border border-line bg-paper-soft/55 p-3.5 transition hover:border-slate-300 hover:bg-white"
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={clsx(
                              'mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl',
                              event.discipline === 'kata'
                                ? 'bg-violet-50 text-violet-600'
                                : 'bg-red-50 text-aka',
                            )}
                          >
                            {event.discipline === 'kata' ? <Sparkles className="size-4" /> : <Swords className="size-4" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="min-w-0 break-words text-[12.5px] font-semibold leading-snug text-ink">
                                {event.name}
                              </p>
                              <EventStatusBadge status={event.status} />
                            </div>
                            <p className="mt-0.5 break-words text-[10.5px] text-slate-500">
                              {eventMeta(event)} • {event.entryCount ?? 0} peserta
                            </p>
                            <div className="mt-2 flex items-center gap-3">
                              <ProgressBar value={percent} className="flex-1" />
                              <span className="text-[10px] font-semibold tabular-nums text-slate-500">
                                {done}/{total}
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="mt-2 size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-ink" />
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </Card>

            <div className="min-w-0 space-y-5">
              <Card className="relative overflow-hidden bg-ink p-4 text-white sm:p-5">
                <div className="absolute inset-0 texture-weave opacity-40" />
                <div className="relative">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
                    Halaman publik
                  </p>
                  <h2 className="mt-1 break-words font-display text-2xl font-semibold uppercase tracking-wide">
                    Live untuk penonton
                  </h2>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/55">
                    Bagikan tautan ini agar penonton bisa melihat bagan, jadwal, dan hasil secara langsung.
                  </p>
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/10 bg-white/5 p-2 pl-3">
                    <span className="min-w-0 flex-1 break-all text-[11px] leading-relaxed text-white/70">
                      {publicUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copy(publicUrl, 'Tautan live')}
                      className="shrink-0 rounded-lg bg-white/10 p-1.5 text-white/70 transition hover:bg-white/20 hover:text-white"
                      aria-label="Salin tautan live"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  </div>
                  <Link to={`/live/${competition.slug}`} className={buttonClass('secondary', 'sm', 'mt-3 w-full bg-white text-ink hover:bg-white/90')}>
                    Buka halaman live <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
              </Card>

              <Card className="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="eyebrow">Klasemen</p>
                    <h2 className="mt-1 break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                      Medali kontingen
                    </h2>
                  </div>
                  <Trophy className="size-5 shrink-0 text-gold" />
                </div>
                <div className="mt-3">
                  {publicQuery.isLoading ? (
                    <div className="grid place-items-center py-8"><Spinner /></div>
                  ) : (publicQuery.data?.medalTable?.length ?? 0) === 0 ? (
                    <p className="py-4 text-[11.5px] leading-relaxed text-slate-500">
                      Medali akan muncul otomatis setelah bagan final selesai.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {publicQuery.data?.medalTable.slice(0, 5).map((row, index) => (
                        <div key={row.contingentId ?? row.contingent} className="flex items-center gap-3 rounded-xl border border-line bg-paper-soft/55 px-3 py-2">
                          <span className="grid size-6 place-items-center rounded-sm bg-slate-100 text-[10px] font-bold text-slate-500">
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 break-words text-[11.5px] font-semibold leading-snug text-ink">
                            {row.contingent}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5 text-[10px] font-bold">
                            <span className="text-gold">{row.gold}</span>
                            <span className="text-slate-300">/</span>
                            <span className="text-slate-500">{row.silver}</span>
                            <span className="text-slate-300">/</span>
                            <span className="text-amber-700">{row.bronze}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Card>

              {((publicQuery.data?.festivalMedalTable?.length ?? 0) > 0 ||
                (publicQuery.data?.events ?? []).some((event) => event.format === 'festival')) ? (
                <Card className="p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="eyebrow">Klasemen terpisah</p>
                      <h2 className="mt-1 break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                        Klasemen festival
                      </h2>
                    </div>
                    <MedalIcon className="size-5 shrink-0 text-amber-600" />
                  </div>
                  <div className="mt-3">
                    {(publicQuery.data?.festivalMedalTable?.length ?? 0) === 0 ? (
                      <p className="py-4 text-[11.5px] leading-relaxed text-slate-500">
                        Medali festival akan tampil otomatis setelah nomor festival selesai.
                      </p>
                    ) : (
                      <FestivalMedalList rows={publicQuery.data?.festivalMedalTable ?? []} limit={10} />
                    )}
                    <p className="mt-3 border-t border-line/60 pt-2.5 text-[10.5px] leading-relaxed text-slate-500">
                      {FESTIVAL_STANDINGS_NOTE}
                    </p>
                  </div>
                </Card>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'nomor' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-full sm:basis-auto sm:min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                value={eventSearch}
                onChange={(event) => setEventSearch(event.target.value)}
                placeholder="Cari kelas pertandingan..."
                className="pl-9"
                aria-label="Cari kelas pertandingan"
              />
            </div>
            <div className="w-full sm:w-[190px]">
              <Select
                value={disciplineFilter}
                onChange={(event) =>
                  setDisciplineFilter(event.target.value as EventCategoryFilter)
                }
                aria-label="Kategori pertandingan"
              >
                <option value="all">Semua kategori</option>
                <option value="kata">Kata</option>
                <option value="kumite">Kumite</option>
                <option value="festival-kata">Festival Kata</option>
                <option value="festival-kumite">Festival Kumite</option>
              </Select>
            </div>
            <Button size="sm" icon={Plus} onClick={() => setEventModalOpen(true)}>
              Tambah nomor
            </Button>
          </div>

          {filteredEvents.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={events.length === 0 ? 'Belum ada nomor pertandingan' : 'Kelas tidak ditemukan'}
              description={
                events.length === 0
                  ? 'Buat nomor Kata atau Kumite, lalu daftarkan peserta dari database atlet atau impor spreadsheet.'
                  : 'Coba kata kunci lain atau ubah kategori pertandingan.'
              }
              action={
                events.length === 0 ? (
                  <Button icon={Plus} onClick={() => setEventModalOpen(true)}>
                    Tambah nomor
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {filteredEvents.map((event) => {
                const total = event.matchCount ?? 0;
                const done = event.completedCount ?? 0;
                const percent = total > 0 ? (done / total) * 100 : 0;
                return (
                  <Card key={event.id} className="group p-4 transition hover:border-slate-300">
                    <div className="flex items-start gap-3">
                      <span
                        className={clsx(
                          'grid size-11 shrink-0 place-items-center rounded-xl',
                          event.discipline === 'kata' ? 'bg-violet-50 text-violet-600' : 'bg-red-50 text-aka',
                        )}
                      >
                        {event.discipline === 'kata' ? <Sparkles className="size-5" /> : <Swords className="size-5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={event.discipline === 'kata' ? 'violet' : 'red'}>
                            {event.discipline === 'kata' ? 'Kata' : 'Kumite'}
                          </Badge>
                          {isFestivalSummary(event) ? (
                            <Badge tone="amber">Festival</Badge>
                          ) : null}
                          <DrawStatusBadge status={event.drawStatus} />
                          <EventStatusBadge status={event.status} />
                        </div>
                        <h3 className="mt-1.5 break-words font-display text-[20px] font-semibold uppercase leading-tight tracking-wide text-ink">
                          {event.name}
                        </h3>
                        <p className="mt-0.5 break-words text-[10.5px] text-slate-500">
                          {eventMeta(event)}
                        </p>
                      </div>
                      <span className="shrink-0 font-display text-2xl font-semibold text-slate-300">
                        {String(event.entryCount ?? 0).padStart(2, '0')}
                      </span>
                    </div>

                    <div className="mt-3.5 flex items-center gap-3">
                      <ProgressBar value={percent} className="flex-1" />
                      <span className="text-[10px] font-semibold tabular-nums text-slate-500">
                        {done}/{total} match
                      </span>
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                      <Link
                        to={`/kompetisi/${competitionId}/nomor/${event.id}`}
                        className={buttonClass('primary', 'sm')}
                      >
                        Kelola nomor <ChevronRight className="size-3.5" />
                      </Link>
                      <Link
                        to={`/kompetisi/${competitionId}/nomor/${event.id}?tab=peserta`}
                        className={buttonClass('secondary', 'sm')}
                      >
                        Peserta
                      </Link>
                      <button
                        type="button"
                        onClick={() => void onExportEvent(event)}
                        disabled={Boolean(exportingEventId) || exporting}
                        className="ml-auto rounded-lg p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                        title="Export ke Google Sheets"
                        aria-label="Export ke Google Sheets"
                      >
                        {exportingEventId === event.id ? (
                          <Spinner className="size-4" />
                        ) : (
                          <Sheet className="size-4" />
                        )}
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'peserta' ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 basis-full sm:basis-auto sm:min-w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Cari atlet atau kontingen..."
                  className="pl-9"
                />
              </div>
              <Select
                value={contingentFilter}
                onChange={(event) => setContingentFilter(event.target.value)}
                className="w-full sm:w-auto sm:min-w-[170px]"
              >
                <option value="">Semua kontingen</option>
                {contingents.map((contingent) => (
                  <option key={contingent.id} value={contingent.id}>
                    {contingent.name}
                  </option>
                ))}
              </Select>
              <Button
                icon={Plus}
                onClick={() => {
                  setEditingAthlete(null);
                  setAthleteModalOpen(true);
                }}
              >
                Tambah atlet
              </Button>
            </div>

            {athletesQuery.isLoading ? (
              <div className="grid place-items-center rounded-2xl border border-line bg-white/60 py-20">
                <Spinner className="size-7" />
              </div>
            ) : filteredAthletes.length === 0 ? (
              <EmptyState
                icon={Users}
                title={athletes.length === 0 ? 'Belum ada atlet' : 'Atlet tidak ditemukan'}
                description={
                  athletes.length === 0
                    ? 'Tambahkan atlet manual atau impor dari spreadsheet peserta.'
                    : 'Coba kata kunci lain atau ubah filter kontingen.'
                }
                action={
                  <Button
                    icon={Plus}
                    onClick={() => {
                      setEditingAthlete(null);
                      setAthleteModalOpen(true);
                    }}
                  >
                    Tambah atlet
                  </Button>
                }
              />
            ) : (
              <>
                <div className="table-wrap hidden md:block">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Atlet</th>
                        <th>Kontingen</th>
                        <th>Gender</th>
                        <th>Nomor</th>
                        <th className="text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAthletes.map((athlete) => (
                        <tr key={athlete.id}>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <Avatar name={athlete.name} size="sm" />
                              <div className="min-w-0">
                                <p className="break-words text-[12px] font-semibold leading-snug text-ink">
                                  {athlete.name}
                                </p>
                                <p className="break-words text-[10px] text-slate-400">
                                  {athlete.bibNo ? `No. dada ${athlete.bibNo}` : 'Tanpa nomor dada'}
                                  {athlete.weight ? ` • ${athlete.weight}` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="break-words text-[11.5px] text-slate-600">
                            {athlete.contingentName ?? '—'}
                          </td>
                          <td className="text-[11.5px] text-slate-600">{genderLabel(athlete.gender)}</td>
                          <td>
                            <Badge tone={(athlete.entryCount ?? 0) > 0 ? 'blue' : 'neutral'}>
                              {athlete.entryCount ?? 0} nomor
                            </Badge>
                          </td>
                          <td>
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAthlete(athlete);
                                  setAthleteModalOpen(true);
                                }}
                                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-ink"
                                aria-label={`Ubah ${athlete.name}`}
                              >
                                <Pencil className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteAthlete(athlete)}
                                className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-aka"
                                aria-label={`Hapus ${athlete.name}`}
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-2 md:hidden">
                  {filteredAthletes.map((athlete) => (
                    <div key={athlete.id} className="rounded-xl border border-line bg-white p-3">
                      <div className="flex items-start gap-2.5">
                        <Avatar name={athlete.name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-[12.5px] font-semibold leading-snug text-ink">
                            {athlete.name}
                          </p>
                          <p className="mt-0.5 break-words text-[11px] text-slate-500">
                            {athlete.contingentName ?? 'Tanpa kontingen'} •{' '}
                            {genderLabel(athlete.gender)}
                          </p>
                          <p className="mt-0.5 break-words text-[10px] text-slate-400">
                            {athlete.bibNo ? `No. dada ${athlete.bibNo}` : 'Tanpa nomor dada'}
                            {athlete.weight ? ` • ${athlete.weight}` : ''}
                          </p>
                          <div className="mt-2">
                            <Badge tone={(athlete.entryCount ?? 0) > 0 ? 'blue' : 'neutral'}>
                              {athlete.entryCount ?? 0} nomor
                            </Badge>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAthlete(athlete);
                              setAthleteModalOpen(true);
                            }}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-ink"
                            aria-label={`Ubah ${athlete.name}`}
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteAthlete(athlete)}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-aka"
                            aria-label={`Hapus ${athlete.name}`}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <Card className="h-fit p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow">Kontingen</p>
                <h2 className="mt-1 break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                  Sebaran atlet
                </h2>
              </div>
              <Users className="size-5 shrink-0 text-slate-400" />
            </div>
            <div className="mt-3 space-y-2">
              {contingents.length === 0 ? (
                <p className="text-[11.5px] leading-relaxed text-slate-500">
                  Kontingen akan muncul otomatis saat Anda menambahkan atlet atau impor peserta.
                </p>
              ) : (
                contingents.map((contingent) => (
                  <button
                    key={contingent.id}
                    type="button"
                    onClick={() =>
                      setContingentFilter(contingentFilter === contingent.id ? '' : contingent.id)
                    }
                    className={clsx(
                      'flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left transition',
                      contingentFilter === contingent.id
                        ? 'border-ink bg-ink text-white'
                        : 'border-line bg-paper-soft/55 hover:border-slate-300',
                    )}
                  >
                    <span className="min-w-0 flex-1 break-words text-left text-[11.5px] font-semibold leading-snug">
                      {contingent.name}
                    </span>
                    <span
                      className={clsx(
                        'shrink-0 rounded-sm px-2 py-0.5 text-[10px] font-bold',
                        contingentFilter === contingent.id
                          ? 'bg-white/15 text-white'
                          : 'bg-slate-100 text-slate-500',
                      )}
                    >
                      {contingent.athleteCount ?? 0}
                    </span>
                  </button>
                ))
              )}
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'jadwal' ? (
        <div className="space-y-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Tatami dan antrean</p>
                <p className="mt-1 text-[12px] text-slate-500">
                  Tempatkan nomor ke tatami, lalu atur urutan giliran nomornya. Bagan yang sudah
                  diundi otomatis masuk antrean; pertandingan bye tidak dijadwalkan.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon={RefreshCw}
                onClick={() => void scheduleQuery.refetch()}
                loading={scheduleQuery.isFetching}
              >
                Muat ulang
              </Button>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="relative w-full max-w-md flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="search"
                  value={scheduleSearch}
                  onChange={(event) => setScheduleSearch(event.target.value)}
                  placeholder="Cari kelas pertandingan..."
                  className="pl-9"
                  aria-label="Cari kelas pertandingan di jadwal"
                />
              </div>
              <div className="w-full sm:w-52">
                <label htmlFor="schedule-tatami-filter" className="field-label">
                  Filter tatami
                </label>
                <Select
                  id="schedule-tatami-filter"
                  value={activeScheduleTatami}
                  onChange={(event) => setScheduleTatamiFilter(event.target.value)}
                  aria-label="Filter tatami"
                >
                  <option value="all">Semua tatami</option>
                  {scheduleTatamiOptions.map((tatami) => (
                    <option key={tatami} value={tatami}>
                      Tatami {tatami}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          {visibleUnplacedEvents.length > 0 ? (
            <Card className="p-4">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
                <div className="min-w-0">
                  <p className="eyebrow">Belum ditempatkan</p>
                  <h3 className="break-words font-display text-lg font-semibold uppercase tracking-wide text-ink">
                    {visibleUnplacedEvents.length} nomor menunggu tatami
                  </h3>
                </div>
              </div>
              <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {visibleUnplacedEvents.map((event) => (
                  <div
                    key={event.id}
                    className="flex min-w-0 items-center gap-2 rounded-xl border border-line bg-paper-soft/55 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[11.5px] font-semibold leading-snug text-ink">
                        {event.name}
                      </p>
                      <p className="break-words text-[9.5px] uppercase tracking-wider text-slate-400">
                        {eventMeta(event)}
                      </p>
                    </div>
                    <select
                      value=""
                      disabled={placeEventMutation.isPending}
                      onChange={(changeEvent) => {
                        const tatami = Number(changeEvent.target.value);
                        if (!tatami) return;
                        placeEventMutation.mutate({ eventId: event.id, eventName: event.name, tatami });
                      }}
                      className="h-8 shrink-0 rounded-lg border border-line bg-white px-2 text-[11px] font-semibold text-slate-600"
                      aria-label={`Tatami untuk ${event.name}`}
                    >
                      <option value="">Pilih tatami</option>
                      {TATAMI_OPTIONS.map((number) => (
                        <option key={number} value={number}>
                          Tatami {number}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          {scheduleQuery.isLoading ? (
            <div className="grid place-items-center rounded-2xl border border-line bg-white/60 py-20">
              <Spinner className="size-7" />
            </div>
          ) : scheduleGroups.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Jadwal belum tersusun"
              description="Terbitkan bagan pada nomor pertandingan, lalu tempatkan nomor ke tatami. Pertandingan akan masuk antrean sesuai urutan bagan."
              action={<Button variant="secondary" onClick={() => setTab('nomor')}>Pilih nomor</Button>}
            />
          ) : visibleScheduleGroups.length === 0 ? (
            visibleUnplacedEvents.length > 0 ? (
              <EmptyState
                icon={MapPin}
                title="Kelas belum ditempatkan"
                description="Hasil pencarian ada di daftar Belum ditempatkan. Pilih tatami untuk memasukkannya ke antrean."
              />
            ) : (
              <EmptyState
                icon={Search}
                title={
                  activeScheduleTatami !== 'all'
                    ? `Kelas tidak ditemukan di Tatami ${activeScheduleTatami}`
                    : 'Kelas tidak ditemukan'
                }
                description={
                  scheduleSearchTerm
                    ? 'Tidak ada nomor yang cocok dengan kata kunci dan filter tatami. Coba kata kunci atau pilih tatami lain.'
                    : 'Tidak ada nomor yang cocok dengan filter tatami. Pilih tatami lain.'
                }
              />
            )
          ) : (
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {visibleScheduleGroups.map(([tatami, group]) => {
                const fullGroup = scheduleGroups.find(
                  ([sourceTatami]) => sourceTatami === tatami,
                )?.[1];
                const fullList = fullGroup?.matches ?? group.matches;
                const list = group.matches;
                const tatamiEvents: Array<[string, string]> =
                  group.events.length > 0
                    ? group.events.map((event) => [event.id, event.name])
                    : [...new Map(list.map((match) => [match.eventId, match.eventName])).entries()];
                const live = fullList.some((match) => match.status === 'live');
                const awaitingDraw = group.events.filter((event) => event.drawStatus !== 'published');
                const eventBlocks = buildEventBlocks(fullList);
                const visibleEventIds = new Set([
                  ...group.events.map((event) => event.id),
                  ...list.map((match) => match.eventId),
                ]);
                const visibleBlocks = eventBlocks.filter((block) =>
                  visibleEventIds.has(block.eventId),
                );
                return (
                  <Card key={tatami} className="flex flex-col p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="eyebrow">Tatami</p>
                        <h3 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                          Tatami {tatami}
                        </h3>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {live ? <Badge tone="red">Live</Badge> : null}
                        <Badge tone="ink">{eventBlocks.length} nomor</Badge>
                      </div>
                    </div>

                    <details className="group mt-2 rounded-xl border border-line bg-paper-soft/40">
                      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
                        <div className="min-w-0 flex-1">
                          <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
                            Kelas di tatami ini
                          </p>
                          <p className="break-words text-[11px] font-semibold text-slate-600">
                            {tatamiEvents.length} nomor · {list.length} pertandingan
                          </p>
                        </div>
                        <span className="shrink-0 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-slate-400 group-open:hidden">
                          Atur
                        </span>
                        <ChevronDown className="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="space-y-1 border-t border-line px-2 py-2">
                        {tatamiEvents.length === 0 ? (
                          <p className="px-1.5 py-1 text-[10px] text-slate-400">
                            Belum ada kelas yang ditempatkan di tatami ini.
                          </p>
                        ) : (
                          tatamiEvents.map(([eventId, eventName]) => (
                            <div
                              key={eventId}
                              className="flex items-center gap-2 rounded-lg border border-line bg-white py-1 pl-2.5 pr-1"
                            >
                              <span className="min-w-0 flex-1 break-words text-[10px] font-semibold uppercase leading-snug tracking-[0.04em] text-slate-600">
                                {eventName}
                              </span>
                              <select
                                value={tatami}
                                disabled={placeEventMutation.isPending || live}
                                onChange={(changeEvent) => {
                                  const next = Number(changeEvent.target.value);
                                  placeEventMutation.mutate({
                                    eventId,
                                    eventName,
                                    tatami: next || null,
                                  });
                                }}
                                className="shrink-0 rounded-md border border-line bg-white px-2 py-1 text-[10px] font-bold tabular-nums text-ink transition hover:border-slate-300 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                                aria-label={`Pindahkan ${eventName}`}
                              >
                                {TATAMI_OPTIONS.map((number) => (
                                  <option key={number} value={number}>
                                    {number}
                                  </option>
                                ))}
                                <option value={0}>Lepas</option>
                              </select>
                            </div>
                          ))
                        )}
                      </div>
                    </details>

                    {awaitingDraw.length > 0 ? (
                      <p className="mt-2 text-[9.5px] leading-relaxed text-slate-400">
                        {awaitingDraw.length} nomor di tatami ini belum diundi — pertandingannya
                        muncul setelah bagan diterbitkan.
                      </p>
                    ) : null}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-slate-400">
                          Urutan giliran
                        </span>
                        <p className="text-[9px] uppercase tracking-wider text-slate-400">
                          Nomor pertandingan
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Wand2}
                        className="shrink-0"
                        loading={autoOrderMutation.isPending && autoOrderMutation.variables === tatami}
                        disabled={live || eventBlocks.length === 0}
                        onClick={() => autoOrderMutation.mutate(tatami)}
                      >
                        Susun otomatis
                      </Button>
                    </div>

                    {visibleBlocks.length === 0 ? (
                      <p className="mt-1 rounded-xl border border-dashed border-line bg-paper-soft px-3 py-4 text-[10.5px] leading-relaxed text-slate-500">
                        {eventBlocks.length === 0
                          ? 'Belum ada pertandingan di tatami ini. Terbitkan undian nomor yang sudah ditempatkan agar pertandingan masuk antrean.'
                          : 'Tidak ada nomor yang cocok dengan pencarian di tatami ini.'}
                      </p>
                    ) : (
                      <div className="mt-1 max-h-[360px] space-y-1.5 overflow-y-auto pr-1">
                        {visibleBlocks.map((block) => {
                          const blockIndex = eventBlocks.findIndex(
                            (item) => item.eventId === block.eventId,
                          );
                          const completedCount = block.matches.filter(
                            (match) => match.status === 'completed' || match.status === 'walkover',
                          ).length;
                          const liveBlock = block.matches.some((match) => match.status === 'live');
                          const readyBlock = block.matches.some((match) => match.status === 'ready');
                          const allDone = completedCount === block.matches.length;
                          const tone = liveBlock
                            ? 'red'
                            : allDone
                              ? 'green'
                              : completedCount > 0 || readyBlock
                                ? 'blue'
                                : 'neutral';
                          const statusLabel = liveBlock
                            ? 'Live'
                            : allDone
                              ? 'Selesai'
                              : completedCount > 0
                                ? `${completedCount}/${block.matches.length}`
                                : readyBlock
                                  ? 'Siap'
                                  : 'Menunggu';
                          return (
                            <div
                              key={block.eventId}
                              className={clsx(
                                'flex items-center gap-2 rounded-xl border px-2.5 py-2',
                                liveBlock
                                  ? 'border-rose-200 bg-rose-50'
                                  : 'border-line bg-paper-soft/55',
                              )}
                            >
                              <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-white text-[10px] font-bold text-slate-500 ring-1 ring-line">
                                {blockIndex + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="break-words text-[11px] font-semibold leading-snug text-ink">
                                  {block.eventName}
                                </p>
                                <p className="text-[9px] uppercase tracking-wider text-slate-400">
                                  {block.matches.length} pertandingan
                                  {completedCount > 0 && !allDone
                                    ? ` · ${completedCount} selesai`
                                    : ''}
                                </p>
                              </div>
                              <Badge tone={tone}>{statusLabel}</Badge>
                              <div className="flex flex-col">
                                <button
                                  type="button"
                                  onClick={() =>
                                    moveEventBlock(tatami, fullList, block.eventId, -1)
                                  }
                                  disabled={
                                    blockIndex === 0 || live || reorderMutation.isPending
                                  }
                                  className="rounded p-0.5 text-slate-400 transition hover:bg-white hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                                  aria-label={`Naikkan ${block.eventName}`}
                                >
                                  <ArrowUp className="size-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    moveEventBlock(tatami, fullList, block.eventId, 1)
                                  }
                                  disabled={
                                    blockIndex === eventBlocks.length - 1 ||
                                    live ||
                                    reorderMutation.isPending
                                  }
                                  className="rounded p-0.5 text-slate-400 transition hover:bg-white hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                                  aria-label={`Turunkan ${block.eventName}`}
                                >
                                  <ArrowDown className="size-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <p className="mt-2 text-[9.5px] leading-relaxed text-slate-400">
                      Urutan giliran mengikuti nomor pertandingan. Gunakan panah untuk
                      memindahkan seluruh nomor beserta pertandingannya. Susun otomatis
                      mengembalikan urutan bagan.
                    </p>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'perangkat' ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow">Papan skor</p>
                <h2 className="mt-1 break-words font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                  Perangkat tatami
                </h2>
              </div>
              <Button icon={Plus} onClick={() => setDeviceModalOpen(true)} className="shrink-0">
                Tambah perangkat
              </Button>
            </div>

            {devicesQuery.isLoading ? (
              <div className="grid place-items-center rounded-2xl border border-line bg-white/60 py-20">
                <Spinner className="size-7" />
              </div>
            ) : devices.length === 0 ? (
              <EmptyState
                icon={MonitorSmartphone}
                title="Belum ada perangkat"
                description="Tambahkan perangkat untuk setiap tatami, lalu pasangkan aplikasi desktop Tatami Arena dengan kode pairing."
                action={<Button icon={Plus} onClick={() => setDeviceModalOpen(true)}>Tambah perangkat</Button>}
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {devices.map((device) => (
                  <Card key={device.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                            {device.name}
                          </h3>
                          <Badge tone="neutral">Tatami {device.tatami}</Badge>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <DeviceStatusBadge status={device.status} />
                          <span className="min-w-0 break-words text-[10px] text-slate-400">
                            {device.lastSeenAt ? `Terakhir aktif ${relativeTime(device.lastSeenAt)}` : 'Belum pernah terhubung'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeleteDevice(device)}
                        className="shrink-0 rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-aka"
                        aria-label={`Hapus ${device.name}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>

                    <div className="mt-4 rounded-xl border border-dashed border-line bg-paper-soft p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">
                            Kode pairing
                          </p>
                          <p className="mt-0.5 break-all font-mono text-lg font-bold tracking-[0.18em] text-ink">
                            {device.pairingCode}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copy(device.pairingCode, 'Kode pairing')}
                          className="shrink-0 rounded-lg border border-line bg-white p-2 text-slate-500 transition hover:text-ink"
                          aria-label="Salin kode pairing"
                        >
                          <Copy className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-start gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={RefreshCw}
                        className="shrink-0"
                        loading={regenerateMutation.isPending && regenerateMutation.variables === device.id}
                        onClick={() => regenerateMutation.mutate(device.id)}
                      >
                        Kode baru
                      </Button>
                      <span className="min-w-0 flex-1 break-words text-[10px] leading-relaxed text-slate-400">
                        {device.status === 'paired' ? 'Putuskan lalu pasangkan ulang.' : 'Masukkan kode di aplikasi desktop.'}
                      </span>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          <Card className="h-fit overflow-hidden p-0">
            <div className="bg-ink p-5 text-white">
              <MonitorSmartphone className="size-6 text-aka" />
              <h3 className="mt-3 font-display text-2xl font-semibold uppercase tracking-wide">
                Cara memasang
              </h3>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/55">
                Aplikasi desktop mengendalikan papan skor dan layar tatami. Pairing hanya perlu sekali.
              </p>
            </div>
            <div className="space-y-4 p-5">
              {[
                { icon: Download, title: 'Buka aplikasi desktop', text: 'Jalankan Tatami Arena di komputer ring.' },
                { icon: Wifi, title: 'Masukkan alamat server', text: 'Gunakan alamat API turnamen Anda.' },
                { icon: KeyRound, title: 'Masukkan kode pairing', text: 'Salin kode perangkat dari kartu di samping.' },
                { icon: ShieldCheck, title: 'Siap digunakan', text: 'Pilih nomor, mulai pertandingan, skor tersinkron.' },
              ].map((step, index) => {
                const Icon = step.icon;
                return (
                  <div key={step.title} className="flex gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">
                      <Icon className="size-4" />
                    </span>
                    <div>
                      <p className="text-[11.5px] font-semibold text-ink">
                        {index + 1}. {step.title}
                      </p>
                      <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">{step.text}</p>
                    </div>
                  </div>
                );
              })}
              <Divider />
              <div className="rounded-xl bg-paper-soft p-3">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Alamat API</p>
                <p className="mt-1 break-all font-mono text-[10.5px] text-slate-600">{window.location.origin}</p>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'pengaturan' ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Card className="p-4 sm:p-5">
            <div className="flex items-start gap-2">
              <Settings2 className="mt-0.5 size-5 shrink-0 text-slate-400" />
              <div className="min-w-0">
                <p className="eyebrow">Identitas</p>
                <h2 className="break-words font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                  Pengaturan kompetisi
                </h2>
              </div>
            </div>
            <div className="mt-5 grid gap-4">
              <Field label="Nama kompetisi" htmlFor="settings-name">
                <Input
                  id="settings-name"
                  value={settingsForm.name}
                  onChange={(event) => setSettingsForm({ ...settingsForm, name: event.target.value })}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Venue" htmlFor="settings-venue">
                  <Input
                    id="settings-venue"
                    value={settingsForm.venue}
                    onChange={(event) => setSettingsForm({ ...settingsForm, venue: event.target.value })}
                  />
                </Field>
                <Field label="Kota" htmlFor="settings-city">
                  <Input
                    id="settings-city"
                    value={settingsForm.city}
                    onChange={(event) => setSettingsForm({ ...settingsForm, city: event.target.value })}
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Penyelenggara" htmlFor="settings-organizer">
                  <Input
                    id="settings-organizer"
                    value={settingsForm.organizer}
                    onChange={(event) => setSettingsForm({ ...settingsForm, organizer: event.target.value })}
                  />
                </Field>
                <Field label="Status" htmlFor="settings-status">
                  <Select
                    id="settings-status"
                    value={settingsForm.status}
                    onChange={(event) => setSettingsForm({ ...settingsForm, status: event.target.value })}
                  >
                    <option value="draft">Draf</option>
                    <option value="open">Pendaftaran</option>
                    <option value="running">Berjalan</option>
                    <option value="completed">Selesai</option>
                  </Select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Tanggal mulai" htmlFor="settings-start">
                  <Input
                    id="settings-start"
                    type="date"
                    value={settingsForm.startDate}
                    onChange={(event) => setSettingsForm({ ...settingsForm, startDate: event.target.value })}
                  />
                </Field>
                <Field label="Tanggal selesai" htmlFor="settings-end">
                  <Input
                    id="settings-end"
                    type="date"
                    value={settingsForm.endDate}
                    onChange={(event) => setSettingsForm({ ...settingsForm, endDate: event.target.value })}
                  />
                </Field>
              </div>
              <div className="flex justify-end">
                <Button
                  loading={settingsMutation.isPending}
                  onClick={() => settingsMutation.mutate()}
                  icon={Check}
                  disabled={settingsForm.name.trim().length < 3}
                >
                  Simpan pengaturan
                </Button>
              </div>
            </div>
          </Card>

          <div className="space-y-5">
            <Card className="p-4 sm:p-5">
              <div className="flex items-start gap-2">
                <ArrowUpRight className="mt-0.5 size-5 shrink-0 text-slate-400" />
                <h2 className="min-w-0 break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                  Tautan publik
                </h2>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
                Halaman ini aman dibagikan ke pelatih, atlet, dan penonton.
              </p>
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-paper-soft p-2 pl-3">
                <span className="min-w-0 flex-1 break-all text-[11px] leading-relaxed text-slate-600">
                  {publicUrl}
                </span>
                <button
                  type="button"
                  onClick={() => void copy(publicUrl, 'Tautan publik')}
                  className="shrink-0 rounded-lg border border-line bg-white p-1.5 text-slate-500 transition hover:text-ink"
                  aria-label="Salin tautan publik"
                >
                  <Copy className="size-3.5" />
                </button>
              </div>
              <Link to={`/live/${competition.slug}`} className={buttonClass('secondary', 'sm', 'mt-3 w-full')}>
                Buka halaman live <ArrowUpRight className="size-3.5" />
              </Link>
            </Card>

            <Card className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  <Sheet className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                  <h2 className="min-w-0 break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                    Google Sheets
                  </h2>
                </div>
                <Badge tone={bracketSheetConfig?.configured ? 'green' : 'amber'}>
                  {bracketSheetConfig?.configured ? 'Terhubung' : 'Belum diatur'}
                </Badge>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
                Kirim bagan setiap nomor pertandingan ke spreadsheet panitia. Setiap nomor menjadi
                tab tersendiri dengan format bagan resmi.
              </p>
              {bracketSheetQuery.isLoading ? (
                <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-400">
                  <Spinner className="size-3.5" /> Memeriksa koneksi…
                </div>
              ) : bracketSheetConfig?.lastExportAt ? (
                <p className="mt-3 text-[11px] text-slate-500">
                  Export terakhir: {new Date(bracketSheetConfig.lastExportAt).toLocaleString('id-ID')}
                </p>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                icon={Sheet}
                className="mt-3 w-full"
                onClick={() => setSheetDialogOpen(true)}
              >
                {user?.role === 'admin' ? 'Atur integrasi' : 'Lihat integrasi'}
              </Button>
            </Card>

            {user?.role === 'admin' ? (
              <>
                <Card className="border-amber-200 p-4 sm:p-5">
                  <div className="flex items-start gap-2">
                    <RotateCcw className="mt-0.5 size-5 shrink-0 text-amber-600" />
                    <h2 className="min-w-0 break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                      Reset pertandingan
                    </h2>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
                    Kembalikan jadwal, hasil pertandingan, atau bagan ke kondisi awal tanpa
                    menghapus peserta. Pilih bagian yang ingin direset terlebih dahulu.
                  </p>
                  <Button
                    variant="danger"
                    size="sm"
                    icon={RotateCcw}
                    className="mt-3"
                    onClick={() => {
                      setResetSelection({ schedule: false, results: false, draws: false });
                      setResetOpen(true);
                    }}
                  >
                    Reset pertandingan
                  </Button>
                </Card>

                <Card className="border-red-200 p-4 sm:p-5">
                  <div className="flex items-start gap-2">
                    <Trash2 className="mt-0.5 size-5 shrink-0 text-aka" />
                    <h2 className="min-w-0 break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                      Hapus kompetisi
                    </h2>
                  </div>
                  <p className="mt-1.5 text-[11.5] leading-relaxed text-slate-500">
                    Seluruh nomor, peserta, bagan, dan hasil pada kompetisi ini akan dihapus permanen.
                  </p>
                  <Button variant="danger" size="sm" className="mt-3" onClick={() => setDeleteCompetitionOpen(true)}>
                    Hapus kompetisi
                  </Button>
                </Card>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <CreateEventModal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        competitionId={competitionId}
        onCreated={() => {
          invalidateCompetition();
          setTab('nomor');
        }}
      />
      <AthleteModal
        open={athleteModalOpen}
        onClose={() => setAthleteModalOpen(false)}
        competitionId={competitionId}
        athlete={editingAthlete}
        contingents={contingents}
      />

      <Modal
        open={deviceModalOpen}
        onClose={() => setDeviceModalOpen(false)}
        title="Tambah perangkat tatami"
        description="Setiap perangkat akan mendapat kode pairing untuk aplikasi desktop."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeviceModalOpen(false)}>Batal</Button>
            <Button
              loading={createDeviceMutation.isPending}
              disabled={deviceForm.name.trim().length < 2}
              onClick={() => createDeviceMutation.mutate()}
            >
              Tambah perangkat
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="Nama perangkat" htmlFor="device-name">
            <Input
              id="device-name"
              value={deviceForm.name}
              onChange={(event) => setDeviceForm({ ...deviceForm, name: event.target.value })}
              placeholder="Tatami 1 — Laptop Operator"
              autoFocus
            />
          </Field>
          <Field label="Tatami" htmlFor="device-tatami">
            <Input
              id="device-tatami"
              type="number"
              min={1}
              max={20}
              value={deviceForm.tatami}
              onChange={(event) => setDeviceForm({ ...deviceForm, tatami: event.target.value })}
            />
          </Field>
        </div>
      </Modal>

      <BracketSheetDialog
        open={sheetDialogOpen}
        onClose={() => setSheetDialogOpen(false)}
        competitionId={competitionId}
        competitionName={competition.name}
      />

      <ConfirmDialog
        open={Boolean(deleteAthlete)}
        onClose={() => setDeleteAthlete(null)}
        onConfirm={() => deleteAthlete && deleteAthleteMutation.mutate(deleteAthlete.id)}
        loading={deleteAthleteMutation.isPending}
        title="Hapus atlet?"
        description={deleteAthlete ? deleteAthlete.name : undefined}
      >
        Atlet akan dihapus dari database kompetisi beserta pendaftarannya di semua nomor. Atlet yang
        sudah masuk bagan terbit tidak dapat dihapus.
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(deleteDevice)}
        onClose={() => setDeleteDevice(null)}
        onConfirm={() => deleteDevice && deleteDeviceMutation.mutate(deleteDevice.id)}
        loading={deleteDeviceMutation.isPending}
        title="Hapus perangkat?"
        description={deleteDevice ? deleteDevice.name : undefined}
      >
        Perangkat yang dihapus tidak bisa lagi mengirim hasil pertandingan. Aplikasi desktop perlu
        dipasangkan ulang dengan kode baru.
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteCompetitionOpen}
        onClose={() => setDeleteCompetitionOpen(false)}
        onConfirm={() => deleteCompetitionMutation.mutate()}
        loading={deleteCompetitionMutation.isPending}
        title="Hapus kompetisi?"
        description={competition.name}
        confirmLabel="Hapus permanen"
      >
        Semua data kompetisi — nomor, peserta, bagan, jadwal, dan hasil — akan dihapus permanen.
      </ConfirmDialog>

      <Modal
        open={resetOpen}
        onClose={() => {
          if (!resetCompetitionMutation.isPending) setResetOpen(false);
        }}
        title="Reset pertandingan"
        description="Centang bagian yang ingin direset. Tindakan ini tidak dapat dibatalkan."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setResetOpen(false)}
              disabled={resetCompetitionMutation.isPending}
            >
              Batal
            </Button>
            <Button
              variant="danger"
              icon={RotateCcw}
              loading={resetCompetitionMutation.isPending}
              disabled={!hasResetSelection}
              onClick={() => resetCompetitionMutation.mutate(resetSelection)}
            >
              Reset yang dipilih
            </Button>
          </>
        }
      >
        <div className="grid gap-2.5">
          {resetOptions.map((option) => {
            const checked = resetSelection[option.key];
            return (
              <label
                key={option.key}
                className={clsx(
                  'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition',
                  checked
                    ? 'border-amber-300 bg-amber-50/70'
                    : 'border-line bg-paper-soft/55 hover:border-slate-300 hover:bg-white',
                )}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-ink"
                  checked={checked}
                  disabled={resetCompetitionMutation.isPending}
                  onChange={(event) =>
                    setResetSelection((previous) => ({
                      ...previous,
                      [option.key]: event.target.checked,
                    }))
                  }
                />
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-ink">{option.title}</span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">
                    {option.description}
                  </span>
                </span>
              </label>
            );
          })}
        </div>

        {hasResetSelection ? (
          <div className="mt-4 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-600" />
            <div className="min-w-0 text-[11.5px] leading-relaxed text-red-900">
              <p className="font-bold">Bagian yang akan direset:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {resetOptions
                  .filter((option) => resetSelection[option.key])
                  .map((option) => (
                    <li key={option.key}>{option.title}</li>
                  ))}
              </ul>
              <p className="mt-2">
                Peserta, data atlet, dan pengaturan nomor tidak ikut terhapus. Pertandingan yang
                sedang berjalan harus diselesaikan atau dibatalkan terlebih dahulu.
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-dashed border-line bg-paper-soft px-3 py-3 text-[11.5px] text-slate-500">
            Pilih minimal satu bagian yang ingin direset sebelum melanjutkan.
          </p>
        )}
      </Modal>
    </div>
  );
}
