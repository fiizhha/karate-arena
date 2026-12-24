import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, formatApiError } from '../lib/api';
import { useToast } from '../lib/toast';
import type { Athlete, Contingent, Gender } from '../lib/types';
import { Button, Field, Input, Modal, Select } from './ui';

const EMPTY = {
  name: '',
  contingentId: '',
  contingentName: '',
  gender: '' as '' | Gender,
  birthDate: '',
  weight: '',
  bibNo: '',
};

export function AthleteModal({
  open,
  onClose,
  competitionId,
  athlete,
  contingents,
}: {
  open: boolean;
  onClose: () => void;
  competitionId: string;
  athlete?: Athlete | null;
  contingents: Contingent[];
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (!open) return;
    if (athlete) {
      setForm({
        name: athlete.name,
        contingentId: athlete.contingentId ?? '',
        contingentName: '',
        gender: (athlete.gender as Gender) ?? '',
        birthDate: athlete.birthDate ?? '',
        weight: athlete.weight ?? '',
        bibNo: athlete.bibNo ? String(athlete.bibNo) : '',
      });
    } else {
      setForm(EMPTY);
    }
  }, [open, athlete]);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name.trim(),
        contingentId: form.contingentName.trim() ? null : form.contingentId || null,
        contingentName: form.contingentName.trim() || null,
        gender: form.gender || null,
        birthDate: form.birthDate || null,
        weight: form.weight.trim() || null,
        bibNo: form.bibNo ? Number(form.bibNo) : null,
      };
      if (athlete) {
        return api<{ athlete: Athlete }>(`/athletes/${athlete.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return api<{ athlete: Athlete }>(`/competitions/${competitionId}/athletes`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['athletes', competitionId] });
      void queryClient.invalidateQueries({ queryKey: ['contingents', competitionId] });
      void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
      toast(athlete ? 'Data atlet diperbarui.' : 'Atlet berhasil ditambahkan.', { tone: 'success' });
      onClose();
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={athlete ? 'Ubah data atlet' : 'Tambah atlet'}
      description="Atlet disimpan pada database kompetisi dan bisa didaftarkan ke beberapa nomor."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button
            loading={mutation.isPending}
            disabled={form.name.trim().length < 2}
            onClick={() => mutation.mutate()}
          >
            {athlete ? 'Simpan perubahan' : 'Tambah atlet'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Nama lengkap" htmlFor="athlete-name">
          <Input
            id="athlete-name"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="Nama sesuai daftar peserta"
            data-autofocus
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kontingen" htmlFor="athlete-contingent">
            <Select
              id="athlete-contingent"
              value={form.contingentId}
              onChange={(event) => setForm({ ...form, contingentId: event.target.value })}
              disabled={Boolean(form.contingentName.trim())}
            >
              <option value="">— Tanpa kontingen —</option>
              {contingents.map((contingent) => (
                <option key={contingent.id} value={contingent.id}>
                  {contingent.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Atau kontingen baru"
            htmlFor="athlete-contingent-new"
            hint="Kosongkan jika memilih kontingen di samping."
          >
            <Input
              id="athlete-contingent-new"
              value={form.contingentName}
              onChange={(event) => setForm({ ...form, contingentName: event.target.value })}
              placeholder="Nama kontingen baru"
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Gender" htmlFor="athlete-gender">
            <Select
              id="athlete-gender"
              value={form.gender}
              onChange={(event) => setForm({ ...form, gender: event.target.value as '' | Gender })}
            >
              <option value="">—</option>
              <option value="male">Putra</option>
              <option value="female">Putri</option>
            </Select>
          </Field>
          <Field label="Tanggal lahir" htmlFor="athlete-birth">
            <Input
              id="athlete-birth"
              type="date"
              value={form.birthDate}
              onChange={(event) => setForm({ ...form, birthDate: event.target.value })}
            />
          </Field>
          <Field label="Nomor dada" htmlFor="athlete-bib">
            <Input
              id="athlete-bib"
              type="number"
              min={1}
              value={form.bibNo}
              onChange={(event) => setForm({ ...form, bibNo: event.target.value })}
              placeholder="Opsional"
            />
          </Field>
        </div>

        <Field label="Berat badan" htmlFor="athlete-weight" hint="Opsional, membantu verifikasi kelas berat.">
          <Input
            id="athlete-weight"
            value={form.weight}
            onChange={(event) => setForm({ ...form, weight: event.target.value })}
            placeholder="Contoh: 29.5 kg"
          />
        </Field>
      </div>
    </Modal>
  );
}
