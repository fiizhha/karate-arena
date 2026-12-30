import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  LogOut,
  Mail,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api, formatApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { InvitationAcceptResult, InvitationPreview } from '../lib/types';
import { Brand } from '../components/Brand';
import {
  Badge,
  Button,
  Card,
  Field,
  InlineAlert,
  Input,
  Spinner,
  buttonClass,
} from '../components/ui';

const GONE_CODES = [
  'invitation_not_found',
  'invitation_revoked',
  'invitation_expired',
  'invitation_accepted',
  'invitation_unavailable',
];

function formatExpiry(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Public invitation landing page (`/undangan/:token`). Handles both kinds of
 * invitation:
 * - `competition`: create/sign in and join one competition as Admin.
 * - `owner`: create/sign in (or promote the existing Admin account) into an
 *   Owner that may create one competition of their own.
 */
export function InvitationPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading, adoptSession, logout } = useAuth();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    document.title = 'Undangan — Tatami Arena';
  }, []);

  const previewQuery = useQuery({
    queryKey: ['invitation', token],
    queryFn: () =>
      api<{ invitation: InvitationPreview }>(`/invitations/${encodeURIComponent(token)}`),
    enabled: Boolean(token),
    retry: false,
  });
  const preview = previewQuery.data?.invitation;

  const acceptMutation = useMutation({
    mutationFn: (body: { name?: string; password?: string }) =>
      api<InvitationAcceptResult>(`/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: (result) => {
      adoptSession(result.token, result.user);
      if (result.kind === 'owner' || !result.competition) {
        navigate('/', { replace: true });
      } else {
        navigate(`/kompetisi/${result.competition.id}`, { replace: true });
      }
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : undefined;
      if (code && GONE_CODES.includes(code)) {
        void previewQuery.refetch();
      }
    },
  });

  const email = preview?.email?.trim().toLowerCase() ?? '';
  const signedInEmail = user?.email?.trim().toLowerCase() ?? '';
  const accountMatches = Boolean(user && email && signedInEmail === email);
  const accountMismatch = Boolean(user && email && signedInEmail !== email);
  const existingAccount = Boolean(preview?.existingAccount);
  const isOwnerInvite = preview?.kind === 'owner';
  const inviteNoun = isOwnerInvite ? 'Pemilik' : 'Admin';
  const acceptLabel = isOwnerInvite ? 'Terima undangan & mulai' : 'Terima undangan & bergabung';
  const existingAcceptLabel = isOwnerInvite ? 'Masuk & mulai' : 'Masuk & bergabung';
  const newAccountLabel = isOwnerInvite ? 'Buat akun & mulai' : 'Buat akun & bergabung';
  const errorMessage = formError ?? (acceptMutation.error ? formatApiError(acceptMutation.error) : null);

  const onField =
    (setter: (value: string) => void) =>
    (event: ChangeEvent<HTMLInputElement>) => {
      setter(event.target.value);
      if (formError) setFormError(null);
      if (acceptMutation.error) acceptMutation.reset();
    };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (accountMatches) {
      acceptMutation.mutate({});
      return;
    }
    if (existingAccount) {
      if (!password) {
        setFormError('Masukkan password akun Anda.');
        return;
      }
      acceptMutation.mutate({ password });
      return;
    }
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setFormError('Nama minimal 2 karakter.');
      return;
    }
    if (password.length < 6) {
      setFormError('Password minimal 6 karakter.');
      return;
    }
    if (password.length > 72) {
      setFormError('Password maksimal 72 karakter.');
      return;
    }
    if (password !== confirm) {
      setFormError('Konfirmasi password tidak cocok.');
      return;
    }
    acceptMutation.mutate({ name: trimmedName, password });
  };

  const onLogout = async () => {
    setLeaving(true);
    setFormError(null);
    acceptMutation.reset();
    try {
      await logout();
    } finally {
      setLeaving(false);
    }
  };

  let body: ReactNode;
  if (authLoading || previewQuery.isLoading) {
    body = (
      <div
        className="card-surface flex items-center justify-center gap-2.5 px-5 py-14 text-muted"
        role="status"
        aria-live="polite"
      >
        <Spinner className="size-4" />
        <span className="text-[13px] font-semibold">Memuat undangan</span>
      </div>
    );
  } else if (previewQuery.isError || !preview) {
    body = (
      <Card className="overflow-hidden">
        <div className="p-5 sm:p-6">
          <span className="grid size-11 place-items-center rounded-[5px] border border-aka-line bg-aka-soft text-aka-ink">
            <AlertCircle className="size-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 font-display text-[28px] font-semibold uppercase leading-[1.02] text-fg">
            Undangan tidak tersedia
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            {formatApiError(previewQuery.error)}
          </p>
        </div>
        <div className="flex flex-col gap-2 border-t border-line bg-surface-2 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-[12px] leading-relaxed text-muted">
            Minta tautan baru kepada pihak yang mengundang Anda.
          </p>
          <Link to="/login" className={buttonClass('secondary', 'sm')}>
            Ke halaman masuk
          </Link>
        </div>
      </Card>
    );
  } else {
    const location =
      [preview.competitionVenue, preview.competitionCity].filter(Boolean).join(', ') || 'Belum diisi';

    let action: ReactNode;
    if (accountMismatch) {
      action = (
        <div className="space-y-4">
          <InlineAlert tone="warning" title="Anda masuk dengan akun lain">
            Saat ini Anda masuk sebagai <strong className="break-all">{user?.email}</strong>.
            Undangan ini ditujukan untuk <strong className="break-all">{preview.email}</strong>.
            Keluar terlebih dahulu untuk menerima undangan ini.
          </InlineAlert>
          <Button
            variant="secondary"
            icon={LogOut}
            loading={leaving}
            onClick={() => void onLogout()}
            className="w-full"
          >
            Keluar dari akun ini
          </Button>
        </div>
      );
    } else if (accountMatches) {
      action = (
        <form onSubmit={onSubmit} className="space-y-4">
          <InlineAlert tone="success">
            Anda masuk sebagai <strong className="break-all">{user?.email}</strong>, sesuai dengan
            email yang diundang.
          </InlineAlert>
          {errorMessage ? <InlineAlert tone="danger">{errorMessage}</InlineAlert> : null}
          <Button type="submit" size="lg" className="w-full" loading={acceptMutation.isPending}>
            {acceptLabel}
            {!acceptMutation.isPending ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
          </Button>
        </form>
      );
    } else if (existingAccount) {
      action = (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <p className="text-[13px] font-semibold text-fg">Sudah punya akun Tatami Arena?</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              {isOwnerInvite
                ? 'Email ini sudah terdaftar. Masukkan password untuk masuk dan mengaktifkan peran Pemilik di akun Anda.'
                : 'Email ini sudah terdaftar. Masukkan password untuk masuk dan bergabung ke kompetisi.'}
            </p>
          </div>
          <Field label="Email" htmlFor="invite-email">
            <Input
              id="invite-email"
              type="email"
              value={preview.email}
              readOnly
              disabled
              autoComplete="username"
            />
          </Field>
          <Field label="Password" htmlFor="invite-password">
            <Input
              id="invite-password"
              type="password"
              autoComplete="current-password"
              placeholder="Masukkan password akun Anda"
              value={password}
              onChange={onField(setPassword)}
              required
            />
          </Field>
          {errorMessage ? <InlineAlert tone="danger">{errorMessage}</InlineAlert> : null}
          <Button type="submit" size="lg" className="w-full" loading={acceptMutation.isPending}>
            {existingAcceptLabel}
            {!acceptMutation.isPending ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
          </Button>
        </form>
      );
    } else {
      action = (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <p className="text-[13px] font-semibold text-fg">
              {isOwnerInvite ? 'Buat akun pemilik' : 'Buat akun untuk bergabung'}
            </p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              {isOwnerInvite
                ? 'Email ini belum terdaftar. Tentukan nama dan password — akun langsung aktif sebagai Pemilik dan siap membuat kompetisi pertama Anda.'
                : 'Email ini belum terdaftar. Tentukan nama dan password — akun langsung aktif dan masuk ke kompetisi.'}
            </p>
          </div>
          <Field label="Nama lengkap" htmlFor="invite-name">
            <Input
              id="invite-name"
              autoComplete="name"
              placeholder="Nama Anda"
              value={name}
              onChange={onField(setName)}
              required
            />
          </Field>
          <Field label="Password" htmlFor="invite-password" hint="Minimal 6 karakter.">
            <Input
              id="invite-password"
              type="password"
              autoComplete="new-password"
              placeholder="Buat password"
              value={password}
              onChange={onField(setPassword)}
              required
            />
          </Field>
          <Field label="Ulangi password" htmlFor="invite-confirm">
            <Input
              id="invite-confirm"
              type="password"
              autoComplete="new-password"
              placeholder="Ketik ulang password"
              value={confirm}
              onChange={onField(setConfirm)}
              required
            />
          </Field>
          {errorMessage ? <InlineAlert tone="danger">{errorMessage}</InlineAlert> : null}
          <Button type="submit" size="lg" className="w-full" loading={acceptMutation.isPending}>
            {newAccountLabel}
            {!acceptMutation.isPending ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
          </Button>
        </form>
      );
    }

    body = (
      <Card className="overflow-hidden">
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={isOwnerInvite ? 'ink' : 'blue'}>
              {isOwnerInvite ? 'Undangan pemilik' : 'Undangan'}
            </Badge>
            <Badge tone={isOwnerInvite ? 'gold' : 'neutral'}>{inviteNoun}</Badge>
          </div>
          <h2 className="mt-3 break-words font-display text-[30px] font-semibold uppercase leading-[0.98] text-fg">
            {isOwnerInvite ? 'Pimpin kompetisi Anda sendiri.' : preview.competitionName}
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            {isOwnerInvite ? (
              <>
                Anda diundang menjadi{' '}
                <strong className="font-semibold text-fg">Pemilik</strong> di Tatami Arena. Sebagai
                Pemilik, Anda dapat membuat satu kompetisi lalu mengundang Admin lewat tab Anggota
                untuk membantu mengelolanya.
              </>
            ) : (
              <>
                Anda diundang bergabung sebagai{' '}
                <strong className="font-semibold text-fg">Admin</strong> untuk membantu mengelola
                kompetisi ini.
              </>
            )}
          </p>

          <dl className="mt-5 divide-y divide-line border-y border-line text-[12.5px]">
            <div className="flex items-start gap-3 py-2.5">
              <Mail className="mt-0.5 size-3.5 shrink-0 text-faint" aria-hidden="true" />
              <dt className="w-[96px] shrink-0 text-muted">Email diundang</dt>
              <dd className="min-w-0 flex-1 break-all font-semibold text-fg">{preview.email}</dd>
            </div>
            {!isOwnerInvite ? (
              <div className="flex items-start gap-3 py-2.5">
                <MapPin className="mt-0.5 size-3.5 shrink-0 text-faint" aria-hidden="true" />
                <dt className="w-[96px] shrink-0 text-muted">Lokasi</dt>
                <dd className="min-w-0 flex-1 break-words text-fg">{location}</dd>
              </div>
            ) : null}
            <div className="flex items-start gap-3 py-2.5">
              <Clock className="mt-0.5 size-3.5 shrink-0 text-faint" aria-hidden="true" />
              <dt className="w-[96px] shrink-0 text-muted">Berlaku sampai</dt>
              <dd className="min-w-0 flex-1 break-words text-fg tnum">
                {formatExpiry(preview.expiresAt)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="border-t border-line bg-surface-2 p-5 sm:p-6">{action}</div>
      </Card>
    );
  }

  const previewIsOwner = preview?.kind === 'owner';
  const location =
    preview && !previewIsOwner && [preview.competitionVenue, preview.competitionCity].filter(Boolean).length > 0
      ? [preview.competitionVenue, preview.competitionCity].filter(Boolean).join(', ')
      : null;

  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      <section className="relative hidden overflow-hidden bg-ink px-10 py-9 text-white lg:flex lg:flex-col xl:px-16 xl:py-11">
        <div className="relative z-10">
          <Brand />
        </div>

        <div className="relative z-10 my-auto max-w-[560px] py-10">
          <p className="font-display text-[12px] font-semibold uppercase tracking-[0.16em] text-aka-bright">
            {previewIsOwner ? 'Undangan pemilik' : 'Undangan kompetisi'}
          </p>
          <h1 className="display-title mt-3 break-words text-[50px] leading-[0.94] xl:text-[60px]">
            {preview
              ? previewIsOwner
                ? 'Pimpin kompetisi Anda sendiri.'
                : preview.competitionName
              : 'Bergabung ke arena.'}
          </h1>
          <p className="mt-5 max-w-md text-[14px] leading-relaxed text-white/70">
            {preview
              ? previewIsOwner
                ? 'Anda diundang menjadi Pemilik di Tatami Arena. Buat satu kompetisi milik Anda, lalu undang Admin untuk membantu operasional turnamen.'
                : 'Anda diundang untuk membantu mengelola kompetisi ini sebagai Admin. Setelah bergabung, Anda dapat mengatur nomor, peserta, bagan, jadwal, perangkat, dan hasil pertandingan.'
              : 'Tautan undangan ini menghubungkan akun Anda ke satu kompetisi di Tatami Arena.'}
          </p>
          {preview ? (
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/15 pt-4 text-[12.5px] text-white/65">
              {location ? (
                <span className="inline-flex items-center gap-2">
                  <MapPin className="size-3.5 text-white/45" aria-hidden="true" />
                  {location}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="size-3.5 text-jade-bright" aria-hidden="true" />
                Peran: {previewIsOwner ? 'Pemilik kompetisi' : 'Admin kompetisi'}
              </span>
            </div>
          ) : null}
        </div>

        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4 border-t border-white/10 pt-5">
          <p className="text-[11px] uppercase tracking-[0.18em] text-white/60">
            Tatami Arena · © 2026 HikariCoding
          </p>
          <a
            href="/live/"
            className="text-[12px] font-semibold text-white/70 transition-colors hover:text-white"
          >
            Buka halaman live publik →
          </a>
        </div>
      </section>

      <section className="flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8 lg:py-12">
        <div className="w-full max-w-[460px]">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 lg:hidden">
            <Brand tone="dark" />
            <a
              href="/live/"
              className="inline-flex min-h-10 items-center px-2 text-[12px] font-semibold text-muted transition-colors hover:text-fg"
            >
              Live publik
            </a>
          </div>

          {body}

          {!user && preview ? (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[12px] text-muted">
              <Link
                to="/login"
                className="inline-flex min-h-10 items-center font-semibold text-fg transition-colors hover:text-aka-text"
              >
                Sudah punya akun? Masuk
              </Link>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 text-jade-text" aria-hidden="true" />
                Tautan sekali pakai
              </span>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
