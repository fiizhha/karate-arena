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
import { useToast } from '../lib/toast';
import type { BracketSheetConfig } from '../lib/types';
import {
  Badge,
  Button,
  Divider,
  Field,
  InlineAlert,
  Input,
  LoadingPanel,
  Modal,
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
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('koneksi');
  const [form, setForm] = useState({ spreadsheetUrl: '', webAppUrl: '', token: '' });
  const [fallbackToken] = useState(() => randomToken());
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const configQuery = useQuery({
    queryKey: ['bracket-sheet', competitionId],
    queryFn: () =>
      api<{ config: BracketSheetConfig; canManage: boolean }>(
        `/competitions/${competitionId}/bracket-sheet`,
      ),
    enabled: open && Boolean(competitionId),
  });
  // Only the competition owner (or a super admin) may change the integration.
  const canManage = configQuery.data?.canManage ?? false;

  useEffect(() => {
    if (!open) return;
    const config = configQuery.data?.config;
    if (!config) return;
    setForm({
      spreadsheetUrl: config.spreadsheetUrl ?? '',
      webAppUrl: config.webAppUrl ?? '',
      token: config.token ?? (canManage ? fallbackToken : ''),
    });
    setTestResult(null);
  }, [open, configQuery.data, canManage, fallbackToken]);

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
            disabled={!canManage || !form.webAppUrl.trim()}
            onClick={() => testMutation.mutate()}
          >
            Simpan & tes koneksi
          </Button>
          <Button
            icon={Check}
            loading={saveMutation.isPending}
            disabled={!canManage}
            onClick={() => saveMutation.mutate()}
          >
            Simpan
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <FileSheetMark />
          <div className="min-w-0">
            <p className="break-words text-[14px] font-semibold leading-snug text-fg">
              {configured ? 'Web App siap menerima bagan' : 'Belum terhubung ke spreadsheet'}
            </p>
            <p className="mt-0.5 text-[12px] text-muted">Integrasi spreadsheet panitia</p>
          </div>
        </div>
        <Badge tone={configured ? 'green' : 'amber'}>
          {configured ? 'Terhubung' : 'Belum diatur'}
        </Badge>
      </div>

      {configQuery.data && !canManage ? (
        <InlineAlert tone="warning" className="mt-4">
          Hanya pemilik kompetisi yang dapat mengubah integrasi Google Sheets. Hubungi pemilik
          kompetisi untuk menyiapkan koneksi ini.
        </InlineAlert>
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
            <LoadingPanel label="Memuat pengaturan integrasi" rows={3} />
          ) : configQuery.isError ? (
            <InlineAlert tone="danger" title="Pengaturan gagal dimuat">
              <p className="break-words">{formatApiError(configQuery.error)}</p>
              <button
                type="button"
                onClick={() => void configQuery.refetch()}
                className="mt-1.5 font-semibold underline underline-offset-2"
              >
                Coba lagi
              </button>
            </InlineAlert>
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
                  disabled={!canManage}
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
                  disabled={!canManage}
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
                      disabled={!canManage}
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={RefreshCw}
                    className="shrink-0"
                    onClick={() => setForm({ ...form, token: randomToken() })}
                    disabled={!canManage}
                  >
                    Acak
                  </Button>
                </div>
              </Field>

              <div className="flex items-start gap-2.5 rounded-[5px] border border-line bg-surface-2 p-3.5">
                <KeyRound className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-muted">
                  Token dikirim ke Web App untuk mencegah orang lain menulis ke spreadsheet Anda.
                  Jangan bagikan URL Web App tanpa token.
                </p>
              </div>

              {testResult ? (
                <InlineAlert tone={testResult.ok ? 'success' : 'danger'}>
                  {testResult.message}
                </InlineAlert>
              ) : null}

              {lastExport ? (
                <p className="text-[12px] text-muted tnum">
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
          <div className="panel-flat p-4 sm:p-5">
            <h3 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
              Pasang sekali di spreadsheet panitia
            </h3>
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-[12.5px] leading-relaxed text-muted">
              <li>
                Buka spreadsheet panitia → <strong className="text-fg">Ekstensi</strong> →{' '}
                <strong className="text-fg">Apps Script</strong>.
              </li>
              <li>
                Hapus isi <code className="rounded-[5px] border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[12px] text-fg">Code.gs</code>, lalu tempel
                skrip di bawah.
              </li>
              <li>
                Klik <strong className="text-fg">Deploy</strong> →{' '}
                <strong className="text-fg">Deployment baru</strong> → jenis{' '}
                <strong className="text-fg">Aplikasi web</strong>.
              </li>
              <li>
                Pilih <strong className="text-fg">Jalankan sebagai: Saya</strong> dan{' '}
                <strong className="text-fg">Siapa yang memiliki akses: Siapa saja</strong>.
              </li>
              <li>Setujui izin, lalu salin URL yang berakhiran /exec.</li>
              <li>
                Tempel URL itu di tab <strong className="text-fg">Koneksi</strong>, klik{' '}
                <strong className="text-fg">Simpan & tes koneksi</strong>.
              </li>
            </ol>
            <InlineAlert tone="warning" className="mt-4">
              Akses <strong>Siapa saja</strong> diperlukan karena server Tatami Arena yang mengirim
              bagan, bukan browser Anda. Token pada skrip tetap melindungi spreadsheet.
            </InlineAlert>
          </div>

          {canManage ? (
            <div className="overflow-hidden rounded-[7px] border border-line bg-night-panel">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.08em] text-white/75">
                    Code.gs
                  </p>
                  <p className="mt-0.5 break-words text-[12px] text-white/65">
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
              <pre className="max-h-[360px] overflow-auto p-4 font-mono text-[12px] leading-relaxed text-white/85">
                <code>{scriptWithToken}</code>
              </pre>
            </div>
          ) : (
            <InlineAlert tone="warning">
              <ShieldCheck className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
              Skrip Apps Script dan token hanya ditampilkan untuk pemilik kompetisi. Minta pemilik
              kompetisi memasang integrasi ini sekali di spreadsheet panitia.
            </InlineAlert>
          )}
        </div>
      )}

      <Divider className="mt-5" />
      <p className="mt-3 text-[12px] leading-relaxed text-muted">
        Setiap nomor pertandingan diekspor ke tabnya sendiri. Nama tab mengikuti nama nomor, dan
        tab lama dengan nama yang sama akan diperbarui. Format mengikuti contoh panitia: blok merah
        AKAK, blok biru AO, garis bagan, kolom juara, dan tabel medali.
      </p>
    </Modal>
  );
}

function FileSheetMark() {
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-[4px] border border-jade-line bg-jade-soft text-jade-ink">
      <Sheet className="size-5" aria-hidden="true" />
    </span>
  );
}
