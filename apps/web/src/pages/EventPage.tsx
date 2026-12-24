import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronRight,
  CircleDot,
  ExternalLink,
  FileSpreadsheet,
  LayoutGrid,
  ListOrdered,
  Lock,
  Medal as MedalIcon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Sheet,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Users,
  Wand2,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { formatDate, isFestivalEvent } from '@karate/core';
import { ApiError, api, formatApiError } from '../lib/api';
import { useToast } from '../lib/toast';
import { useRoom } from '../lib/socket';
import { eventMeta, genderLabel } from '../lib/labels';
import type {
  Athlete,
  AthleteRef,
  Draw,
  DrawSlot,
  EntryRow,
  EventResult,
  EventSummary,
  Gender,
  KataMode,
  MatchRow,
  SheetExportResult,
  ThirdPlaceMode,
} from '../lib/types';
import { BracketBoard } from '../components/Bracket';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FestivalBoard } from '../components/FestivalBoard';
import { DrawStatusBadge, EventStatusBadge, MatchStatusBadge, MedalBadge } from '../components/StatusBadge';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  Field,
  InlineAlert,
  Input,
  LoadingPanel,
  Modal,
  PageHeader,
  ProgressBar,
  Select,
  Tabs,
  Textarea,
  buttonClass,
} from '../components/ui';

