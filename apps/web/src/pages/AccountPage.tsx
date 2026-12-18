import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { api, formatApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  Field,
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
          className="pr-11"
          required
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-slate-500 transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ao/30"
          aria-label={visible ? `Sembunyikan ${label.toLowerCase()}` : `Tampilkan ${label.toLowerCase()}`}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </Field>
  );
}

function Requirement({ met, children }: { met: boolean; children: string }) {
  return (
    <li
      className={clsx(
        'flex items-center gap-2 text-[11px] font-medium',
        met ? 'text-emerald-700' : 'text-slate-500',
      )}
    >
      {met ? (
        <CheckCircle2 className="size-3.5 shrink-0" />
      ) : (
        <Circle className="size-3.5 shrink-0 text-slate-300" />
      )}
      {children}
    </li>
  );
}

export function AccountPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [form, setForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

  const roleLabel = user.role === 'admin' ? 'Administrator' : 'Operator';
  const requirements = [
    { label: 'Minimal 6 karakter', met: form.newPassword.length >= 6 },
    {
      label: 'Konfirmasi cocok',
      met: form.confirmPassword.length > 0 && form.newPassword === form.confirmPassword,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        back={
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-ink"
          >
            <ArrowLeft className="size-3.5" />
            Dashboard
          </Link>
        }
        title="Akun & password"
        description="Kelola identitas dan password akun yang dipakai untuk masuk ke ruang kerja turnamen."
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center gap-4">
            <Avatar name={user.name} size="lg" />
            <div className="min-w-0 flex-1">
              <h2 className="break-words font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                {user.name}
              </h2>
              <Badge tone={user.role === 'admin' ? 'red' : 'blue'} className="mt-2">
                {roleLabel}
              </Badge>
            </div>
          </div>

          <Divider className="my-5" />

          <dl className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                <Mail className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Email
                </dt>
                <dd className="mt-0.5 break-all text-[13px] font-semibold text-ink">{user.email}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                <UserRound className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Peran
                </dt>
                <dd className="mt-0.5 text-[13px] font-semibold text-ink">{roleLabel}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
                <ShieldCheck className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Status sesi
                </dt>
                <dd className="mt-0.5 flex items-center gap-1.5 text-[13px] font-semibold text-emerald-700">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Aktif
                </dd>
              </div>
            </div>
          </dl>

          <div className="mt-6 flex gap-2.5 rounded-xl border border-line/70 bg-paper-soft px-3.5 py-3">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <p className="text-[11px] leading-relaxed text-slate-500">
              Password disimpan sebagai hash bcrypt dan tidak bisa dilihat kembali dari database.
            </p>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-red-50 text-aka">
              <KeyRound className="size-5" />
            </span>
            <div>
              <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-ink">
                Ganti password
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-500">
                Masukkan password saat ini, lalu tentukan password baru untuk akun Anda.
              </p>
            </div>
          </div>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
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

            <div className="rounded-xl border border-line bg-paper-soft px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                Ketentuan password
              </p>
              <ul className="mt-2 space-y-1.5">
                {requirements.map((requirement) => (
                  <Requirement key={requirement.label} met={requirement.met}>
                    {requirement.label}
                  </Requirement>
                ))}
              </ul>
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[12px] font-medium leading-relaxed text-red-700"
              >
                {error}
              </div>
            ) : null}

            <div className="flex flex-col-reverse gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-relaxed text-slate-500">
                Sesi ini tetap aktif setelah password diubah.
              </p>
              <Button
                type="submit"
                loading={submitting}
                className="w-full sm:w-auto"
                disabled={
                  !form.currentPassword || !form.newPassword || !form.confirmPassword
                }
              >
                <KeyRound className="size-4" />
                Simpan password baru
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
