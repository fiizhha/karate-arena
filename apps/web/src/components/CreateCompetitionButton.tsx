import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, formatApiError } from '../lib/api';
import { useToast } from '../lib/toast';
import type { Competition, CompetitionListResponse } from '../lib/types';
import { Button, Field, Input, Modal } from './ui';

const EMPTY = {
  name: '',
  venue: '',
  city: '',
  organizer: '',
  startDate: '',
  endDate: '',
};

export function CreateCompetitionButton({
  variant = 'primary',
  size = 'md',
  label = 'Buat kompetisi',
}: {
  variant?: 'primary' | 'secondary';
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const { data } = useQuery({
    queryKey: ['competitions'],
    queryFn: () => api<CompetitionListResponse>('/competitions'),
    staleTime: 30_000,
  });
  // Admins (`user`) and Owners who already own a competition never see the CTA.
  const canCreateCompetition = data?.canCreateCompetition ?? false;

  const mutation = useMutation({
    mutationFn: () =>
      api<{ competition: Competition }>('/competitions', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          venue: form.venue.trim() || null,
          city: form.city.trim() || null,
          organizer: form.organizer.trim() || null,
          startDate: form.startDate || null,
          endDate: form.endDate || null,
          status: 'open',
        }),
      }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
      setOpen(false);
      setForm(EMPTY);
      toast('Kompetisi berhasil dibuat.', { tone: 'success' });
      navigate(`/kompetisi/${result.competition.id}`);
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  if (!canCreateCompetition) return null;

  return (
    <>
      <Button variant={variant} size={size} icon={Plus} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Buat kompetisi"
        description="Isi informasi dasar. Nomor pertandingan dan peserta bisa ditambahkan setelahnya."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button
              loading={mutation.isPending}
              disabled={form.name.trim().length < 3}
              onClick={() => mutation.mutate()}
            >
              Buat kompetisi
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="Nama kompetisi" htmlFor="new-competition-name">
            <Input
              id="new-competition-name"
              placeholder="Contoh: Piala BKC Kab. Tangerang 2026"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              data-autofocus
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Venue" htmlFor="new-competition-venue">
              <Input
                id="new-competition-venue"
                placeholder="GOR / gedung"
                value={form.venue}
                onChange={(event) => setForm({ ...form, venue: event.target.value })}
              />
            </Field>
            <Field label="Kota" htmlFor="new-competition-city">
              <Input
                id="new-competition-city"
                placeholder="Kota / kabupaten"
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
              />
            </Field>
          </div>
          <Field label="Penyelenggara" htmlFor="new-competition-organizer">
            <Input
              id="new-competition-organizer"
              placeholder="Nama organisasi / dojo"
              value={form.organizer}
              onChange={(event) => setForm({ ...form, organizer: event.target.value })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tanggal mulai" htmlFor="new-competition-start">
              <Input
                id="new-competition-start"
                type="date"
                value={form.startDate}
                onChange={(event) => setForm({ ...form, startDate: event.target.value })}
              />
            </Field>
            <Field label="Tanggal selesai" htmlFor="new-competition-end">
              <Input
                id="new-competition-end"
                type="date"
                value={form.endDate}
                onChange={(event) => setForm({ ...form, endDate: event.target.value })}
              />
            </Field>
          </div>
        </div>
      </Modal>
    </>
  );
}
