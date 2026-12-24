import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Link2,
  RotateCcw,
  Table2,
  UploadCloud,
  Users,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, apiUrl, formatApiError } from '../lib/api';
import { useToast } from '../lib/toast';
import { disciplineLabel, genderLabel } from '../lib/labels';
import type {
  Competition,
  ImportPreview,
  ImportSheet,
  ImportedEvent,
} from '../lib/types';
import {
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  Field,
  InlineAlert,
  Input,
  LoadingPanel,
  PageHeader,
  Tabs,
  buttonClass,
} from '../components/ui';

interface PreviewResponse {
  source: string;
  sheets: ImportSheet[];
  preview: ImportPreview;
  sheetName: string;
  warnings: string[];
}

interface CommitResponse {
  ok: boolean;
  eventsCreated: number;
  eventsUpdated: number;
  athletesCreated: number;
  entriesCreated: number;
  skipped: number;
}

type SourceMode = 'url' | 'file';

export function ImportPage() {
  const { competitionId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [mode, setMode] = useState<SourceMode>('url');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<PreviewResponse | null>(null);
  const [activeSheetName, setActiveSheetName] = useState('');
  const [included, setIncluded] = useState<Record<number, boolean>>({});
  const [names, setNames] = useState<Record<number, string>>({});
  const [committed, setCommitted] = useState<CommitResponse | null>(null);

  const competitionQuery = useQuery({
    queryKey: ['competition', competitionId],
    queryFn: () => api<{ competition: Competition }>(`/competitions/${competitionId}`),
    enabled: Boolean(competitionId),
  });
  const competition = competitionQuery.data?.competition;

  useEffect(() => {
    document.title = 'Impor peserta — Tatami Arena';
  }, []);

  const activeSheet = useMemo(
    () => result?.sheets.find((sheet) => sheet.name === activeSheetName) ?? null,
    [result, activeSheetName],
  );
  const events: ImportedEvent[] = activeSheet?.preview.events ?? [];

  const resetSelection = (sheet: ImportSheet) => {
    setIncluded(
      Object.fromEntries(sheet.preview.events.map((_event, index) => [index, true])),
    );
    setNames(
      Object.fromEntries(sheet.preview.events.map((event, index) => [index, event.name])),
    );
  };

  const previewMutation = useMutation({
    mutationFn: async () => {
      if (mode === 'url') {
        return api<PreviewResponse>('/import/preview', {
          method: 'POST',
          body: JSON.stringify({ url: url.trim() }),
        });
      }
      if (!file) throw new Error('Pilih file XLSX atau CSV terlebih dahulu.');
      const form = new FormData();
      form.append('file', file);
      return api<PreviewResponse>('/import/preview', { method: 'POST', body: form });
    },
    onSuccess: (data) => {
      setResult(data);
      setCommitted(null);
      const first =
        data.sheets.find((sheet) => sheet.eventCount > 0) ?? data.sheets[0] ?? null;
      if (first) {
        setActiveSheetName(first.name);
        resetSelection(first);
      }
      if (data.sheets.length === 0) {
        toast('Tidak ada data yang bisa dibaca dari sumber ini.', { tone: 'error' });
      } else {
        toast('Pratinjau impor siap.', { tone: 'success' });
      }
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const commitMutation = useMutation({
    mutationFn: () => {
      const payload = events
        .map((event, index) => ({ event, index }))
        .filter(({ index }) => included[index] !== false)
        .map(({ event, index }) => ({
          name: (names[index] ?? event.name).trim(),
          discipline: event.discipline,
          gender: event.gender,
          ageGroup: event.ageGroup,
          weightClass: event.weightClass,
          tatami: event.tatami ?? null,
          athletes: event.athletes.map((athlete) => ({
            no: athlete.no ?? null,
            name: athlete.name,
            contingent: athlete.contingent,
          })),
        }))
        .filter((event) => event.name.length > 0 && event.athletes.length > 0);
      return api<CommitResponse>('/import/commit', {
        method: 'POST',
        body: JSON.stringify({ competitionId, events: payload }),
      });
    },
    onSuccess: (data) => {
      setCommitted(data);
      void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
      toast('Data peserta berhasil disimpan.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const selectedCount = events.filter((_event, index) => included[index] !== false).length;
  const selectedAthletes = events
    .filter((_event, index) => included[index] !== false)
    .reduce((sum, event) => sum + event.athletes.length, 0);

  const switchSheet = (name: string) => {
    const sheet = result?.sheets.find((item) => item.name === name);
    if (!sheet) return;
    setActiveSheetName(name);
    resetSelection(sheet);
  };

  const onFiles = (files: FileList | null) => {
    const next = files?.[0];
    if (!next) return;
    const lower = next.name.toLowerCase();
    if (!/\.(xlsx|xls|csv|txt)$/.test(lower)) {
      toast('Format file harus XLSX, XLS, atau CSV.', { tone: 'error' });
      return;
    }
    if (next.size > 4 * 1024 * 1024) {
      toast('Ukuran file maksimal 4 MB. Pecah file atau gunakan tautan Google Sheets.', {
        tone: 'error',
      });
      return;
    }
    setFile(next);
    setMode('file');
  };

  const reset = () => {
    setResult(null);
    setCommitted(null);
    setActiveSheetName('');
    setIncluded({});
    setNames({});
  };

  const steps = [
    { label: 'Sumber data', done: Boolean(result) },
    { label: 'Pratinjau', done: Boolean(result) && !committed },
    { label: 'Tersimpan', done: Boolean(committed) },
  ];
  const currentStep = committed ? 3 : result ? 1 : 0;

  return (
    <div className="space-y-7">
      <PageHeader
        back={
          <Link
            to={`/kompetisi/${competitionId}`}
            className="inline-flex min-h-9 max-w-full items-start gap-1.5 rounded-md py-1.5 text-left text-[12.5px] font-semibold text-muted transition-colors hover:text-fg"
          >
            <ArrowLeft className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{competition?.name ?? 'Kompetisi'}</span>
          </Link>
        }
        title="Impor peserta"
        description="Unduh template siap isi, tempel tautan Google Sheets publik, atau unggah file XLSX/CSV. Sistem membaca nama nomor, tatami, disiplin, gender, kelas berat, dan daftar atlet secara otomatis, termasuk formulir pendaftaran per kontingen/dojo."
        actions={
          <>
            <a
              href={apiUrl('/import/template')}
              download="template-impor-tatami-arena.xlsx"
              className={buttonClass('secondary', 'md')}
            >
              <Download className="size-4" aria-hidden="true" /> Template XLSX
            </a>
            {result ? (
              <Button variant="secondary" icon={RotateCcw} onClick={reset}>
                Mulai ulang
              </Button>
            ) : null}
          </>
        }
      />

      <ol className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-label="Tahap impor">
        {steps.map((step, index) => {
          const active = index === currentStep;
          return (
            <li key={step.label} className="flex items-center gap-3">
              <span
                className={clsx(
                  'inline-flex items-center gap-2 text-[12.5px] font-semibold',
                  step.done || active ? 'text-fg' : 'text-faint',
                )}
                aria-current={active ? 'step' : undefined}
              >
                <span
                  className={clsx(
                    'grid size-6 place-items-center rounded-full border text-[11px] font-bold tnum',
                    step.done
                      ? 'border-jade bg-jade text-white'
                      : active
                        ? 'border-fg bg-fg text-canvas'
                        : 'border-line bg-surface text-faint',
                  )}
                >
                  {step.done ? <Check className="size-3.5" aria-hidden="true" /> : index + 1}
                </span>
                {step.label}
              </span>
              {index < steps.length - 1 ? <span className="h-px w-8 bg-line-strong" aria-hidden="true" /> : null}
            </li>
          );
        })}
      </ol>

      {committed ? (
        <Card className="p-6 sm:p-8">
          <div className="max-w-2xl">
            <span className="grid size-12 place-items-center rounded-[12px] border border-jade-line bg-jade-soft text-jade-ink">
              <CheckCircle2 className="size-6" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-[34px] font-semibold uppercase leading-none text-fg">
              Impor selesai
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
              Data sudah masuk ke kompetisi <strong className="font-semibold text-fg">{competition?.name}</strong>. Nomor
              baru siap diundi, peserta bisa ditambah dari database atlet.
            </p>
            <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-line bg-line lg:grid-cols-4">
              {[
                { label: 'Nomor baru', value: committed.eventsCreated },
                { label: 'Nomor diperbarui', value: committed.eventsUpdated },
                { label: 'Atlet baru', value: committed.athletesCreated },
                { label: 'Pendaftaran', value: committed.entriesCreated },
              ].map((item) => (
                <div key={item.label} className="bg-surface-2 p-4">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {item.label}
                  </dt>
                  <dd className="mt-1.5 font-display text-[32px] font-semibold leading-none text-fg tnum">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
            {committed.skipped > 0 ? (
              <p className="mt-3 text-[12px] text-muted">
                {committed.skipped} baris dilewati karena duplikat atau tidak lengkap.
              </p>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Button onClick={() => navigate(`/kompetisi/${competitionId}?tab=nomor`)}>
                Buka daftar nomor <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
              <Button variant="secondary" onClick={reset} icon={FileUp}>
                Impor lagi
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,330px)]">
          <div className="min-w-0 space-y-5">
            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-[9px] border border-line bg-surface-2 font-display text-[17px] font-semibold text-fg tnum">
                    1
                  </span>
                  <h2 className="font-display text-[27px] font-semibold uppercase leading-none text-fg">
                    Sumber data
                  </h2>
                </div>
                <Tabs
                  items={[
                    { value: 'url', label: 'Google Sheets' },
                    { value: 'file', label: 'File XLSX / CSV' },
                  ]}
                  value={mode}
                  onChange={(value) => setMode(value as SourceMode)}
                  variant="pills"
                  ariaLabel="Jenis sumber data"
                />
              </div>

              {mode === 'url' ? (
                <div className="mt-5">
                  <Field
                    label="Tautan Google Sheets publik"
                    htmlFor="import-url"
                    hint="Bagikan sheet dengan akses 'Siapa saja yang memiliki link'. Sistem akan mengunduh sheet sebagai XLSX."
                  >
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <Link2
                          className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint"
                          aria-hidden="true"
                        />
                        <Input
                          id="import-url"
                          value={url}
                          onChange={(event) => setUrl(event.target.value)}
                          placeholder="https://docs.google.com/spreadsheets/d/..."
                          className="pl-10"
                        />
                      </div>
                      <Button
                        icon={Table2}
                        loading={previewMutation.isPending}
                        disabled={!url.trim().startsWith('http')}
                        onClick={() => previewMutation.mutate()}
                        className="sm:self-start"
                      >
                        Baca data
                      </Button>
                    </div>
                  </Field>
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  <label
                    onDragOver={(event) => {
                      event.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(event) => {
                      event.preventDefault();
                      setDragging(false);
                      onFiles(event.dataTransfer.files);
                    }}
                    className={clsx(
                      'flex cursor-pointer flex-col items-center justify-center rounded-[14px] border-2 border-dashed px-6 py-10 text-center transition-colors focus-within:border-ao',
                      dragging
                        ? 'border-ao bg-ao-soft'
                        : 'border-line-strong bg-surface-2 hover:border-muted hover:bg-surface-3',
                    )}
                  >
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv,.txt"
                      className="sr-only"
                      onChange={(event) => onFiles(event.target.files)}
                    />
                    <span className="grid size-12 place-items-center rounded-[12px] border border-line bg-surface text-muted">
                      <UploadCloud className="size-6" aria-hidden="true" />
                    </span>
                    <p className="mt-3 max-w-full break-all text-[13.5px] font-semibold text-fg">
                      {file ? file.name : 'Letakkan file di sini atau klik untuk memilih'}
                    </p>
                    <p className="mt-1 text-[12px] text-muted">
                      XLSX, XLS, atau CSV, maksimal 4 MB
                    </p>
                  </label>
                  <div className="flex justify-end">
                    <Button
                      icon={FileSpreadsheet}
                      loading={previewMutation.isPending}
                      disabled={!file}
                      onClick={() => previewMutation.mutate()}
                    >
                      Baca file
                    </Button>
                  </div>
                </div>
              )}
            </Card>

            {previewMutation.isPending ? (
              <LoadingPanel label="Membaca sumber data" rows={4} />
            ) : result ? (
              <Card className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-[9px] border border-line bg-surface-2 font-display text-[17px] font-semibold text-fg tnum">
                      2
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-display text-[27px] font-semibold uppercase leading-none text-fg">
                        Pratinjau impor
                      </h2>
                      <p className="mt-2 break-words text-[12px] text-muted">
                        Sumber:{' '}
                        {result.source === 'google'
                          ? 'Google Sheets'
                          : result.source === 'xlsx'
                            ? 'File XLSX'
                            : result.source === 'csv'
                              ? 'File CSV'
                              : 'Data baris'}
                        {result.sheetName ? `, sheet "${result.sheetName}"` : ''}
                      </p>
                    </div>
                  </div>
                  <Badge tone="green">
                    {selectedCount} nomor, {selectedAthletes} atlet dipilih
                  </Badge>
                </div>

                {result.sheets.length > 1 ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {result.sheets.map((sheet) => (
                      <button
                        key={sheet.name}
                        type="button"
                        onClick={() => switchSheet(sheet.name)}
                        aria-pressed={sheet.name === activeSheetName}
                        className={clsx(
                          'inline-flex max-w-full items-center gap-2 rounded-[10px] border px-3 py-2 text-left text-[12px] font-semibold transition-colors',
                          sheet.name === activeSheetName
                            ? 'border-fg bg-fg text-canvas'
                            : 'border-line bg-surface text-muted-strong hover:border-line-strong hover:text-fg',
                        )}
                      >
                        <span className="min-w-0 break-words">{sheet.name}</span>
                        <span
                          className={clsx(
                            'rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-bold tnum',
                            sheet.name === activeSheetName
                              ? 'bg-canvas/15 text-canvas'
                              : 'bg-surface-3 text-muted',
                          )}
                        >
                          {sheet.eventCount}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <Divider className="my-5" />

                {events.length === 0 ? (
                  <EmptyState
                    icon={AlertTriangle}
                    title="Tidak ada nomor terbaca"
                    description="Pastikan sheet memiliki baris judul nomor pertandingan dan daftar atlet di bawahnya. Coba pilih sheet lain atau periksa format data."
                    action={
                      <Button variant="secondary" icon={RotateCcw} onClick={reset}>
                        Ganti sumber
                      </Button>
                    }
                  />
                ) : (
                  <div className="space-y-4">
                    {activeSheet?.preview.warnings?.length ? (
                      <InlineAlert tone="warning" title="Catatan pembacaan">
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                          {activeSheet.preview.warnings.slice(0, 5).map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      </InlineAlert>
                    ) : null}

                    <div className="divide-y divide-line border-y border-line">
                      {events.map((event, index) => {
                        const checked = included[index] !== false;
                        return (
                          <div
                            key={`${event.name}-${index}`}
                            className={clsx(
                              'py-4 transition-opacity',
                              !checked && 'opacity-55',
                            )}
                          >
                            <div className="flex items-start gap-3">
                              <input
                                type="checkbox"
                                className="mt-1 size-[18px] shrink-0 accent-fg"
                                checked={checked}
                                onChange={(event_) =>
                                  setIncluded({ ...included, [index]: event_.target.checked })
                                }
                                aria-label={`Sertakan ${event.name}`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge tone={event.discipline === 'kumite' ? 'red' : 'violet'}>
                                    {disciplineLabel(event.discipline ?? 'kata')}
                                  </Badge>
                                  {event.gender ? (
                                    <Badge tone="neutral">{genderLabel(event.gender)}</Badge>
                                  ) : null}
                                  {event.ageGroup ? (
                                    <Badge tone="neutral">{event.ageGroup}</Badge>
                                  ) : null}
                                  {event.weightClass ? (
                                    <Badge tone="neutral">{event.weightClass}</Badge>
                                  ) : null}
                                  {event.tatami ? (
                                    <Badge tone="ink">Tatami {event.tatami}</Badge>
                                  ) : (
                                    <Badge tone="neutral">Tatami menyusul</Badge>
                                  )}
                                  <Badge tone="blue">
                                    <Users className="size-3" aria-hidden="true" /> {event.athletes.length} atlet
                                  </Badge>
                                </div>
                                <Input
                                  value={names[index] ?? event.name}
                                  onChange={(event_) =>
                                    setNames({ ...names, [index]: event_.target.value })
                                  }
                                  className="mt-2.5 font-semibold"
                                  aria-label="Nama nomor pertandingan"
                                />
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {event.athletes.slice(0, 8).map((athlete, athleteIndex) => (
                                    <span
                                      key={`${athlete.name}-${athleteIndex}`}
                                      className="max-w-full break-words rounded-[6px] border border-line bg-surface-2 px-2 py-0.5 text-[11.5px] text-muted-strong"
                                      title={athlete.contingent}
                                    >
                                      {athlete.name}
                                    </span>
                                  ))}
                                  {event.athletes.length > 8 ? (
                                    <span className="rounded-[6px] bg-surface-3 px-2 py-0.5 text-[11.5px] font-semibold text-muted">
                                      +{event.athletes.length - 8} lainnya
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-line bg-surface-2 p-4">
                      <p className="max-w-md text-[12.5px] leading-relaxed text-muted">
                        Nomor dengan nama yang sama akan digabung. Peserta duplikat dilewati
                        otomatis.
                      </p>
                      <Button
                        icon={FileUp}
                        loading={commitMutation.isPending}
                        disabled={selectedCount === 0}
                        onClick={() => commitMutation.mutate()}
                      >
                        Simpan {selectedCount} nomor
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            ) : null}
          </div>

          <aside className="min-w-0 space-y-4">
            <Card className="overflow-hidden p-0">
              <div className="border-b border-line bg-surface-2 p-5">
                <h3 className="font-display text-[24px] font-semibold uppercase leading-none text-fg">
                  Format yang didukung
                </h3>
                <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
                  Sistem mengenali judul nomor dan blok atlet di bawahnya.
                </p>
                <a
                  href={apiUrl('/import/template')}
                  download="template-impor-tatami-arena.xlsx"
                  className={buttonClass('secondary', 'sm', 'mt-3')}
                >
                  <Download className="size-3.5" aria-hidden="true" /> Unduh template siap isi
                </a>
              </div>
              <ul className="divide-y divide-line">
                {[
                  {
                    title: 'Template Tatami Arena',
                    text: 'Kolom NOMOR PERTANDINGAN, TATAMI, DISIPLIN, GENDER, KELOMPOK USIA, KELAS BERAT, NO, NAMA, dan KONTINGEN sudah cocok dengan aplikasi.',
                  },
                  {
                    title: 'Rekap multi-nomor',
                    text: 'Satu sheet berisi beberapa nomor, masing-masing dengan daftar atlet.',
                  },
                  {
                    title: 'Satu nomor per sheet',
                    text: 'Nama sheet dipakai sebagai nama nomor jika tidak ada judul.',
                  },
                  {
                    title: 'Kolom NO / NAMA / KONTINGEN',
                    text: 'Urutan kolom umum peserta juga dikenali.',
                  },
                  {
                    title: 'Beberapa sheet sekaligus',
                    text: 'Pilih sheet yang ingin diimpor pada pratinjau.',
                  },
                ].map((item) => (
                  <li key={item.title} className="flex gap-2.5 p-4">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-jade-text" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="break-words text-[12.5px] font-semibold text-fg">{item.title}</p>
                      <p className="mt-0.5 break-words text-[12px] leading-relaxed text-muted">{item.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-5">
              <h3 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
                Tips
              </h3>
              <ul className="mt-3 space-y-2.5 text-[12.5px] leading-relaxed text-muted">
                <li className="flex gap-2">
                  <span className="text-faint" aria-hidden="true">•</span>
                  <span>Pastikan baris judul nomor berada tepat di atas daftar atlet.</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-faint" aria-hidden="true">•</span>
                  <span>
                    Tulis kelas berat seperti <span className="font-semibold text-fg">-30 kg</span> atau{' '}
                    <span className="font-semibold text-fg">+35 kg</span>.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="text-faint" aria-hidden="true">•</span>
                  <span>Kolom TATAMI opsional; nomor tetap bisa ditempatkan nanti di tab Jadwal.</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-faint" aria-hidden="true">•</span>
                  <span>Nama kontingen yang sama akan digabung otomatis.</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-faint" aria-hidden="true">•</span>
                  <span>Impor ulang aman: peserta yang sudah ada tidak diduplikasi.</span>
                </li>
              </ul>
            </Card>

            {competitionQuery.isLoading ? (
              <LoadingPanel label="Memuat kompetisi tujuan" rows={1} />
            ) : competition ? (
              <Card className="p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                  Tujuan impor
                </p>
                <p className="mt-1.5 break-words font-display text-[21px] font-semibold uppercase leading-tight text-fg">
                  {competition.name}
                </p>
                <p className="mt-1 text-[12px] text-muted">
                  {competition.eventCount ?? 0} nomor, {competition.athleteCount ?? 0} atlet saat ini
                </p>
              </Card>
            ) : null}
          </aside>
        </div>
      )}
    </div>
  );
}
