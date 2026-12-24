import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, formatApiError } from '../lib/api';
import { useToast } from '../lib/toast';
import type { Discipline, EventSummary, Gender, KataMode, ThirdPlaceMode } from '../lib/types';
import { Button, Field, Input, Modal, Select } from './ui';

const DEFAULTS = {
  name: '',
  discipline: 'kata' as Discipline,
  gender: 'mixed' as Gender,
  ageGroup: '',
  weightClass: '',
  bracketSize: '',
  tatami: '',
  thirdPlaceMode: 'two_bronze' as ThirdPlaceMode,
  kataMode: 'wkf' as KataMode,
  matchDurationSec: '180',
  judgesCount: '5',
};

export function CreateEventModal({
  open,
  onClose,
  competitionId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  competitionId: string;
  onCreated?: (event: EventSummary) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState(DEFAULTS);

  useEffect(() => {
    if (open) setForm(DEFAULTS);
  }, [open]);

  const mutation = useMutation({
    mutationFn: () =>
      api<{ event: EventSummary }>(`/competitions/${competitionId}/events`, {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          discipline: form.discipline,
          gender: form.gender,
          ageGroup: form.ageGroup.trim() || null,
          weightClass: form.weightClass.trim() || null,
          bracketSize: form.bracketSize ? Number(form.bracketSize) : null,
          tatami: form.tatami ? Number(form.tatami) : null,
          thirdPlaceMode: form.thirdPlaceMode,
          kataMode: form.kataMode,
          matchDurationSec: Number(form.matchDurationSec) || 180,
          judgesCount: Number(form.judgesCount) || 5,
          status: 'open',
        }),
      }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['competition', competitionId] });
      void queryClient.invalidateQueries({ queryKey: ['competitions'] });
      toast('Nomor pertandingan berhasil dibuat.', { tone: 'success' });
      onCreated?.(result.event);
      onClose();
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tambah nomor pertandingan"
      description="Nomor pertandingan bisa berupa Kata atau Kumite, dengan kelas umur dan berat sendiri."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button
            loading={mutation.isPending}
            disabled={form.name.trim().length < 3}
            onClick={() => mutation.mutate()}
          >
            Simpan nomor
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Nama nomor" htmlFor="event-name" hint="Contoh: PRA PEMULA KATA PERORANGAN PUTRI">
          <Input
            id="event-name"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="Nama nomor pertandingan"
            data-autofocus
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Disiplin" htmlFor="event-discipline">
            <Select
              id="event-discipline"
              value={form.discipline}
              onChange={(event) =>
                setForm({
                  ...form,
                  discipline: event.target.value as Discipline,
                  matchDurationSec: event.target.value === 'kumite' ? '120' : '180',
                })
              }
            >
              <option value="kata">Kata</option>
              <option value="kumite">Kumite</option>
            </Select>
          </Field>
          <Field label="Gender" htmlFor="event-gender">
            <Select
              id="event-gender"
              value={form.gender}
              onChange={(event) => setForm({ ...form, gender: event.target.value as Gender })}
            >
              <option value="female">Putri</option>
              <option value="male">Putra</option>
              <option value="mixed">Campuran</option>
            </Select>
          </Field>
          <Field label="Kelompok umur" htmlFor="event-age">
            <Input
              id="event-age"
              value={form.ageGroup}
              onChange={(event) => setForm({ ...form, ageGroup: event.target.value })}
              placeholder="PRA PEMULA"
            />
          </Field>
        </div>

        {form.discipline === 'kumite' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kelas berat" htmlFor="event-weight">
              <Input
                id="event-weight"
                value={form.weightClass}
                onChange={(event) => setForm({ ...form, weightClass: event.target.value })}
                placeholder="-30 kg"
              />
            </Field>
            <Field label="Durasi pertandingan (detik)" htmlFor="event-duration">
              <Input
                id="event-duration"
                type="number"
                min={30}
                max={600}
                value={form.matchDurationSec}
                onChange={(event) => setForm({ ...form, matchDurationSec: event.target.value })}
              />
            </Field>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mode penilaian Kata" htmlFor="event-kata-mode">
              <Select
                id="event-kata-mode"
                value={form.kataMode}
                onChange={(event) => setForm({ ...form, kataMode: event.target.value as KataMode })}
              >
                <option value="wkf">WKF 5 Juri (70/30)</option>
                <option value="flag">Flag Vote</option>
              </Select>
            </Field>
            <Field label="Jumlah juri" htmlFor="event-judges">
              <Input
                id="event-judges"
                type="number"
                min={1}
                max={7}
                value={form.judgesCount}
                onChange={(event) => setForm({ ...form, judgesCount: event.target.value })}
              />
            </Field>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Ukuran bagan" htmlFor="event-size" hint="Kosongkan untuk otomatis mengikuti jumlah peserta.">
            <Select
              id="event-size"
              value={form.bracketSize}
              onChange={(event) => setForm({ ...form, bracketSize: event.target.value })}
            >
              <option value="">Otomatis</option>
              <option value="4">4 slot</option>
              <option value="8">8 slot</option>
              <option value="16">16 slot</option>
              <option value="32">32 slot</option>
              <option value="64">64 slot</option>
              <option value="128">128 slot</option>
            </Select>
          </Field>
          <Field label="Tatami" htmlFor="event-tatami" hint="Boleh dikosongkan dan diatur dari halaman Jadwal.">
            <Input
              id="event-tatami"
              type="number"
              min={1}
              max={20}
              value={form.tatami}
              onChange={(event) => setForm({ ...form, tatami: event.target.value })}
              placeholder="Menyusul"
            />
          </Field>
          <Field label="Juara 3" htmlFor="event-bronze">
            <Select
              id="event-bronze"
              value={form.thirdPlaceMode}
              onChange={(event) =>
                setForm({ ...form, thirdPlaceMode: event.target.value as ThirdPlaceMode })
              }
            >
              <option value="two_bronze">Dua perunggu (tanpa pertandingan)</option>
              <option value="bronze_match">Satu perunggu (perebutan juara 3)</option>
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}