interface EventDetail
  extends Omit<EventSummary, 'competitionName' | 'competitionSlug' | 'competitionVenue'> {
  competitionName?: string | null;
  competitionSlug?: string | null;
  competitionVenue?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

interface EventResponse {
  event: EventDetail;
  entries: EntryRow[];
}

interface DrawResponse {
  event: EventSummary;
  draw: Draw | null;
  format?: 'festival' | 'regular';
  participants?: AthleteRef[];
  slots: DrawSlot[];
  matches: MatchRow[];
  results: EventResult[];
  warnings?: string[];
}

const TABS = [
  { value: 'bagan', label: 'Bagan' },
  { value: 'peserta', label: 'Peserta' },
  { value: 'jadwal', label: 'Jadwal' },
  { value: 'pengaturan', label: 'Pengaturan' },
];

export function EventPage() {
  const { competitionId = '', eventId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') ?? 'bagan';

  const [selectedMatch, setSelectedMatch] = useState<MatchRow | null>(null);
  const [addEntriesOpen, setAddEntriesOpen] = useState(false);
  const [removeEntry, setRemoveEntry] = useState<EntryRow | null>(null);
  const [redrawOpen, setRedrawOpen] = useState(false);
  const [resetDrawOpen, setResetDrawOpen] = useState(false);
  const [drawWarnings, setDrawWarnings] = useState<string[]>([]);
  const [deleteEventOpen, setDeleteEventOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastSheetExport, setLastSheetExport] = useState<SheetExportResult | null>(null);
  const [sheetNotConfigured, setSheetNotConfigured] = useState(false);
  const [drawForm, setDrawForm] = useState({
    size: '',
    separateClubs: true,
    publish: true,
  });
  const [settings, setSettings] = useState({
    name: '',
    discipline: 'kata' as 'kata' | 'kumite',
    gender: 'mixed' as Gender,
    ageGroup: '',
    weightClass: '',
    bracketSize: '',
    thirdPlaceMode: 'two_bronze' as ThirdPlaceMode,
    kataMode: 'wkf' as KataMode,
    matchDurationSec: '180',
    judgesCount: '5',
    tatami: '',
    status: 'open',
  });

  const setTab = (value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    setSearchParams(next, { replace: true });
  };

  const eventQuery = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => api<EventResponse>(`/events/${eventId}`),
    enabled: Boolean(eventId),
  });
  const event = eventQuery.data?.event;
  const entries = eventQuery.data?.entries ?? [];
  const seededEntries = entries.filter((entry) => entry.seed != null);

  const drawQuery = useQuery({
    queryKey: ['draw', eventId],
    queryFn: () => api<DrawResponse>(`/events/${eventId}/draw`),
    enabled: Boolean(eventId),
  });
  const draw = drawQuery.data?.draw ?? null;
  const drawFormat = drawQuery.data?.format;
  const matches = drawQuery.data?.matches ?? [];
  const slots = drawQuery.data?.slots ?? [];
  const results = drawQuery.data?.results ?? [];
  // Festival events follow the festival flow as soon as the event name/age
  // group/weight class mentions "festival". An older draw without the flag is
  // still rendered as a regular bracket until it is drawn again.
  const festivalFlow = Boolean(event && isFestivalEvent(event)) || drawFormat === 'festival';

  const athletesQuery = useQuery({
    queryKey: ['athletes', event?.competitionId],
    queryFn: () =>
      api<{ athletes: Athlete[] }>(`/competitions/${event?.competitionId}/athletes`),
    enabled: Boolean(event?.competitionId) && addEntriesOpen,
  });

  useRoom(`event:${eventId}`, {
    'match:update': () => {
      void queryClient.invalidateQueries({ queryKey: ['draw', eventId] });
      void queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    },
    'match:state': () => {
      void queryClient.invalidateQueries({ queryKey: ['draw', eventId] });
    },
    'draw:update': () => {
      void queryClient.invalidateQueries({ queryKey: ['draw', eventId] });
      void queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    },
    'results:update': () => {
      void queryClient.invalidateQueries({ queryKey: ['draw', eventId] });
    },
  });

  useEffect(() => {
    if (!event) return;
    setSettings({
      name: event.name,
      discipline: event.discipline,
      gender: event.gender,
      ageGroup: event.ageGroup ?? '',
      weightClass: event.weightClass ?? '',
      bracketSize: event.bracketSize ? String(event.bracketSize) : '',
      thirdPlaceMode: event.thirdPlaceMode,
      kataMode: event.kataMode,
      matchDurationSec: String(event.matchDurationSec),
      judgesCount: String(event.judgesCount),
      tatami: event.tatami != null ? String(event.tatami) : '',
      status: event.status,
    });
    document.title = `${event.name} — Tatami Arena`;
  }, [event]);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['draw', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
    void queryClient.invalidateQueries({ queryKey: ['competitions'] });
  };

  const drawMutation = useMutation({
    mutationFn: (force: boolean) =>
      api<DrawResponse>(`/events/${eventId}/draw`, {
        method: 'POST',
        body: JSON.stringify({
          ...(festivalFlow ? {} : { size: drawForm.size ? Number(drawForm.size) : null }),
          separateClubs: drawForm.separateClubs,
          publish: drawForm.publish,
          force,
        }),
      }),
    onSuccess: (data) => {
      invalidateAll();
      setRedrawOpen(false);
      setDrawWarnings(data.warnings ?? []);
      toast(festivalFlow ? 'Undian festival berhasil dibuat.' : 'Bagan berhasil diundi.', {
        tone: 'success',
        description: drawForm.publish
          ? 'Bagan sudah terbit dan tampil di halaman live.'
          : 'Bagan tersimpan sebagai draf.',
      });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const publishMutation = useMutation({
    mutationFn: () => api(`/events/${eventId}/draw/publish`, { method: 'POST' }),
    onSuccess: () => {
      invalidateAll();
      toast('Bagan diterbitkan.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const resetDrawMutation = useMutation({
    mutationFn: () => api(`/events/${eventId}/draw`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateAll();
      setResetDrawOpen(false);
      setDrawWarnings([]);
      toast('Bagan direset.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const removeEntryMutation = useMutation({
    mutationFn: (entryId: string) => api(`/entries/${entryId}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateAll();
      setRemoveEntry(null);
      toast('Peserta dikeluarkan dari nomor.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const seedMutation = useMutation({
    mutationFn: ({ entryId, seed }: { entryId: string; seed: number | null }) =>
      api(`/entries/${entryId}`, {
        method: 'PATCH',
        body: JSON.stringify({ seed }),
      }),
    onSuccess: (_data, variables) => {
      invalidateAll();
      toast(
        variables.seed == null
          ? 'Unggulan peserta dihapus.'
          : `Peserta ditandai unggulan #${variables.seed}.`,
        { tone: 'success' },
      );
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const settingsMutation = useMutation({
    mutationFn: () =>
      api(`/events/${eventId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: settings.name.trim(),
          discipline: settings.discipline,
          gender: settings.gender,
          ageGroup: settings.ageGroup.trim() || null,
          weightClass: settings.weightClass.trim() || null,
          bracketSize: settings.bracketSize ? Number(settings.bracketSize) : null,
          thirdPlaceMode: settings.thirdPlaceMode,
          kataMode: settings.kataMode,
          matchDurationSec: Number(settings.matchDurationSec) || 180,
          judgesCount: Number(settings.judgesCount) || 5,
          tatami: settings.tatami ? Number(settings.tatami) : null,
          status: settings.status,
        }),
      }),
    onSuccess: () => {
      invalidateAll();
      toast('Nomor pertandingan disimpan.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const deleteEventMutation = useMutation({
    mutationFn: () => api(`/events/${eventId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
      toast('Nomor pertandingan dihapus.', { tone: 'success' });
      navigate(`/kompetisi/${competitionId}?tab=nomor`);
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const entryMap = useMemo(() => new Map(entries.map((entry) => [entry.entryId, entry])), [entries]);

  const scheduleGroups = useMemo(() => {
    const groups = new Map<number, MatchRow[]>();
    for (const match of matches) {
      if (match.status === 'walkover' || match.status === 'empty') continue;
      const key = match.tatami ?? 0;
      const list = groups.get(key) ?? [];
      list.push(match);
      groups.set(key, list);
    }
    for (const list of groups.values()) {
      list.sort((a, b) => (a.orderNo ?? 999) - (b.orderNo ?? 999) || a.matchNo - b.matchNo);
    }
    return [...groups.entries()].sort((a, b) => a[0] - b[0]);
  }, [matches]);

  const bracketSize = Number(draw?.settings?.bracketSize ?? event?.bracketSize ?? 0) || 0;
  const byeCount = slots.filter((slot) => !slot.entry).length;
  const progress = useMemo(() => {
    const counted = matches.filter((match) => !['walkover', 'empty'].includes(match.status));
    const total = counted.length;
    const done = counted.filter((match) => match.status === 'completed').length;
    return { total, done, percent: total > 0 ? Math.round((done / total) * 100) : 0 };
  }, [matches]);

  const medalists = useMemo(
    () =>
      results
        .map((result) => ({ ...result, entry: entryMap.get(result.entryId) }))
        .sort((a, b) => a.rank - b.rank),
    [results, entryMap],
  );

  const onExport = async () => {
    if (!event) return;
    setExporting(true);
    try {
      const result = await api<SheetExportResult>(`/events/${eventId}/export/sheets`, {
        method: 'POST',
      });
      setLastSheetExport(result);
      setSheetNotConfigured(false);
      toast(`Bagan ${event.name} dikirim ke spreadsheet panitia.`, {
        tone: 'success',
        description: result.sheetName ? `Tab "${result.sheetName}" sudah diperbarui.` : undefined,
      });
    } catch (error) {
      setSheetNotConfigured(error instanceof ApiError && error.code === 'sheet_not_configured');
      toast(formatApiError(error), { tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  if (eventQuery.isLoading) {
    return <LoadingPanel label="Memuat nomor pertandingan" rows={4} className="min-h-[320px]" />;
  }

  if (eventQuery.isError || !event) {
    return (
      <div className="space-y-4">
        <Link to={`/kompetisi/${competitionId}`} className={buttonClass('secondary', 'sm')}>
          <ArrowLeft className="size-4" /> Kembali
        </Link>
        <EmptyState
          icon={AlertTriangle}
          title="Nomor tidak ditemukan"
          description={formatApiError(eventQuery.error)}
          action={
            <Button onClick={() => void eventQuery.refetch()} icon={RefreshCw}>
              Coba lagi
            </Button>
          }
        />
      </div>
    );
  }

  const isKata = event.discipline === 'kata';
  const entriesLocked = draw?.status === 'published';
  const festivalBoard = drawFormat === 'festival';
  const showFestival = draw ? festivalBoard : festivalFlow;
  const festivalMatches = matches.filter((match) => !match.isBronze);
  const festivalMatchCount = Math.ceil(entries.length / 2);

  return (
    <div className="space-y-6">
      <PageHeader
        back={
          <Link
            to={`/kompetisi/${competitionId}?tab=nomor`}
            className="inline-flex min-h-9 max-w-full items-start gap-1.5 py-1.5 text-left text-[12px] font-semibold text-muted transition-colors hover:text-fg"
          >
            <ArrowLeft className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{event.competitionName ?? 'Kompetisi'}</span>
          </Link>
        }
        title={event.name}
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="inline-flex flex-wrap items-center gap-2">
              <Badge tone={isKata ? 'violet' : 'red'}>
                {isKata ? (
                  <Sparkles className="size-3" aria-hidden="true" />
                ) : (
                  <Swords className="size-3" aria-hidden="true" />
                )}
                {isKata ? 'Kata' : 'Kumite'}
              </Badge>
              <EventStatusBadge status={event.status} />
            </span>
            <span className="min-w-0 break-words">{eventMeta(event)}</span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-3.5 shrink-0 text-faint" aria-hidden="true" />
              {entries.length} peserta
            </span>
            {event.competitionSlug ? (
              <a
                href={`/live/${event.competitionSlug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-ao-text hover:underline"
              >
                <CircleDot className="size-3.5" aria-hidden="true" /> Lihat halaman live
              </a>
            ) : null}
          </span>
        }
        actions={
          <>
            <Link to={`/kompetisi/${competitionId}/import`} className={buttonClass('secondary')}>
              <FileSpreadsheet className="size-4" aria-hidden="true" />
              Impor peserta
            </Link>
            <Button variant="secondary" icon={Sheet} loading={exporting} onClick={onExport}>
              Export ke Sheets
            </Button>
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() => setAddEntriesOpen(true)}
              disabled={entriesLocked}
              title={entriesLocked ? 'Reset bagan untuk menambah peserta' : undefined}
            >
              Tambah peserta
            </Button>
          </>
        }
      />

      {lastSheetExport ? (
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-jade-line bg-jade-soft px-4 py-3.5 text-jade-ink">
          <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-jade-line bg-surface">
            <Sheet className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-words text-[13px] font-semibold">
              Bagan sudah diekspor ke Google Sheets
            </p>
            <p className="mt-0.5 break-words text-[12px] leading-relaxed opacity-85">
              Tab “{lastSheetExport.sheetName}” pada spreadsheet panitia sudah diperbarui.
            </p>
          </div>
          {lastSheetExport.sheetUrl || lastSheetExport.spreadsheetUrl ? (
            <a
              href={lastSheetExport.sheetUrl ?? lastSheetExport.spreadsheetUrl ?? '#'}
              target="_blank"
              rel="noreferrer"
              className={buttonClass('secondary', 'sm')}
            >
              Buka spreadsheet <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          ) : null}
        </div>
      ) : null}

      {sheetNotConfigured ? (
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-gold-line bg-gold-soft px-4 py-3.5 text-gold-ink">
          <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-gold-line bg-surface">
            <AlertTriangle className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-words text-[13px] font-semibold">
              Integrasi Google Sheets belum diatur
            </p>
            <p className="mt-0.5 break-words text-[12px] leading-relaxed opacity-85">
              Hubungkan spreadsheet panitia sekali di pengaturan kompetisi, lalu ekspor lagi.
            </p>
          </div>
          <Link to={`/kompetisi/${competitionId}?tab=pengaturan`} className={buttonClass('secondary', 'sm')}>
            Buka pengaturan
          </Link>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-[14px] border border-line bg-surface px-2 pt-1 sm:px-4">
        <Tabs
          items={TABS.map((item) =>
            item.value === 'peserta' ? { ...item, count: entries.length } : item,
          )}
          value={tab}
          onChange={setTab}
        />
      </div>

      {tab === 'bagan' ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,310px)]">
          <Card className="bracket-shell min-w-0 p-4 sm:p-5">
            {!draw ? (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,280px)]">
                <div className="min-w-0">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 text-fg">
                      <LayoutGrid className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="break-words font-display text-[26px] font-semibold uppercase leading-[1.02] text-fg">
                        {festivalFlow ? 'Buat undian festival' : 'Buat bagan'}
                      </h2>
                      <p className="mt-1 text-[12.5px] font-medium text-muted">
                        {festivalFlow ? 'Satu babak pasangan' : 'Undian bagan eliminasi'}
                      </p>
                    </div>
                  </div>
                  <p className="measure mt-3 text-[13px] leading-relaxed text-muted">
                    {festivalFlow
                      ? 'Format festival: satu babak pasangan, setiap atlet bertanding sekali. Pasangan dan sisi AKA/AO diundi acak tanpa unggulan, dan atlet dari kontingen yang sama diusahakan tidak bertemu bila memungkinkan. Bila peserta ganjil, baris terakhir berisi atlet bye dan sisi kosongnya menunggu pemenang pertandingan pertama (M1).'
                      : `${seededEntries.length > 0 ? `${seededEntries.length} peserta ditandai unggulan. Unggulan ditempatkan pada posisi standar dan menerima bye lebih dulu; peserta lain diacak.` : 'Belum ada peserta yang ditandai unggulan. Semua peserta diacak; bye diberikan ke posisi teratas undian.'} Atlet dari kontingen yang sama diusahakan tidak bertemu di babak pertama. Unggulan diatur dari tab Peserta.`}
                  </p>

                  {entries.length < 2 ? (
                    <InlineAlert tone="warning" className="mt-5">
                      Minimal 2 peserta diperlukan untuk membuat bagan. Saat ini baru{' '}
                      {entries.length} peserta terdaftar.
                    </InlineAlert>
                  ) : (
                    <div className="mt-5 grid gap-4">
                      {!festivalFlow ? (
                        <Field
                          label="Ukuran bagan"
                          htmlFor="draw-size"
                          hint={
                            entries.length > 32
                              ? `${entries.length} peserta terdaftar. Bagan dibagi menjadi 2 pool.`
                              : `${entries.length} peserta terdaftar. Kosongkan untuk otomatis.`
                          }
                        >
                          <Select
                            id="draw-size"
                            value={drawForm.size}
                            onChange={(event) =>
                              setDrawForm({ ...drawForm, size: event.target.value })
                            }
                          >
                            <option value="">Otomatis</option>
                            {[4, 8, 16, 32, 64, 128]
                              .filter((size) => size >= entries.length)
                              .map((size) => (
                                <option key={size} value={size}>
                                  {size} slot
                                  {entries.length > 32 && size > 32
                                    ? ` (2 pool × ${size / 2})`
                                    : ''}
                                </option>
                              ))}
                          </Select>
                        </Field>
                      ) : (
                        <div className="rounded-[12px] border border-line bg-surface-2 p-4 text-[12.5px] leading-relaxed text-muted">
                          <p className="font-semibold text-fg tnum">
                            {entries.length} peserta • {festivalMatchCount} pertandingan
                            {entries.length % 2 === 1 ? ' • 1 bye' : ''}
                          </p>
                          <p className="mt-1.5">
                            Semua peserta mendapat medali setelah seluruh pertandingan selesai:
                            emas untuk atlet yang menang, perak untuk atlet yang kalah. Catatan
                            emas/perak tiap pertandingan tampil di papan festival.
                          </p>
                        </div>
                      )}
                      <div className="grid gap-2.5">
                        <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-[12px] border border-line bg-surface-2 p-3.5 transition-colors hover:border-line-strong hover:bg-surface-3">
                          <input
                            type="checkbox"
                            className="mt-0.5 size-[18px] shrink-0 accent-fg"
                            checked={drawForm.separateClubs}
                            onChange={(event) =>
                              setDrawForm({ ...drawForm, separateClubs: event.target.checked })
                            }
                          />
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-fg">
                              Pisahkan kontingen
                            </span>
                            <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">
                              Atlet satu kontingen tidak bertemu di babak pertama bila memungkinkan.
                            </span>
                          </span>
                        </label>
                        <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-[12px] border border-line bg-surface-2 p-3.5 transition-colors hover:border-line-strong hover:bg-surface-3">
                          <input
                            type="checkbox"
                            className="mt-0.5 size-[18px] shrink-0 accent-fg"
                            checked={drawForm.publish}
                            onChange={(event) =>
                              setDrawForm({ ...drawForm, publish: event.target.checked })
                            }
                          />
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-fg">
                              Terbitkan langsung
                            </span>
                            <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">
                              Bagan langsung tampil di halaman live penonton.
                            </span>
                          </span>
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        <Button
                          icon={Wand2}
                          loading={drawMutation.isPending}
                          onClick={() => drawMutation.mutate(false)}
                        >
                          Undi bagan
                        </Button>
                        <Button variant="secondary" onClick={() => setTab('peserta')}>
                          Periksa peserta
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="panel-flat p-4">
                  <h3 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
                    Ringkasan
                  </h3>
                  <div className="mt-4 space-y-3">
                    {[
                      { label: 'Peserta', value: entries.length, icon: Users },
                      festivalFlow
                        ? {
                            label: 'Pertandingan',
                            value: `${festivalMatchCount} pasangan${entries.length % 2 === 1 ? ' + 1 bye' : ''}`,
                            icon: Swords,
                          }
                        : {
                            label: 'Format juara 3',
                            value: event.thirdPlaceMode === 'two_bronze' ? '2 perunggu' : '1 perunggu',
                            icon: MedalIcon,
                          },
                      {
                        label: 'Kontingen',
                        value: new Set(entries.map((entry) => entry.contingentId).filter(Boolean)).size,
                        icon: Trophy,
                      },
                      {
                        label: 'Mode kata',
                        value: isKata ? (event.kataMode === 'wkf' ? 'WKF 5 juri' : 'Flag vote') : '—',
                        icon: Sparkles,
                      },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <div key={item.label} className="flex items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-[9px] border border-line bg-surface-2 text-muted">
                            <Icon className="size-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-semibold uppercase leading-snug tracking-[0.07em] text-muted">
                              {item.label}
                            </p>
                            <p className="mt-0.5 break-words text-[13px] font-semibold leading-snug text-fg tnum">
                              {item.value}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <Divider className="my-4" />
                  <p className="text-[12px] leading-relaxed text-muted">
                    Setelah bagan terbit, daftar peserta terkunci. Reset bagan untuk melakukan
                    perubahan besar.
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <DrawStatusBadge status={draw.status} />
                    <Badge tone="neutral">Versi {draw.version}</Badge>
                    {showFestival ? (
                      <>
                        <Badge tone="amber">Festival</Badge>
                        <Badge tone="neutral">{festivalMatches.length} pertandingan</Badge>
                        <Badge tone="neutral">{entries.length} peserta</Badge>
                      </>
                    ) : (
                      <Badge tone="neutral">{bracketSize || matches.length} slot</Badge>
                    )}
                    {byeCount > 0 ? <Badge tone="amber">{byeCount} bye</Badge> : null}
                    <span className="ml-1 text-[12px] font-medium text-muted tnum">
                      {progress.done}/{progress.total} pertandingan selesai
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {draw.status === 'draft' ? (
                      <Button
                        size="sm"
                        icon={Check}
                        loading={publishMutation.isPending}
                        onClick={() => publishMutation.mutate()}
                      >
                        Terbitkan
                      </Button>
                    ) : null}
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={RotateCcw}
                      onClick={() => setRedrawOpen(true)}
                    >
                      Undi ulang
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      icon={Trash2}
                      onClick={() => setResetDrawOpen(true)}
                    >
                      Reset
                    </Button>
                  </div>
                </div>

                {drawWarnings.length > 0 ? (
                  <InlineAlert tone="warning" title="Peringatan undian" className="mb-4">
                    <ul className="list-disc space-y-0.5 pl-4">
                      {drawWarnings.map((warning) => (
                        <li key={warning} className="break-words">
                          {warning}
                        </li>
                      ))}
                    </ul>
                  </InlineAlert>
                ) : null}

                <div className="rounded-[14px] border border-bracket-line bg-bracket-panel p-3 sm:p-4">
                  {showFestival ? (
                    <FestivalBoard
                      matches={matches}
                      onMatchClick={(match) => setSelectedMatch(match)}
                    />
                  ) : (
                    <BracketBoard
                      matches={matches}
                      onMatchClick={(match) => setSelectedMatch(match)}
                    />
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[12px] border border-bracket-line bg-bracket-card px-4 py-3.5">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="text-[13px] font-semibold text-fg">Progres bagan</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                      Klik pertandingan untuk mencatat atau mereset hasil. Penempatan dan urutan
                      tatami diatur dari halaman Jadwal kompetisi.
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <ProgressBar value={progress.percent} className="w-28 sm:w-36" />
                    <span className="w-10 text-right text-[12px] font-semibold text-muted tnum">
                      {progress.percent}%
                    </span>
                  </div>
                </div>
              </div>
            )}
          </Card>

          <div className="space-y-4">
            <Card className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
                  Informasi nomor
                </h3>
                {isKata ? (
                  <Sparkles className="size-4 shrink-0 text-kata-ink" aria-hidden="true" />
                ) : (
                  <Swords className="size-4 shrink-0 text-aka-text" aria-hidden="true" />
                )}
              </div>
              <div className="mt-4 space-y-3 text-[12.5px]">
                <InfoRow label="Disiplin" value={isKata ? 'Kata' : 'Kumite'} />
                <InfoRow label="Gender" value={genderLabel(event.gender)} />
                <InfoRow label="Tatami" value={event.tatami != null ? `Tatami ${event.tatami}` : 'Menyusul'} />
                <InfoRow label="Kelompok umur" value={event.ageGroup ?? '—'} />
                {!isKata ? <InfoRow label="Kelas berat" value={event.weightClass ?? '—'} /> : null}
                <InfoRow
                  label="Durasi"
                  value={
                    isKata
                      ? `${event.judgesCount} juri`
                      : `${Math.round(event.matchDurationSec / 60)} menit`
                  }
                />
                {showFestival ? (
                  <InfoRow label="Format" value="Festival — satu babak pasangan" />
                ) : (
                  <InfoRow
                    label="Juara 3"
                    value={event.thirdPlaceMode === 'two_bronze' ? 'Dua perunggu' : 'Perebutan juara 3'}
                  />
                )}
              </div>
            </Card>

            <Card className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="min-w-0 break-words font-display text-[22px] font-semibold uppercase leading-none text-fg">
                  {showFestival ? 'Medali peserta' : 'Peraih medali'}
                </h3>
                <Trophy className="size-5 shrink-0 text-gold-text" aria-hidden="true" />
              </div>
              <div className="mt-4">
                {medalists.length === 0 ? (
                  <p className="rounded-[10px] border border-dashed border-line-strong bg-surface-2 px-3.5 py-4 text-[12px] leading-relaxed text-muted">
                    {showFestival
                      ? 'Medali peserta muncul otomatis setelah semua pertandingan festival selesai. Emas untuk atlet yang pernah menang, perak untuk atlet yang kalah.'
                      : 'Medali muncul otomatis setelah pertandingan final dan perebutan juara 3 selesai.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {medalists.map((medalist) => (
                      <div
                        key={medalist.entryId}
                        className="flex items-center gap-2.5 rounded-[10px] border border-line bg-surface-2 px-3 py-2.5"
                      >
                        {showFestival ? null : (
                          <span className="grid size-7 shrink-0 place-items-center rounded-[8px] border border-line bg-surface text-[11px] font-bold text-muted-strong tnum">
                            {medalist.rank}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-[12.5px] font-semibold leading-snug text-fg">
                            {medalist.entry?.name ?? medalist.athleteName ?? 'Atlet'}
                          </p>
                          <p className="mt-0.5 break-words text-[11.5px] leading-snug text-muted">
                            {medalist.entry?.contingent ?? medalist.contingent ?? '—'}
                          </p>
                        </div>
                        <span className="shrink-0">
                          <MedalBadge medal={medalist.medal} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            {draw?.status === 'draft' ? (
              <InlineAlert tone="warning" title="Bagan masih draf">
                Penonton belum bisa melihat bagan ini. Terbitkan setelah panitia memverifikasi
                undian.
              </InlineAlert>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === 'peserta' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="break-words font-display text-[26px] font-semibold uppercase leading-[1.02] text-fg">
                Peserta nomor
              </h2>
              <p className="measure mt-1.5 text-[13px] leading-relaxed text-muted">
                {festivalFlow
                  ? entriesLocked
                    ? 'Daftar peserta terkunci karena bagan sudah terbit. Reset bagan untuk mengubahnya.'
                    : 'Format festival tanpa unggulan: pasangan, sisi AKA/AO, dan bye diundi acak.'
                  : entriesLocked
                    ? 'Unggulan terkunci karena bagan sudah terbit. Reset bagan untuk mengubahnya.'
                    : 'Atur unggulan lewat kolom Unggulan. Nomor #1 mendapat posisi teratas dan bye lebih dulu; semua peserta tetap diundi.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {entriesLocked ? (
                <Badge tone="amber">
                  <Lock className="size-3" aria-hidden="true" /> Terkunci — bagan terbit
                </Badge>
              ) : null}
              <Button
                icon={Plus}
                onClick={() => setAddEntriesOpen(true)}
                disabled={entriesLocked}
                title={entriesLocked ? 'Reset bagan untuk menambah peserta' : undefined}
              >
                Tambah peserta
              </Button>
            </div>
          </div>

          {entries.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Belum ada peserta"
              description="Tambahkan atlet dari database kompetisi atau impor daftar peserta dari spreadsheet."
              action={
                <>
                  <Button icon={Plus} onClick={() => setAddEntriesOpen(true)}>
                    Pilih atlet
                  </Button>
                  <Link to={`/kompetisi/${competitionId}/import`} className={buttonClass('secondary')}>
                    <FileSpreadsheet className="size-4" aria-hidden="true" />
                    Impor peserta
                  </Link>
                </>
              }
            />
          ) : (
            <>
              <div className="table-wrap hidden md:block">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th className="w-12">#</th>
                      <th>Atlet</th>
                      <th>Kontingen</th>
                      {!festivalFlow ? <th>Unggulan</th> : null}
                      <th>Status</th>
                      <th className="text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry, index) => (
                      <tr key={entry.entryId}>
                        <td className="text-[12px] text-muted tnum">{index + 1}</td>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <Avatar name={entry.name} size="sm" />
                            <span className="break-words text-[13px] font-semibold leading-snug text-fg">
                              {entry.name}
                            </span>
                          </div>
                        </td>
                        <td className="break-words text-[12.5px] text-muted">
                          {entry.contingent ?? '—'}
                        </td>
                        {!festivalFlow ? (
                          <td>
                            {entriesLocked ? (
                              entry.seed ? (
                                <Badge tone="gold">#{entry.seed}</Badge>
                              ) : (
                                <span className="text-[12px] text-faint">—</span>
                              )
                            ) : (
                              <Select
                                value={entry.seed ?? ''}
                                disabled={seedMutation.isPending}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  seedMutation.mutate({
                                    entryId: entry.entryId,
                                    seed: value ? Number(value) : null,
                                  });
                                }}
                                className="h-9 min-h-0 w-20 px-2.5 py-0 pr-7 text-[12px] font-semibold"
                                aria-label={`Unggulan ${entry.name}`}
                              >
                                <option value="">—</option>
                                {Array.from(
                                  { length: Math.max(entries.length, entry.seed ?? 0) },
                                  (_, index) => index + 1,
                                )
                                  .filter(
                                    (seed) =>
                                      seed === entry.seed ||
                                      !entries.some(
                                        (other) =>
                                          other.entryId !== entry.entryId && other.seed === seed,
                                      ),
                                  )
                                  .map((seed) => (
                                    <option key={seed} value={seed}>
                                      #{seed}
                                    </option>
                                  ))}
                              </Select>
                            )}
                          </td>
                        ) : null}
                        <td>
                          <Badge tone={entry.status === 'active' ? 'green' : 'neutral'}>
                            {entry.status === 'active' ? 'Aktif' : entry.status}
                          </Badge>
                        </td>
                        <td>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => setRemoveEntry(entry)}
                              disabled={entriesLocked}
                              className="grid size-9 place-items-center rounded-[9px] text-muted transition-colors hover:bg-aka-soft hover:text-aka-ink disabled:cursor-not-allowed disabled:opacity-40"
                              aria-label={`Keluarkan ${entry.name}`}
                              title={entriesLocked ? 'Reset bagan untuk mengubah peserta' : 'Keluarkan peserta'}
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2 md:hidden">
                {entries.map((entry, index) => (
                  <div key={entry.entryId} className="panel-flat p-3">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[8px] border border-line bg-surface-2 text-[11px] font-bold text-muted-strong tnum">
                        {index + 1}
                      </span>
                      <Avatar name={entry.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[13px] font-semibold leading-snug text-fg">
                          {entry.name}
                        </p>
                        <p className="mt-0.5 break-words text-[12px] text-muted">
                          {entry.contingent ?? '—'}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <Badge tone={entry.status === 'active' ? 'green' : 'neutral'}>
                            {entry.status === 'active' ? 'Aktif' : entry.status}
                          </Badge>
                          {festivalFlow ? null : entriesLocked ? (
                            entry.seed ? (
                              <Badge tone="gold">Unggulan #{entry.seed}</Badge>
                            ) : null
                          ) : (
                            <label className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                              Unggulan
                              <Select
                                value={entry.seed ?? ''}
                                disabled={seedMutation.isPending}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  seedMutation.mutate({
                                    entryId: entry.entryId,
                                    seed: value ? Number(value) : null,
                                  });
                                }}
                                className="h-9 min-h-0 w-20 px-2.5 py-0 pr-7 text-[12px] font-semibold normal-case tracking-normal"
                                aria-label={`Unggulan ${entry.name}`}
                              >
                                <option value="">—</option>
                                {Array.from(
                                  { length: Math.max(entries.length, entry.seed ?? 0) },
                                  (_, index) => index + 1,
                                )
                                  .filter(
                                    (seed) =>
                                      seed === entry.seed ||
                                      !entries.some(
                                        (other) =>
                                          other.entryId !== entry.entryId && other.seed === seed,
                                      ),
                                  )
                                  .map((seed) => (
                                    <option key={seed} value={seed}>
                                      #{seed}
                                    </option>
                                  ))}
                              </Select>
                            </label>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRemoveEntry(entry)}
                        disabled={entriesLocked}
                        className="grid size-9 shrink-0 place-items-center rounded-[9px] text-muted transition-colors hover:bg-aka-soft hover:text-aka-ink disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label={`Keluarkan ${entry.name}`}
                        title={entriesLocked ? 'Reset bagan untuk mengubah peserta' : 'Keluarkan peserta'}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      ) : null}

      {tab === 'jadwal' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="break-words font-display text-[26px] font-semibold uppercase leading-[1.02] text-fg">
                Jadwal per tatami
              </h2>
              <p className="measure mt-1.5 text-[13px] leading-relaxed text-muted">
                Hanya tampilan. Penempatan tatami dan urutan pertandingan diatur dari halaman
                Jadwal kompetisi.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to={`/kompetisi/${competitionId}?tab=jadwal`}
                className={buttonClass('secondary', 'sm')}
              >
                <ListOrdered className="size-3.5" aria-hidden="true" /> Atur jadwal
              </Link>
              <Button
                variant="secondary"
                size="sm"
                icon={RefreshCw}
                loading={drawQuery.isFetching}
                onClick={() => void drawQuery.refetch()}
              >
                Muat ulang
              </Button>
            </div>
          </div>

          {matches.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="Jadwal belum ada"
              description="Buat dan terbitkan bagan terlebih dahulu. Pertandingan akan muncul di sini untuk diatur."
              action={<Button onClick={() => setTab('bagan')} icon={LayoutGrid}>Buka bagan</Button>}
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {scheduleGroups.map(([tatami, list]) => (
                <Card key={tatami} className="min-w-0 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="break-words font-display text-[24px] font-semibold uppercase leading-none text-fg">
                        {tatami === 0 ? 'Belum ditentukan' : `Tatami ${tatami}`}
                      </h3>
                      <p className="mt-1 text-[12px] font-medium text-muted">Urutan pertandingan</p>
                    </div>
                    <Badge tone={tatami === 0 ? 'neutral' : 'ink'}>{list.length} match</Badge>
                  </div>
                  <div className="mt-4 space-y-2">
                    {list.map((match) => (
                      <div
                        key={match.id}
                        className="w-full rounded-[12px] border border-line bg-surface-2 px-3 py-3 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          <span className="grid size-7 shrink-0 place-items-center rounded-[8px] border border-line bg-surface text-[11px] font-bold text-muted-strong tnum">
                            {match.orderNo ?? '—'}
                          </span>
                          <p className="min-w-0 flex-1 break-words text-[11px] font-semibold uppercase leading-snug tracking-[0.08em] text-muted">
                            M{match.matchNo} • {match.label}
                          </p>
                          <span className="shrink-0">
                            <MatchStatusBadge status={match.status} />
                          </span>
                        </div>
                        <p className="mt-2 min-w-0 break-words text-[13px] font-semibold leading-snug text-fg [overflow-wrap:anywhere]">
                          <span>{match.a?.name ?? 'Menunggu'}</span>
                          <span className="mx-1.5 text-[11px] font-medium uppercase tracking-wide text-faint">
                            vs
                          </span>
                          <span>{match.b?.name ?? 'Menunggu'}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'pengaturan' ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Card className="p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 text-muted">
                <Settings2 className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="break-words font-display text-[26px] font-semibold uppercase leading-[1.02] text-fg">
                  Pengaturan nomor
                </h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                  Identitas, format, dan parameter pertandingan.
                </p>
              </div>
            </div>
            <div className="mt-5 grid gap-4">
              <Field label="Nama nomor" htmlFor="event-settings-name">
                <Input
                  id="event-settings-name"
                  value={settings.name}
                  onChange={(event) => setSettings({ ...settings, name: event.target.value })}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Disiplin" htmlFor="event-settings-discipline">
                  <Select
                    id="event-settings-discipline"
                    value={settings.discipline}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        discipline: event.target.value as 'kata' | 'kumite',
                      })
                    }
                  >
                    <option value="kata">Kata</option>
                    <option value="kumite">Kumite</option>
                  </Select>
                </Field>
                <Field label="Gender" htmlFor="event-settings-gender">
                  <Select
                    id="event-settings-gender"
                    value={settings.gender}
                    onChange={(event) =>
                      setSettings({ ...settings, gender: event.target.value as Gender })
                    }
                  >
                    <option value="male">Putra</option>
                    <option value="female">Putri</option>
                    <option value="mixed">Campuran</option>
                  </Select>
                </Field>
                <Field label="Status" htmlFor="event-settings-status">
                  <Select
                    id="event-settings-status"
                    value={settings.status}
                    onChange={(event) => setSettings({ ...settings, status: event.target.value })}
                  >
                    <option value="draft">Draf</option>
                    <option value="open">Pendaftaran</option>
                    <option value="drawn">Bagan terbit</option>
                    <option value="running">Berjalan</option>
                    <option value="completed">Selesai</option>
                  </Select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Kelompok umur" htmlFor="event-settings-age">
                  <Input
                    id="event-settings-age"
                    value={settings.ageGroup}
                    onChange={(event) => setSettings({ ...settings, ageGroup: event.target.value })}
                    placeholder="PRA PEMULA"
                  />
                </Field>
                <Field label="Kelas berat" htmlFor="event-settings-weight">
                  <Input
                    id="event-settings-weight"
                    value={settings.weightClass}
                    onChange={(event) =>
                      setSettings({ ...settings, weightClass: event.target.value })
                    }
                    placeholder="-30 kg"
                  />
                </Field>
                <Field
                  label="Tatami"
                  htmlFor="event-settings-tatami"
                  hint="Kosongkan untuk menempatkan dari halaman Jadwal."
                >
                  <Input
                    id="event-settings-tatami"
                    type="number"
                    min={1}
                    max={20}
                    value={settings.tatami}
                    onChange={(event) => setSettings({ ...settings, tatami: event.target.value })}
                    placeholder="Menyusul"
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {!festivalFlow ? (
                  <>
                    <Field
                      label="Ukuran bagan"
                      htmlFor="event-settings-size"
                      hint="Perubahan tidak mengubah bagan yang sudah ada."
                    >
                      <Select
                        id="event-settings-size"
                        value={settings.bracketSize}
                        onChange={(event) =>
                          setSettings({ ...settings, bracketSize: event.target.value })
                        }
                      >
                        <option value="">Otomatis</option>
                        {[4, 8, 16, 32, 64, 128].map((size) => (
                          <option key={size} value={size}>
                            {size} slot
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Juara 3" htmlFor="event-settings-bronze">
                      <Select
                        id="event-settings-bronze"
                        value={settings.thirdPlaceMode}
                        onChange={(event) =>
                          setSettings({
                            ...settings,
                            thirdPlaceMode: event.target.value as ThirdPlaceMode,
                          })
                        }
                      >
                        <option value="two_bronze">Dua perunggu</option>
                        <option value="bronze_match">Perebutan juara 3</option>
                      </Select>
                    </Field>
                  </>
                ) : null}
                <Field label="Mode kata" htmlFor="event-settings-kata">
                  <Select
                    id="event-settings-kata"
                    value={settings.kataMode}
                    onChange={(event) =>
                      setSettings({ ...settings, kataMode: event.target.value as KataMode })
                    }
                  >
                    <option value="wkf">WKF 5 juri</option>
                    <option value="flag">Flag vote</option>
                  </Select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Durasi kumite (detik)" htmlFor="event-settings-duration">
                  <Input
                    id="event-settings-duration"
                    type="number"
                    min={30}
                    max={600}
                    value={settings.matchDurationSec}
                    onChange={(event) =>
                      setSettings({ ...settings, matchDurationSec: event.target.value })
                    }
                  />
                </Field>
                <Field label="Jumlah juri kata" htmlFor="event-settings-judges">
                  <Input
                    id="event-settings-judges"
                    type="number"
                    min={1}
                    max={7}
                    value={settings.judgesCount}
                    onChange={(event) =>
                      setSettings({ ...settings, judgesCount: event.target.value })
                    }
                  />
                </Field>
              </div>
              <div className="flex justify-end border-t border-line pt-4">
                <Button
                  icon={Check}
                  loading={settingsMutation.isPending}
                  disabled={settings.name.trim().length < 3}
                  onClick={() => settingsMutation.mutate()}
                >
                  Simpan pengaturan
                </Button>
              </div>
            </div>
          </Card>

          <div className="min-w-0 space-y-5">
            <Card className="p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 text-muted">
                  <ListOrdered className="size-5" aria-hidden="true" />
                </span>
                <h2 className="min-w-0 break-words font-display text-[22px] font-semibold uppercase leading-[1.05] text-fg">
                  Format pertandingan
                </h2>
              </div>
              <div className="mt-4 space-y-3 text-[12.5px]">
                {festivalFlow ? (
                  <InfoRow label="Format" value="Festival — satu babak pasangan" />
                ) : null}
                <InfoRow label="Disiplin" value={isKata ? 'Kata' : 'Kumite'} />
                <InfoRow
                  label="Penilaian"
                  value={
                    isKata
                      ? event.kataMode === 'wkf'
                        ? 'WKF — 5 juri, teknik & atletik'
                        : 'Flag vote — juri mengangkat bendera'
                      : 'Poin langsung, waktu bersih'
                  }
                />
                <InfoRow
                  label="Papan skor"
                  value="Aplikasi desktop operator + layar tatami"
                />
              </div>
            </Card>

            <Card className="border-aka-line p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-aka-line bg-aka-soft text-aka-ink">
                  <Trash2 className="size-5" aria-hidden="true" />
                </span>
                <h2 className="min-w-0 break-words font-display text-[22px] font-semibold uppercase leading-[1.05] text-fg">
                  Hapus nomor
                </h2>
              </div>
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
                Menghapus nomor akan menghapus seluruh peserta, bagan, dan hasil pada nomor ini.
              </p>
              <Button
                variant="danger"
                size="sm"
                icon={Trash2}
                className="mt-4"
                onClick={() => setDeleteEventOpen(true)}
              >
                Hapus nomor pertandingan
              </Button>
            </Card>
          </div>
        </div>
      ) : null}

      <MatchModal
        match={selectedMatch}
        event={event}
        festival={showFestival}
        onClose={() => setSelectedMatch(null)}
        onChanged={() => {
          invalidateAll();
          setSelectedMatch(null);
        }}
      />

      <AddEntriesModal
        open={addEntriesOpen}
        onClose={() => setAddEntriesOpen(false)}
        eventId={eventId}
        athletes={athletesQuery.data?.athletes ?? []}
        loading={athletesQuery.isLoading}
        entries={entries}
        onAdded={() => {
          invalidateAll();
          setAddEntriesOpen(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(removeEntry)}
        onClose={() => setRemoveEntry(null)}
        onConfirm={() => removeEntry && removeEntryMutation.mutate(removeEntry.entryId)}
        loading={removeEntryMutation.isPending}
        title="Keluarkan peserta?"
        description={removeEntry?.name}
      >
        Peserta akan dihapus dari nomor ini. Data atlet tetap tersimpan di database kompetisi.
      </ConfirmDialog>

      <ConfirmDialog
        open={redrawOpen}
        onClose={() => setRedrawOpen(false)}
        onConfirm={() => drawMutation.mutate(true)}
        loading={drawMutation.isPending}
        title={festivalFlow ? 'Undi ulang pasangan festival?' : 'Undi ulang bagan?'}
        description="Semua hasil pertandingan pada bagan ini akan dihapus."
        confirmLabel="Undi ulang"
      >
        {festivalFlow
          ? 'Pasangan, sisi AKA/AO, dan bye akan diundi ulang secara acak. Hasil, jadwal, dan medali lama pada nomor ini akan hilang.'
          : 'Bagan baru akan dibuat dengan pengaturan undian saat ini. Hasil, jadwal, dan medali lama pada nomor ini akan hilang.'}
      </ConfirmDialog>

      <ConfirmDialog
        open={resetDrawOpen}
        onClose={() => setResetDrawOpen(false)}
        onConfirm={() => resetDrawMutation.mutate()}
        loading={resetDrawMutation.isPending}
        title="Reset bagan?"
        description="Bagan dan seluruh hasil akan dihapus."
        confirmLabel="Reset bagan"
      >
        Nomor akan kembali ke status pendaftaran. Peserta tetap tersimpan dan bisa diundi ulang
        setelah data diperbaiki.
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteEventOpen}
        onClose={() => setDeleteEventOpen(false)}
        onConfirm={() => deleteEventMutation.mutate()}
        loading={deleteEventMutation.isPending}
        title="Hapus nomor pertandingan?"
        description={event.name}
        confirmLabel="Hapus permanen"
      >
        Seluruh peserta, bagan, jadwal, dan hasil pada nomor ini akan dihapus permanen.
      </ConfirmDialog>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-muted">{label}</span>
      <span className="min-w-0 break-words text-right font-semibold text-fg">{value}</span>
    </div>
  );
}

function SideCard({
  side,
  entry,
  winner,
  selected,
  onSelect,
  disabled,
}: {
  side: 'aka' | 'ao';
  entry: MatchRow['a'];
  winner: boolean;
  selected: boolean;
  onSelect?: () => void;
  disabled?: boolean;
}) {
  const isAka = side === 'aka';
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled || !entry || !onSelect}
      className={clsx(
        'relative w-full overflow-hidden rounded-[14px] border p-3.5 text-left transition sm:p-4',
        isAka ? 'border-aka-line bg-aka-soft' : 'border-ao-line bg-ao-soft',
        selected && (isAka ? 'ring-2 ring-aka' : 'ring-2 ring-ao'),
        !entry && 'opacity-70',
        onSelect && entry && !disabled && 'hover:brightness-[0.98]',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-[5px] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white',
            isAka ? 'bg-aka' : 'bg-ao',
          )}
        >
          {isAka ? 'Aka' : 'Ao'}
        </span>
        {winner ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.06em] text-jade-ink">
            <Check className="size-3" aria-hidden="true" /> Pemenang
          </span>
        ) : selected ? (
          <span
            className={clsx(
              'text-[11px] font-bold uppercase tracking-[0.06em]',
              isAka ? 'text-aka-ink' : 'text-ao-ink',
            )}
          >
            Dipilih
          </span>
        ) : null}
      </div>
      <p
        className={clsx(
          'mt-2.5 break-words text-[15px] font-bold leading-tight [overflow-wrap:anywhere] sm:text-[16px]',
          entry ? 'text-fg' : 'font-medium italic text-muted',
        )}
      >
        {entry?.name ?? 'Menunggu'}
      </p>
      <p className="mt-1 break-words text-[11.5px] uppercase leading-snug tracking-[0.05em] text-muted">
        {entry?.contingent ?? 'belum ditentukan'}
      </p>
    </button>
  );
}

function MatchModal({
  match,
  event,
  festival = false,
  onClose,
  onChanged,
}: {
  match: MatchRow | null;
  event: EventDetail;
  festival?: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [winner, setWinner] = useState<'aka' | 'ao' | null>(null);
  const [scoreA, setScoreA] = useState('0');
  const [scoreB, setScoreB] = useState('0');
  const [resetArmed, setResetArmed] = useState(false);

  useEffect(() => {
    if (!match) return;
    setWinner(null);
    setScoreA(String(match.scoreA ?? 0));
    setScoreB(String(match.scoreB ?? 0));
    setResetArmed(false);
  }, [match]);

  const invalidate = () => {
    if (!match) return;
    void queryClient.invalidateQueries({ queryKey: ['draw', match.eventId] });
    void queryClient.invalidateQueries({ queryKey: ['event', match.eventId] });
    void queryClient.invalidateQueries({ queryKey: ['competition', event.competitionId] });
  };

  const startMutation = useMutation({
    mutationFn: () => api(`/matches/${match?.id}/start`, { method: 'POST' }),
    onSuccess: () => {
      invalidate();
      toast('Pertandingan dimulai.', { tone: 'success' });
      onChanged();
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const resultMutation = useMutation({
    mutationFn: () =>
      api(`/matches/${match?.id}/result`, {
        method: 'POST',
        body: JSON.stringify({
          winner,
          scoreA: Number(scoreA) || 0,
          scoreB: Number(scoreB) || 0,
          result: {
            kind: event.discipline,
            savedBy: 'web-admin',
            savedAt: new Date().toISOString(),
          },
        }),
      }),
    onSuccess: () => {
      invalidate();
      toast('Hasil pertandingan disimpan.', { tone: 'success' });
      onChanged();
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const resetMutation = useMutation({
    mutationFn: () => api(`/matches/${match?.id}/reset`, { method: 'POST' }),
    onSuccess: () => {
      invalidate();
      toast('Hasil pertandingan direset.', { tone: 'success' });
      onChanged();
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  if (!match) return null;

  const terminal = ['completed', 'walkover', 'empty'].includes(match.status);
  const canPlay = Boolean(match.a && match.b);
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  const winnerLabel = match.winner?.name;

  return (
    <Modal
      open={Boolean(match)}
      onClose={onClose}
      title={`Pertandingan ${match.matchNo}`}
      description={`${match.label} • ${event.name}`}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Tutup
          </Button>
          {!terminal && canPlay ? (
            <>
              {match.status !== 'live' ? (
                <Button
                  variant="secondary"
                  icon={CircleDot}
                  loading={startMutation.isPending}
                  onClick={() => startMutation.mutate()}
                >
                  Mulai pertandingan
                </Button>
              ) : null}
              <Button
                icon={Check}
                loading={resultMutation.isPending}
                disabled={!winner}
                onClick={() => resultMutation.mutate()}
              >
                Simpan hasil
              </Button>
            </>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <MatchStatusBadge status={match.status} />
          {match.isBronze ? <Badge tone="amber">Perebutan juara 3</Badge> : null}
          <span className="text-[12px] text-muted tnum">
            {match.startedAt
              ? `Mulai ${new Date(match.startedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`
              : 'Belum dimulai'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
          <SideCard
            side="aka"
            entry={match.a}
            winner={akaWins}
            selected={winner === 'aka'}
            onSelect={terminal ? undefined : () => setWinner('aka')}
            disabled={!canPlay}
          />
          <div className="text-center font-display text-[26px] font-semibold uppercase leading-none text-faint">
            VS
          </div>
          <SideCard
            side="ao"
            entry={match.b}
            winner={aoWins}
            selected={winner === 'ao'}
            onSelect={terminal ? undefined : () => setWinner('ao')}
            disabled={!canPlay}
          />
        </div>

        {!canPlay && !terminal ? (
          <div className="rounded-[12px] border border-line bg-surface-2 p-3.5 text-[12.5px] leading-relaxed text-muted">
            {festival
              ? 'Sisi kosong pertandingan ini menunggu pemenang pertandingan pertama (M1). Hasil bisa dicatat setelah kedua sisi terisi.'
              : 'Pertandingan ini menunggu peserta dari babak sebelumnya. Hasil bisa dicatat setelah kedua sisi terisi.'}
          </div>
        ) : null}

        {terminal ? (
          <div className="rounded-[14px] border border-jade-line bg-jade-soft p-4 text-jade-ink">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em]">
                  Hasil tercatat
                </p>
                <p className="mt-1.5 break-words font-display text-[26px] font-semibold uppercase leading-none">
                  {winnerLabel ?? (match.status === 'walkover' ? match.a?.name ?? match.b?.name : '—')}
                </p>
                <p className="mt-1.5 text-[12.5px] font-semibold tnum">
                  Skor {match.scoreA ?? 0} — {match.scoreB ?? 0}
                </p>
                {festival ? (
                  <p className="mt-2 max-w-prose text-[12px] leading-relaxed">
                    Catatan pertandingan: pemenang = emas, yang kalah = perak. Medali akhir seluruh
                    peserta dihitung setelah semua pertandingan selesai.
                  </p>
                ) : null}
              </div>
              {!resetArmed ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={RotateCcw}
                  onClick={() => setResetArmed(true)}
                >
                  Reset hasil
                </Button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setResetArmed(false)}>
                    Batal
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={resetMutation.isPending}
                    onClick={() => resetMutation.mutate()}
                  >
                    Ya, reset
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : canPlay ? (
          <div className="grid gap-3 rounded-[14px] border border-line bg-surface-2 p-4 sm:grid-cols-2">
            <Field label="Skor Aka" htmlFor="score-aka">
              <Input
                id="score-aka"
                type="number"
                min={0}
                max={999}
                inputMode="numeric"
                value={scoreA}
                onChange={(event) => setScoreA(event.target.value)}
              />
            </Field>
            <Field label="Skor Ao" htmlFor="score-ao">
              <Input
                id="score-ao"
                type="number"
                min={0}
                max={999}
                inputMode="numeric"
                value={scoreB}
                onChange={(event) => setScoreB(event.target.value)}
              />
            </Field>
            <p className="text-[12px] leading-relaxed text-muted sm:col-span-2">
              Pilih pemenang dengan menekan kartu Aka atau Ao di atas, lalu simpan hasil. Untuk
              pertandingan Kumite, skor diisi sesuai poin akhir.
            </p>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

function AddEntriesModal({
  open,
  onClose,
  eventId,
  athletes,
  entries,
  loading,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  eventId: string;
  athletes: Athlete[];
  entries: EntryRow[];
  loading: boolean;
  onAdded: () => void;
}) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) {
      setSearch('');
      setSelected(new Set());
    }
  }, [open]);

  const entered = useMemo(() => new Set(entries.map((entry) => entry.athleteId)), [entries]);
  const candidates = useMemo(() => {
    const term = search.trim().toLowerCase();
    return athletes
      .filter((athlete) => !entered.has(athlete.id))
      .filter((athlete) => {
        if (!term) return true;
        return (
          athlete.name.toLowerCase().includes(term) ||
          (athlete.contingentName ?? '').toLowerCase().includes(term)
        );
      });
  }, [athletes, entered, search]);

  const mutation = useMutation({
    mutationFn: () =>
      api(`/events/${eventId}/entries`, {
        method: 'POST',
        body: JSON.stringify({ athleteIds: [...selected] }),
      }),
    onSuccess: () => {
      toast(`${selected.size} peserta ditambahkan.`, { tone: 'success' });
      onAdded();
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tambah peserta"
      description="Pilih atlet dari database kompetisi. Atlet yang sudah terdaftar tidak ditampilkan."
      size="lg"
      footer={
        <>
          <span className="mr-auto text-[12.5px] font-semibold text-muted tnum">
            {selected.size} dipilih
          </span>
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button
            icon={Plus}
            loading={mutation.isPending}
            disabled={selected.size === 0}
            onClick={() => mutation.mutate()}
          >
            Tambahkan
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari atlet atau kontingen..."
            aria-label="Cari atlet atau kontingen"
            className="pl-10"
            data-autofocus
          />
        </div>

        {loading ? (
          <LoadingPanel label="Memuat daftar atlet" rows={4} />
        ) : candidates.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-line-strong bg-surface-2 px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
            {athletes.length === 0
              ? 'Belum ada atlet di kompetisi ini. Tambahkan atlet lewat tab Peserta di workspace kompetisi.'
              : 'Semua atlet sudah terdaftar di nomor ini, atau tidak ada yang cocok dengan pencarian.'}
          </div>
        ) : (
          <div className="max-h-[46vh] space-y-1.5 overflow-y-auto pr-1 scrollbar-thin">
            {candidates.map((athlete) => {
              const checked = selected.has(athlete.id);
              return (
                <button
                  key={athlete.id}
                  type="button"
                  onClick={() => toggle(athlete.id)}
                  aria-pressed={checked}
                  className={clsx(
                    'flex min-h-[56px] w-full items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left transition-colors',
                    checked
                      ? 'border-ink bg-ink text-white'
                      : 'border-line bg-surface-2 hover:border-line-strong hover:bg-surface-3',
                  )}
                >
                  <span
                    className={clsx(
                      'grid size-5 shrink-0 place-items-center rounded-[6px] border',
                      checked
                        ? 'border-white/40 bg-paper text-ink'
                        : 'border-line-strong bg-surface',
                    )}
                    aria-hidden="true"
                  >
                    {checked ? <Check className="size-3.5" /> : null}
                  </span>
                  <Avatar name={athlete.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[13px] font-semibold leading-snug">
                      {athlete.name}
                    </span>
                    <span
                      className={clsx(
                        'mt-0.5 block break-words text-[11.5px] leading-snug',
                        checked ? 'text-white/65' : 'text-muted',
                      )}
                    >
                      {athlete.contingentName ?? 'Tanpa kontingen'}
                      {athlete.gender ? ` • ${genderLabel(athlete.gender)}` : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
