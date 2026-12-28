import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Crown, Link2, Mail, RefreshCw, Trash2 } from 'lucide-react';
import { api, formatApiError } from '../lib/api';
import { useToast } from '../lib/toast';
import type { AccountInvitation, AccountInvitationCreated } from '../lib/types';
import { ConfirmDialog } from './ConfirmDialog';
import { Badge, Button, Card, Field, InlineAlert, Input, LoadingPanel } from './ui';

interface SharedOwnerInvite {
  email: string;
  url: string;
  expiresAt: string;
  mode: 'invited' | 'regenerated';
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Super-admin panel on the Dashboard for account-level invitations. Accepting
 * one creates (or promotes) an Owner: an account that may create one
 * competition of its own and then invite Admins into it from the Anggota tab.
 */
export function OwnerInvitationsPanel() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [shareInvite, setShareInvite] = useState<SharedOwnerInvite | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<AccountInvitation | null>(null);

  const listQuery = useQuery({
    queryKey: ['account-invitations'],
    queryFn: () => api<{ invitations: AccountInvitation[] }>('/account-invitations'),
  });
  const invitations = listQuery.data?.invitations ?? [];

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(`${label} disalin ke clipboard.`, { tone: 'success' });
    } catch {
      toast('Browser tidak mengizinkan akses clipboard.', { tone: 'error' });
    }
  };

  const createMutation = useMutation({
    mutationFn: (value: string) =>
      api<AccountInvitationCreated>('/account-invitations', {
        method: 'POST',
        body: JSON.stringify({ email: value }),
      }),
    onSuccess: (result) => {
      setEmail('');
      setShareInvite({
        email: result.invitation.email,
        url: `${window.location.origin}${result.path}`,
        expiresAt: result.invitation.expiresAt,
        mode: 'invited',
      });
      void queryClient.invalidateQueries({ queryKey: ['account-invitations'] });
      toast('Undangan pemilik dibuat.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const regenerateMutation = useMutation({
    mutationFn: (id: string) =>
      api<AccountInvitationCreated>(`/account-invitations/${id}/regenerate`, { method: 'POST' }),
    onSuccess: (result) => {
      setShareInvite({
        email: result.invitation.email,
        url: `${window.location.origin}${result.path}`,
        expiresAt: result.invitation.expiresAt,
        mode: 'regenerated',
      });
      void queryClient.invalidateQueries({ queryKey: ['account-invitations'] });
      toast('Tautan undangan pemilik diperbarui.', { tone: 'success' });
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) =>
      api(`/account-invitations/${id}/revoke`, { method: 'POST' }),
    onSuccess: () => {
      const revokedEmail = revokeTarget?.email;
      setRevokeTarget(null);
      // Hide a shared link if its invitation was the one just revoked.
      setShareInvite((current) =>
        current && current.email === revokedEmail ? null : current,
      );
      void queryClient.invalidateQueries({ queryKey: ['account-invitations'] });
      toast('Undangan pemilik dicabut.', { tone: 'success' });
    },
    onError: (error) => {
      setRevokeTarget(null);
      toast(formatApiError(error), { tone: 'error' });
    },
  });

  const trimmedEmail = email.trim().toLowerCase();

  return (
    <section aria-labelledby="owner-invitations-title" className="min-w-0">
      <Card className="overflow-hidden">
        <div className="border-b border-line p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="owner-invitations-title"
              className="flex items-center gap-2 break-words font-display text-[24px] font-semibold uppercase leading-none tracking-[0.02em] text-fg sm:text-[27px]"
            >
              <Crown className="size-5 shrink-0 text-gold-text" aria-hidden="true" />
              Undangan pemilik kompetisi
            </h2>
            <Badge tone="gold">Super admin</Badge>
          </div>
          <p className="measure mt-2 text-[12.5px] leading-relaxed text-muted">
            Undang akun Pemilik (Owner) lepas dari kompetisi mana pun. Setelah menerima, Pemilik
            dapat membuat satu kompetisi miliknya sendiri lalu mengundang Admin lewat tab Anggota
            di kompetisi tersebut. Tautan berlaku 7 hari dan hanya bisa dipakai sekali.
          </p>
        </div>

        <div className="grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div className="min-w-0 border-b border-line p-5 sm:p-6 lg:border-b-0 lg:border-r">
            <h3 className="font-display text-[19px] font-semibold uppercase leading-none text-fg">
              Undang pemilik baru
            </h3>
            <form
              className="mt-4 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!trimmedEmail) return;
                createMutation.mutate(trimmedEmail);
              }}
            >
              <Field label="Email calon pemilik" htmlFor="owner-invite-email">
                <Input
                  id="owner-invite-email"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  placeholder="pemilik@klub.id"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </Field>
              <Button
                type="submit"
                icon={Mail}
                loading={createMutation.isPending}
                disabled={!trimmedEmail}
                className="w-full sm:w-auto"
              >
                Buat tautan undangan pemilik
              </Button>
            </form>

            {shareInvite ? (
              <div
                className="mt-4 rounded-[5px] border border-ao-line bg-ao-soft p-3.5 text-ao-ink"
                role="status"
                aria-live="polite"
              >
                <div className="flex items-start gap-2.5">
                  <Link2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold leading-snug">
                      {shareInvite.mode === 'regenerated'
                        ? 'Tautan undangan pemilik baru'
                        : 'Tautan undangan pemilik siap dibagikan'}
                    </p>
                    <p className="mt-0.5 break-words text-[12px] leading-relaxed opacity-90">
                      Untuk <strong className="break-all">{shareInvite.email}</strong> · berlaku
                      sampai {formatDateTime(shareInvite.expiresAt)}
                    </p>
                    <p className="mt-2 break-all rounded-[4px] border border-ao-line bg-surface px-2.5 py-2 font-mono text-[11.5px] leading-relaxed text-fg">
                      {shareInvite.url}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={Copy}
                        onClick={() => void copy(shareInvite.url, 'Tautan undangan pemilik')}
                      >
                        Salin tautan
                      </Button>
                      <button
                        type="button"
                        onClick={() => setShareInvite(null)}
                        className="inline-flex min-h-9 items-center px-2 text-[12px] font-semibold text-ao-ink/80 underline-offset-2 hover:underline"
                      >
                        Sembunyikan
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-4 rounded-[5px] border border-dashed border-line-strong bg-surface-2 px-3.5 py-3 text-[12px] leading-relaxed text-muted">
                Tautan asli hanya ditampilkan sekali saat dibuat atau dibuat ulang. Salin dan kirim
                sendiri ke calon pemilik lewat kanal yang Anda percaya.
              </p>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <h3 className="font-display text-[19px] font-semibold uppercase leading-none text-fg">
                Undangan tertunda
              </h3>
              <Badge tone={invitations.length > 0 ? 'blue' : 'neutral'}>
                {invitations.length} aktif
              </Badge>
            </div>

            {listQuery.isLoading ? (
              <div className="p-5 sm:p-6">
                <LoadingPanel label="Memuat undangan pemilik" rows={2} />
              </div>
            ) : listQuery.isError ? (
              <div className="p-5 sm:p-6">
                <InlineAlert tone="danger" title="Daftar undangan gagal dimuat">
                  <p className="break-words">{formatApiError(listQuery.error)}</p>
                  <button
                    type="button"
                    onClick={() => void listQuery.refetch()}
                    className="mt-1.5 min-h-9 font-semibold underline underline-offset-2"
                  >
                    Coba lagi
                  </button>
                </InlineAlert>
              </div>
            ) : invitations.length === 0 ? (
              <p className="m-5 rounded-[5px] border border-dashed border-line-strong bg-surface-2 px-3.5 py-3 text-[12px] leading-relaxed text-muted sm:m-6">
                Belum ada undangan pemilik yang tertunda. Buat tautan undangan di samping untuk
                menambah pemilik kompetisi baru.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {invitations.map((invitation) => {
                  const regenerating =
                    regenerateMutation.isPending && regenerateMutation.variables === invitation.id;
                  const revoking =
                    revokeMutation.isPending && revokeMutation.variables === invitation.id;
                  return (
                    <li key={invitation.id} className="min-w-0 px-4 py-3.5 sm:px-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="break-all text-[13px] font-semibold leading-snug text-fg">
                            {invitation.email}
                          </p>
                          <p className="mt-0.5 text-[12px] leading-snug text-muted">
                            Calon Pemilik · berlaku sampai {formatDateTime(invitation.expiresAt)}
                          </p>
                        </div>
                        <Badge tone={invitation.expired ? 'amber' : 'neutral'}>
                          {invitation.expired ? 'Kedaluwarsa' : 'Menunggu'}
                        </Badge>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          icon={RefreshCw}
                          loading={regenerating}
                          disabled={revoking}
                          onClick={() => regenerateMutation.mutate(invitation.id)}
                        >
                          Buat tautan baru
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          icon={Trash2}
                          loading={revoking}
                          disabled={regenerating}
                          onClick={() => setRevokeTarget(invitation)}
                        >
                          Cabut
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onClose={() => {
          if (!revokeMutation.isPending) setRevokeTarget(null);
        }}
        onConfirm={() => {
          if (revokeTarget) revokeMutation.mutate(revokeTarget.id);
        }}
        title="Cabut undangan pemilik?"
        confirmLabel="Cabut undangan"
        loading={revokeMutation.isPending}
      >
        {revokeTarget ? (
          <>
            Tautan undangan untuk <strong className="break-all">{revokeTarget.email}</strong> tidak
            akan bisa diterima lagi. Anda dapat membuat undangan baru untuk email ini kapan saja.
          </>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
