import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Link2,
  RotateCcw,
  Sparkles,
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
  Input,
  PageHeader,
  Spinner,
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

  return (
    <div className="space-y-6">
      <PageHeader
        back={
          <Link
            to={`/kompetisi/${competitionId}`}
            className="inline-flex max-w-full items-start gap-1.5 text-left text-[11px] font-semibold text-slate-500 hover:text-ink"
          >
            <ArrowLeft className="mt-0.5 size-3.5 shrink-0" />
            <span className="min-w-0 break-words">{competition?.name ?? 'Kompetisi'}</span>
          </Link>
        }
        eyebrow="Impor peserta"
        title="Tarik data dari spreadsheet"
        description="Unduh template siap isi, tempel tautan Google Sheets publik, atau unggah file XLSX/CSV. Sistem membaca nama nomor, tatami, disiplin, gender, kelas berat, dan daftar atlet secara otomatis — termasuk formulir pendaftaran per kontingen/dojo."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={apiUrl('/import/template')}
              download="template-impor-tatami-arena.xlsx"
              className={buttonClass('secondary', 'sm')}
            >
              <Download className="size-3.5" /> Template XLSX
            </a>
            {result ? (
              <Button variant="secondary" icon={RotateCcw} onClick={reset}>
                Mulai ulang
              </Button>
            ) : null}
          </div>
        }
      />

      <ol className="flex flex-wrap items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.14em]">
        {[
          { label: 'Sumber data', done: Boolean(result) },
          { label: 'Pratinjau', done: Boolean(result) && !committed },
          { label: 'Tersimpan', done: Boolean(committed) },
        ].map((step, index) => (
          <li key={step.label} className="flex items-center gap-2">
            <span
              className={clsx(
                'grid size-6 place-items-center rounded-full',
                step.done ? 'bg-emerald-600 text-white' : 'bg-white text-slate-400 ring-1 ring-line',
              )}
            >
              {step.done ? <CheckCircle2 className="size-3.5" /> : index + 1}
            </span>
            <span className={step.done ? 'text-ink' : 'text-slate-400'}>{step.label}</span>
            {index < 2 ? <span className="mx-1 h-px w-6 bg-line" /> : null}
          </li>
        ))}
      </ol>

      {committed ? (
        <Card className="relative overflow-hidden p-6 sm:p-8">
            <div className="relative max-w-2xl">
            <span className="grid size-12 place-items-center rounded-2xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="size-6" />
            </span>
            <h2 className="mt-4 font-display text-3xl font-semibold uppercase tracking-wide text-ink">
              Impor selesai
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-600">
              Data sudah masuk ke kompetisi <strong>{competition?.name}</strong>. Nomor baru siap
              diundi, peserta bisa ditambah dari database atlet.
            </p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Nomor baru', value: committed.eventsCreated },
                { label: 'Nomor diperbarui', value: committed.eventsUpdated },
                { label: 'Atlet baru', value: committed.athletesCreated },
                { label: 'Pendaftaran', value: committed.entriesCreated },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-line bg-paper-soft/55 p-3">
                  <p className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-400">
                    {item.label}
                  </p>
                  <p className="mt-0.5 font-display text-2xl font-semibold text-ink">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
            {committed.skipped > 0 ? (
              <p className="mt-3 text-[11px] text-slate-500">
                {committed.skipped} baris dilewati karena duplikat atau tidak lengkap.
              </p>
            ) : null}
            <div className="mt-5 flex flex-wrap gap-2">
              <Button onClick={() => navigate(`/kompetisi/${competitionId}?tab=nomor`)}>
                Buka daftar nomor <ArrowRight className="size-4" />
              </Button>
              <Button variant="secondary" onClick={reset} icon={FileUp}>
                Impor lagi
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          <div className="min-w-0 space-y-5">
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="eyebrow">Langkah 1</p>
                  <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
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
                />
              </div>

              {mode === 'url' ? (
                <div className="mt-4 space-y-3">
                  <Field
                    label="Tautan Google Sheets publik"
                    htmlFor="import-url"
                    hint="Bagikan sheet dengan akses 'Siapa saja yang memiliki link'. Sistem akan mengunduh sheet sebagai XLSX."
                  >
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <Link2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                        <Input
                          id="import-url"
                          value={url}
                          onChange={(event) => setUrl(event.target.value)}
                          placeholder="https://docs.google.com/spreadsheets/d/..."
                          className="pl-9"
                        />
                      </div>
                      <Button
                        icon={Table2}
                        loading={previewMutation.isPending}
                        disabled={!url.trim().startsWith('http')}
                        onClick={() => previewMutation.mutate()}
                      >
                        Baca data
                      </Button>
                    </div>
                  </Field>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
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
                      'flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition',
                      dragging
                        ? 'border-ao bg-blue-50'
                        : 'border-line bg-paper-soft hover:border-slate-300 hover:bg-white',
                    )}
                  >
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv,.txt"
                      className="sr-only"
                      onChange={(event) => onFiles(event.target.files)}
                    />
                    <span className="grid size-12 place-items-center rounded-2xl bg-white text-slate-500 shadow-sm ring-1 ring-line">
                      <UploadCloud className="size-6" />
                    </span>
                    <p className="mt-3 max-w-full break-all text-[13px] font-semibold text-ink">
                      {file ? file.name : 'Letakkan file di sini atau klik untuk memilih'}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      XLSX, XLS, atau CSV • maksimal 4 MB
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

            {result ? (
              <Card className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="eyebrow">Langkah 2</p>
                    <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                      Pratinjau impor
                    </h2>
                    <p className="mt-0.5 break-words text-[11px] text-slate-500">
                      Sumber: {result.source === 'google' ? 'Google Sheets' : result.source === 'xlsx' ? 'File XLSX' : result.source === 'csv' ? 'File CSV' : 'Data baris'}
                      {result.sheetName ? ` • Sheet "${result.sheetName}"` : ''}
                    </p>
                  </div>
                  <Badge tone="green">
                    {selectedCount} nomor • {selectedAthletes} atlet dipilih
                  </Badge>
                </div>

                {result.sheets.length > 1 ? (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {result.sheets.map((sheet) => (
                      <button
                        key={sheet.name}
                        type="button"
                        onClick={() => switchSheet(sheet.name)}
                        className={clsx(
                          'inline-flex max-w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-[11px] font-semibold transition',
                          sheet.name === activeSheetName
                            ? 'bg-ink text-white'
                            : 'bg-white text-slate-600 ring-1 ring-line hover:text-ink',
                        )}
                      >
                        <span className="min-w-0 break-words">{sheet.name}</span>
                        <span
                          className={clsx(
                            'rounded-sm px-1.5 py-0.5 text-[9px]',
                            sheet.name === activeSheetName
                              ? 'bg-white/20'
                              : 'bg-slate-100 text-slate-500',
                          )}
                        >
                          {sheet.eventCount}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <Divider className="my-4" />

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
                  <div className="space-y-3">
                    {activeSheet?.preview.warnings?.length ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                        <p className="flex items-center gap-2 text-[11px] font-bold text-amber-900">
                          <AlertTriangle className="size-4" /> Catatan pembacaan
                        </p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[10.5px] leading-relaxed text-amber-800">
                          {activeSheet.preview.warnings.slice(0, 5).map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {events.map((event, index) => {
                      const checked = included[index] !== false;
                      return (
                        <div
                          key={`${event.name}-${index}`}
                          className={clsx(
                            'rounded-2xl border p-4 transition',
                            checked ? 'border-line bg-white' : 'border-line/60 bg-paper-soft opacity-60',
                          )}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              className="mt-1 size-4 shrink-0 accent-ink"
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
                                  <Users className="size-3" /> {event.athletes.length} atlet
                                </Badge>
                              </div>
                              <Input
                                value={names[index] ?? event.name}
                                onChange={(event_) =>
                                  setNames({ ...names, [index]: event_.target.value })
                                }
                                className="mt-2 font-semibold"
                                aria-label="Nama nomor pertandingan"
                              />
                              <div className="mt-2 flex flex-wrap gap-1">
                                {event.athletes.slice(0, 8).map((athlete, athleteIndex) => (
                                  <span
                                    key={`${athlete.name}-${athleteIndex}`}
                                    className="max-w-full break-words rounded-sm bg-paper px-2 py-0.5 text-[10px] text-slate-600"
                                    title={athlete.contingent}
                                  >
                                    {athlete.name}
                                  </span>
                                ))}
                                {event.athletes.length > 8 ? (
                                  <span className="rounded-sm bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                                    +{event.athletes.length - 8} lainnya
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper-soft p-4">
                      <p className="text-[11px] leading-relaxed text-slate-500">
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

          <div className="min-w-0 space-y-4">
            <Card className="overflow-hidden p-0">
              <div className="bg-ink p-5 text-white">
                <Sparkles className="size-5 text-gold" />
                <h3 className="mt-2 font-display text-xl font-semibold uppercase tracking-wide">
                  Format yang didukung
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-white/55">
                  Sistem mengenali judul nomor dan blok atlet di bawahnya.
                </p>
                <a
                  href={apiUrl('/import/template')}
                  download="template-impor-tatami-arena.xlsx"
                  className="mt-3 inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-[11px] font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/15"
                >
                  <Download className="size-3.5" /> Unduh template siap isi
                </a>
              </div>
              <div className="space-y-3 p-4">
                {[
                  { title: 'Template Tatami Arena', text: 'Kolom NOMOR PERTANDINGAN, TATAMI, DISIPLIN, GENDER, KELOMPOK USIA, KELAS BERAT, NO, NAMA, dan KONTINGEN sudah cocok dengan aplikasi.' },
                  { title: 'Rekap multi-nomor', text: 'Satu sheet berisi beberapa nomor, masing-masing dengan daftar atlet.' },
                  { title: 'Satu nomor per sheet', text: 'Nama sheet dipakai sebagai nama nomor jika tidak ada judul.' },
                  { title: 'Kolom NO / NAMA / KONTINGEN', text: 'Urutan kolom umum peserta juga dikenali.' },
                  { title: 'Beberapa sheet sekaligus', text: 'Pilih sheet yang ingin diimpor pada pratinjau.' },
                ].map((item) => (
                  <div key={item.title} className="flex gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                    <div>
                      <p className="text-[11.5px] font-semibold text-ink">{item.title}</p>
                      <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">{item.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                Tips
              </p>
              <ul className="mt-2 space-y-2 text-[11px] leading-relaxed text-slate-600">
                <li>• Pastikan baris judul nomor berada tepat di atas daftar atlet.</li>
                <li>• Tulis kelas berat seperti <span className="font-semibold">-30 kg</span> atau <span className="font-semibold">+35 kg</span>.</li>
                <li>• Kolom TATAMI opsional; nomor tetap bisa ditempatkan nanti di tab Jadwal.</li>
                <li>• Nama kontingen yang sama akan digabung otomatis.</li>
                <li>• Impor ulang aman: peserta yang sudah ada tidak diduplikasi.</li>
              </ul>
            </Card>

            {competitionQuery.isLoading ? (
              <div className="grid place-items-center rounded-2xl border border-line bg-white/60 py-8">
                <Spinner />
              </div>
            ) : competition ? (
              <Card className="p-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Tujuan impor
                </p>
                <p className="mt-1 break-words font-display text-lg font-semibold uppercase tracking-wide text-ink">
                  {competition.name}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {competition.eventCount ?? 0} nomor • {competition.athleteCount ?? 0} atlet saat ini
                </p>
              </Card>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
