import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ClipboardCopy,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Sheet,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { api, formatApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import type { BracketSheetConfig } from '../lib/types';
import {
  Badge,
  Button,
  Divider,
  Field,
  Input,
  Modal,
  Spinner,
  Tabs,
  buttonClass,
} from './ui';
import scriptSource from '../lib/apps-script/bracket-sheet.gs?raw';

interface BracketSheetDialogProps {
  open: boolean;
  onClose: () => void;
  competitionId: string;
  competitionName: string;
}

function randomToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function spreadsheetId(value: string): string | null {
  const match = value.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  return match?.[1] ?? null;
}

export function BracketSheetDialog({
  open,
  onClose,
  competitionId,
  competitionName,
}: BracketSheetDialogProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'admin';
  const [tab, setTab] = useState('koneksi');
  const [form, setForm] = useState({ spreadsheetUrl: '', webAppUrl: '', token: '' });
  const [fallbackToken] = useState(() => randomToken());
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const configQuery = useQuery({
    queryKey: ['bracket-sheet', competitionId],
    queryFn: () =>
      api<{ config: BracketSheetConfig }>(`/competitions/${competitionId}/bracket-sheet`),
    enabled: open && Boolean(competitionId),
  });

  useEffect(() => {
    if (!open) return;
    const config = configQuery.data?.config;
    if (!config) return;
    setForm({
      spreadsheetUrl: config.spreadsheetUrl ?? '',
      webAppUrl: config.webAppUrl ?? '',
      token: config.token ?? (isAdmin ? fallbackToken : ''),
    });
    setTestResult(null);
  }, [open, configQuery.data, isAdmin, fallbackToken]);

  const saveConfig = async (): Promise<BracketSheetConfig> => {
    const response = await api<{ config: BracketSheetConfig }>(
      `/competitions/${competitionId}/bracket-sheet`,
      {
        method: 'PUT',
        body: JSON.stringify({
          spreadsheetUrl: form.spreadsheetUrl.trim() || null,
          webAppUrl: form.webAppUrl.trim() || null,
          token: form.token.trim() || null,
        }),
      },
    );
    queryClient.setQueryData(['bracket-sheet', competitionId], response);
    void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
    return response.config;
  };

  const saveMutation = useMutation({
    mutationFn: saveConfig,
    onSuccess: () => {
      toast('Pengaturan Google Sheets disimpan.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const testMutation = useMutation({
    mutationFn: async () => {
      await saveConfig();
      return api<{
        ok: boolean;
        spreadsheetName: string | null;
        spreadsheetUrl: string | null;
      }>(`/competitions/${competitionId}/bracket-sheet/test`, { method: 'POST' });
    },
    onSuccess: (result) => {
      const actualUrl = result.spreadsheetUrl?.trim() ?? '';
      const expectedId = spreadsheetId(form.spreadsheetUrl);
      const actualId = spreadsheetId(actualUrl);
      if (expectedId && actualId && expectedId !== actualId) {
        const message = `Web App terhubung ke spreadsheet "${
          result.spreadsheetName || 'lain'
        }", bukan link yang diisi. Periksa kembali link spreadsheet panitia.`;
        setTestResult({ ok: false, message });
        toast(message, { tone: 'error' });
        return;
      }
      const message = result.spreadsheetName
        ? `Terhubung ke "${result.spreadsheetName}".`
        : 'Web App merespons dengan baik.';
      setTestResult({ ok: true, message });
      toast(message, { tone: 'success' });
      setForm((current) => ({
        ...current,
        spreadsheetUrl: current.spreadsheetUrl.trim() || actualUrl,
      }));
    },
    onError: (error) => {
      const message = formatApiError(error);
      setTestResult({ ok: false, message });
      toast(message, { tone: 'error' });
    },
  });

  const scriptWithToken = useMemo(
    () => scriptSource.replace("'__TATAMI_TOKEN__'", () => JSON.stringify(form.token.trim())),
    [form.token],
  );

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(`${label} disalin ke clipboard.`, { tone: 'success' });
    } catch {
      toast('Browser tidak mengizinkan akses clipboard.', { tone: 'error' });
    }
  };

  const configured = Boolean(form.webAppUrl.trim());
  const lastExport = configQuery.data?.config.lastExportAt;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export Google Sheets"
      description={`Kirim bagan ${competitionName || 'kompetisi ini'} langsung ke spreadsheet panitia.`}
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Tutup
          </Button>
          <Button
            variant="secondary"
            icon={Wifi}
            loading={testMutation.isPending}
            disabled={!isAdmin || !form.webAppUrl.trim()}
            onClick={() => testMutation.mutate()}
          >
            Simpan & tes koneksi
          </Button>
          <Button
            icon={Check}
            loading={saveMutation.isPending}
            disabled={!isAdmin}
            onClick={() => saveMutation.mutate()}
          >
            Simpan
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileSheetMark />
          <div className="min-w-0">
            <p className="eyebrow">Integrasi spreadsheet</p>
            <p className="break-words text-sm font-semibold text-ink">
              {configured ? 'Web App siap menerima bagan' : 'Belum terhubung ke spreadsheet'}
            </p>
          </div>
        </div>
        <Badge tone={configured ? 'green' : 'amber'}>
          {configured ? 'Terhubung' : 'Belum diatur'}
        </Badge>
      </div>

      {!isAdmin ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-800">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          Hanya admin yang dapat mengubah integrasi Google Sheets. Hubungi admin untuk menyiapkan
          koneksi ini.
        </div>
      ) : null}

      <div className="mt-4">
        <Tabs
          items={[
            { value: 'koneksi', label: 'Koneksi' },
            { value: 'panduan', label: 'Panduan Apps Script' },
          ]}
          value={tab}
          onChange={setTab}
          variant="pills"
        />
      </div>

      {tab === 'koneksi' ? (
        <div className="mt-4 space-y-4">
          {configQuery.isLoading ? (
            <div className="grid place-items-center rounded-2xl border border-line bg-white py-12">
              <Spinner className="size-6" />
            </div>
          ) : configQuery.isError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-[12px] text-red-700">
              {formatApiError(configQuery.error)}
              <button
                type="button"
                onClick={() => void configQuery.refetch()}
                className="ml-2 font-semibold underline"
              >
                Coba lagi
              </button>
            </div>
          ) : (
            <>
              <Field
                label="Link spreadsheet panitia"
                htmlFor="sheet-spreadsheet-url"
                hint="Opsional. Disimpan agar tombol “Buka spreadsheet” langsung menuju tab yang benar."
              >
                <Input
                  id="sheet-spreadsheet-url"
                  value={form.spreadsheetUrl}
                  onChange={(event) =>
                    setForm({ ...form, spreadsheetUrl: event.target.value })
                  }
                  placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                  disabled={!isAdmin}
                />
              </Field>

              <Field
                label="URL Web App Apps Script"
                htmlFor="sheet-webapp-url"
                hint="Tempel URL deployment yang berakhiran /exec. Bukan URL editor Apps Script."
              >
                <Input
                  id="sheet-webapp-url"
                  value={form.webAppUrl}
                  onChange={(event) => setForm({ ...form, webAppUrl: event.target.value })}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  disabled={!isAdmin}
                />
              </Field>

              <Field
                label="Token keamanan"
                htmlFor="sheet-token"
                hint="Harus sama dengan TOKEN di skrip Apps Script. Ganti token = salin ulang skrip."
              >
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="min-w-0 flex-1">
                    <Input
                      id="sheet-token"
                      value={form.token}
                      onChange={(event) => setForm({ ...form, token: event.target.value })}
                      placeholder="Token acak"
                      disabled={!isAdmin}
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={RefreshCw}
                    className="shrink-0"
                    onClick={() => setForm({ ...form, token: randomToken() })}
                    disabled={!isAdmin}
                  >
                    Acak
                  </Button>
                </div>
              </Field>

              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-paper-soft p-3">
                <KeyRound className="size-4 text-slate-400" />
                <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-slate-500">
                  Token dikirim ke Web App untuk mencegah orang lain menulis ke spreadsheet Anda.
                  Jangan bagikan URL Web App tanpa token.
                </p>
              </div>

              {testResult ? (
                <div
                  className={
                    testResult.ok
                      ? 'rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[12px] font-medium text-emerald-800'
                      : 'rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] font-medium text-red-700'
                  }
                >
                  {testResult.message}
                </div>
              ) : null}

              {lastExport ? (
                <p className="text-[12px] text-slate-500">
                  Export terakhir: {new Date(lastExport).toLocaleString('id-ID')}
                </p>
              ) : null}

              {form.spreadsheetUrl.trim() ? (
                <a
                  href={form.spreadsheetUrl.trim()}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClass('secondary', 'sm')}
                >
                  Buka spreadsheet <ExternalLink className="size-3.5" />
                </a>
              ) : null}
            </>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="rounded-2xl border border-line bg-white p-4">
            <h3 className="font-display text-lg font-semibold uppercase tracking-wide text-ink">
              Pasang sekali di spreadsheet panitia
            </h3>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-[12px] leading-relaxed text-slate-600">
              <li>
                Buka spreadsheet panitia → <strong>Ekstensi</strong> → <strong>Apps Script</strong>.
              </li>
              <li>
                Hapus isi <code className="rounded bg-slate-100 px-1">Code.gs</code>, lalu tempel
                skrip di bawah.
              </li>
              <li>
                Klik <strong>Deploy</strong> → <strong>Deployment baru</strong> → jenis{' '}
                <strong>Aplikasi web</strong>.
              </li>
              <li>
                Pilih <strong>Jalankan sebagai: Saya</strong> dan{' '}
                <strong>Siapa yang memiliki akses: Siapa saja</strong>.
              </li>
              <li>Setujui izin, lalu salin URL yang berakhiran /exec.</li>
              <li>
                Tempel URL itu di tab <strong>Koneksi</strong>, klik{' '}
                <strong>Simpan & tes koneksi</strong>.
              </li>
            </ol>
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-800">
              Akses <strong>Siapa saja</strong> diperlukan karena server Tatami Arena yang mengirim
              bagan, bukan browser Anda. Token pada skrip tetap melindungi spreadsheet.
            </div>
          </div>

          {isAdmin ? (
            <div className="overflow-hidden rounded-2xl border border-line bg-ink">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">
                    Code.gs
                  </p>
                  <p className="mt-0.5 text-[12px] text-white/70">
                    Token sudah disisipkan otomatis dari kolom Koneksi.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={ClipboardCopy}
                  onClick={() => void copyText(scriptWithToken, 'Skrip Apps Script')}
                >
                  Salin skrip
                </Button>
              </div>
              <pre className="max-h-[360px] overflow-auto p-4 text-[11.5px] leading-relaxed text-slate-200">
                <code>{scriptWithToken}</code>
              </pre>
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-800">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              Skrip Apps Script dan token hanya ditampilkan untuk admin. Minta admin memasang
              integrasi ini sekali di spreadsheet panitia.
            </div>
          )}
        </div>
      )}

      <Divider className="mt-5" />
      <p className="mt-3 text-[12px] leading-relaxed text-slate-500">
        Setiap nomor pertandingan diekspor ke tabnya sendiri. Nama tab mengikuti nama nomor, dan
        tab lama dengan nama yang sama akan diperbarui. Format mengikuti contoh panitia: blok merah
        AKAK, blok biru AO, garis bagan, kolom juara, dan tabel medali.
      </p>
    </Modal>
  );
}

function FileSheetMark() {
  return (
    <span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
      <Sheet className="size-5" />
    </span>
  );
}
