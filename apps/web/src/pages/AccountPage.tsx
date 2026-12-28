import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import clsx from 'clsx';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { accountRoleLabel } from '../lib/labels';
import { useToast } from '../lib/toast';
import {
  Avatar,
  Button,
  Card,
  Field,
  InlineAlert,
  Input,
  PageHeader,
} from '../components/ui';

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  autoComplete: string;
  placeholder: string;
  hint?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="relative">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          placeholder={placeholder}
          className="pr-12"
          required
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-[4px] text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ao"
          aria-label={visible ? `Sembunyikan ${label.toLowerCase()}` : `Tampilkan ${label.toLowerCase()}`}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </button>
      </div>
    </Field>
  );
}

function Requirement({ met, children }: { met: boolean; children: string }) {
  return (
    <li
      className={clsx(
        'flex items-center gap-2 text-[12.5px] font-medium',
        met ? 'text-jade-text' : 'text-muted',
      )}
    >
      {met ? (
        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
      ) : (
        <Circle className="size-4 shrink-0 text-faint" aria-hidden="true" />
      )}
      {children}
    </li>
  );
}

export function AccountPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [form, setForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    document.title = 'Akun & Password — Tatami Arena';
  }, []);

  if (!user) return null;

  const update = (field: keyof typeof form) => (event: ChangeEvent<HTMLInputElement>) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    if (error) setError(null);
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (form.newPassword.length < 6) {
      setError('Password baru minimal 6 karakter.');
      return;
    }
    if (form.newPassword.length > 72) {
      setError('Password baru maksimal 72 karakter.');
      return;
    }
    if (form.newPassword === form.currentPassword) {
      setError('Password baru harus berbeda dari password saat ini.');
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      await api('/auth/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: form.currentPassword,
          newPassword: form.newPassword,
        }),
      });
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast('Password berhasil diubah.', {
        tone: 'success',
        description: 'Gunakan password baru pada login berikutnya.',
      });
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const roleLabel = accountRoleLabel(user);
  const roleDescription = user.isSuperAdmin
    ? 'Dapat mengelola semua kompetisi di arena ini dan mengundang Pemilik baru.'
    : user.role === 'owner'
      ? 'Pemilik dapat membuat satu kompetisi miliknya sendiri lalu mengundang Admin lewat tab Anggota.'
      : 'Peran Admin/Pemilik pada kompetisi diatur oleh pemilik kompetisi di tab Anggota.';
  const requirements = [
    { label: 'Minimal 6 karakter', met: form.newPassword.length >= 6 },
    {
      label: 'Konfirmasi cocok',
      met: form.confirmPassword.length > 0 && form.newPassword === form.confirmPassword,
    },
  ];

  return (
    <div className="space-y-7">
      <PageHeader
        back={
          <Link
            to="/"
            className="inline-flex min-h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-fg"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Dashboard
          </Link>
        }
        title="Akun & password"
        description="Kelola identitas dan password akun yang dipakai untuk masuk ke ruang kerja turnamen."
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)]">
        <div className="space-y-5">
          <Card className="overflow-hidden p-0">
            <div className="flex items-center gap-4 p-5 sm:p-6">
              <Avatar name={user.name} size="lg" />
              <div className="min-w-0 flex-1">
                <h2 className="break-words font-display text-[25px] font-semibold uppercase leading-[1.04] text-fg">
                  {user.name}
                </h2>
              </div>
            </div>

            <dl className="border-t border-line">
              <div className="flex items-start gap-3 border-b border-line px-5 py-4 sm:px-6">
                <Mail className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Email</dt>
                  <dd className="mt-1 break-all text-[13.5px] font-semibold text-fg">{user.email}</dd>
                </div>
              </div>
              <div className="flex items-start gap-3 border-b border-line px-5 py-4 sm:px-6">
                <UserRound className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Peran</dt>
                  <dd className="mt-1 text-[13.5px] font-semibold text-fg">{roleLabel}</dd>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted">{roleDescription}</p>
                </div>
              </div>
              <div className="flex items-start gap-3 px-5 py-4 sm:px-6">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-jade-text" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Status sesi</dt>
                  <dd className="mt-1 flex items-center gap-2 text-[13.5px] font-semibold text-jade-text">
                    <span className="size-1.5 rounded-full bg-jade" aria-hidden="true" />
                    Aktif
                  </dd>
                </div>
              </div>
            </dl>

            <div className="border-t border-line bg-surface-2 px-5 py-4 sm:px-6">
              <p className="text-[12.5px] leading-relaxed text-muted">
                Password disimpan sebagai hash bcrypt dan tidak bisa dilihat kembali dari database.
              </p>
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-[4px] border border-line bg-surface-2 text-muted">
                <LogOut className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
                  Keluar dari akun
                </h2>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">
                  Akhiri sesi di perangkat ini. Untuk masuk kembali, gunakan email dan password
                  akun Anda.
                </p>
              </div>
            </div>
            <Button
              variant="danger"
              icon={LogOut}
              loading={loggingOut}
              onClick={() => void onLogout()}
              className="mt-4 w-full sm:w-auto"
            >
              Keluar dari akun
            </Button>
          </Card>
        </div>

        <Card className="p-5 sm:p-6">
          <div className="border-b border-line pb-4">
            <h2 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
              Ganti password
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              Masukkan password saat ini, lalu tentukan password baru untuk akun Anda.
            </p>
          </div>

          <form onSubmit={onSubmit} className="mt-5 space-y-5">
            <PasswordField
              id="current-password"
              label="Password saat ini"
              value={form.currentPassword}
              onChange={update('currentPassword')}
              autoComplete="current-password"
              placeholder="Masukkan password sekarang"
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <PasswordField
                id="new-password"
                label="Password baru"
                value={form.newPassword}
                onChange={update('newPassword')}
                autoComplete="new-password"
                placeholder="Minimal 6 karakter"
              />
              <PasswordField
                id="confirm-password"
                label="Ulangi password baru"
                value={form.confirmPassword}
                onChange={update('confirmPassword')}
                autoComplete="new-password"
                placeholder="Ketik ulang password baru"
              />
            </div>

            <div className="border-l-[3px] border-line bg-surface-2 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                Ketentuan password
              </p>
              <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5">
                {requirements.map((requirement) => (
                  <Requirement key={requirement.label} met={requirement.met}>
                    {requirement.label}
                  </Requirement>
                ))}
              </ul>
            </div>

            {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}

            <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[12px] leading-relaxed text-muted">
                Sesi ini tetap aktif setelah password diubah.
              </p>
              <Button
                type="submit"
                loading={submitting}
                className="w-full sm:w-auto"
                disabled={!form.currentPassword || !form.newPassword || !form.confirmPassword}
              >
                <KeyRound className="size-4" aria-hidden="true" />
                Simpan password baru
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
