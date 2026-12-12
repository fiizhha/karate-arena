import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  ClipboardList,
  FileSpreadsheet,
  LayoutGrid,
  Plus,
  Radio,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatApiError } from '../lib/api';
import { useToast } from '../lib/toast';
import type { Competition } from '../lib/types';
import { CompetitionCard } from '../components/CompetitionCard';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Spinner,
  StatCard,
} from '../components/ui';

const todayLabel = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
}).format(new Date());

export function DashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    venue: '',
    city: '',
    organizer: '',
    startDate: '',
    endDate: '',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['competitions'],
    queryFn: () => api<{ competitions: Competition[] }>('/competitions'),
  });
  const competitions = data?.competitions ?? [];

  const createMutation = useMutation({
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
      setCreateOpen(false);
      setForm({ name: '', venue: '', city: '', organizer: '', startDate: '', endDate: '' });
      toast('Kompetisi berhasil dibuat.', { tone: 'success' });
      navigate(`/kompetisi/${result.competition.id}`);
    },
    onError: (error) => toast(formatApiError(error), { tone: 'error' }),
  });

  const stats = useMemo(() => {
    return competitions.reduce(
      (acc, competition) => ({
        events: acc.events + (competition.eventCount ?? 0),
        athletes: acc.athletes + (competition.athleteCount ?? 0),
        running: acc.running + (competition.status === 'running' ? 1 : 0),
      }),
      { events: 0, athletes: 0, running: 0 },
    );
  }, [competitions]);

  const featured = competitions.find((competition) => competition.status === 'running') ?? competitions[0];

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow={`${todayLabel} · Ruang kerja`}
        title={
          <>
            Selamat datang di <span className="text-aka">arena.</span>
          </>
        }
        description="Kelola peserta, undian, bagan, dan hasil turnamen dari satu dashboard. Semua perubahan langsung tampil di halaman live."
        actions={
          <>
            <Link to="/live">
              <Button variant="secondary" icon={Radio}>
                Live publik
              </Button>
            </Link>
            <Button icon={Plus} onClick={() => setCreateOpen(true)}>
              Buat kompetisi
            </Button>
          </>
        }
      />

      {isLoading ? (
        <div className="grid place-items-center rounded-3xl border border-line bg-white/60 py-24">
          <Spinner className="size-8" />
        </div>
      ) : competitions.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="Belum ada kompetisi"
          description="Mulai dengan membuat kompetisi, lalu impor peserta dari Google Sheets atau Excel. Bagan bisa langsung diundi setelah data masuk."
          action={
            <Button icon={Plus} onClick={() => setCreateOpen(true)}>
              Buat kompetisi pertama
            </Button>
          }
        />
      ) : (
        <>
          {featured ? (
            <Card className="relative overflow-hidden border-ink/20 bg-ink p-0 text-white">
              <div className="absolute inset-0 texture-grid opacity-50" />
              <div className="absolute -right-24 -top-24 size-80 rounded-full bg-aka/20 blur-[90px]" />
              <div className="absolute -bottom-32 right-1/3 size-72 rounded-full bg-ao/20 blur-[90px]" />
              <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.4fr_1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/70">
                      <Sparkles className="size-3 text-gold" />
                      Kompetisi unggulan
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-300 ring-1 ring-emerald-400/20">
                      <span className="size-1.5 rounded-full bg-emerald-400" />
                      {featured.status === 'running' ? 'Sedang berjalan' : 'Siap dikelola'}
                    </span>
                  </div>
                  <h2 className="display-title mt-4 max-w-2xl text-4xl leading-[0.95] sm:text-5xl">
                    {featured.name}
                  </h2>
                  <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-white/55">
                    <span className="inline-flex items-center gap-2">
                      <CalendarDays className="size-3.5" />
                      {featured.startDate ?? 'Tanggal belum diisi'}
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <Users className="size-3.5" />
                      {featured.athleteCount ?? 0} atlet
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <LayoutGrid className="size-3.5" />
                      {featured.eventCount ?? 0} nomor pertandingan
                    </span>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-2">
                    <Link to={`/kompetisi/${featured.id}`}>
                      <Button variant="secondary" className="border-white/15 bg-white text-ink hover:bg-white/90">
                        Buka workspace
                        <ArrowRight className="size-4" />
                      </Button>
                    </Link>
                    <Link to={`/kompetisi/${featured.id}/import`}>
                      <Button variant="ghost" className="text-white/70 hover:bg-white/10 hover:text-white" icon={FileSpreadsheet}>
                        Impor peserta
                      </Button>
                    </Link>
                  </div>
                </div>

                <div className="relative hidden lg:block">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm">
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
                        Alur turnamen
                      </p>
                      <Trophy className="size-4 text-gold" />
                    </div>
                    <div className="space-y-2.5">
                      {[
                        { label: 'Peserta masuk', done: true },
                        { label: 'Bagan diundi', done: (featured.eventCount ?? 0) > 0 },
                        { label: 'Pertandingan berjalan', done: featured.status === 'running' },
                        { label: 'Hasil & medali', done: featured.status === 'completed' },
                      ].map((step, index) => (
                        <div key={step.label} className="flex items-center gap-3">
                          <span
                            className={`grid size-6 place-items-center rounded-full text-[10px] font-bold ${
                              step.done
                                ? 'bg-emerald-400/20 text-emerald-300'
                                : 'bg-white/5 text-white/30'
                            }`}
                          >
                            {index + 1}
                          </span>
                          <span className={`text-[12px] ${step.done ? 'text-white' : 'text-white/40'}`}>
                            {step.label}
                          </span>
                          <span className="ml-auto text-[9px] font-bold uppercase tracking-wider text-white/25">
                            {step.done ? 'Siap' : 'Menunggu'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total kompetisi" value={competitions.length} icon={Trophy} tone="ink" />
            <StatCard label="Atlet terdaftar" value={stats.athletes} icon={Users} tone="ao" />
            <StatCard label="Nomor pertandingan" value={stats.events} icon={ClipboardList} tone="aka" />
            <StatCard
              label="Sedang berjalan"
              value={stats.running}
              icon={Radio}
              tone="green"
              hint="Kompetisi berstatus aktif"
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                  Kompetisi Anda
                </h2>
                <Link to="/kompetisi" className="text-[11px] font-semibold text-slate-500 hover:text-ink">
                  Lihat semua →
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {competitions.slice(0, 4).map((competition, index) => (
                  <CompetitionCard key={competition.id} competition={competition} index={index} />
                ))}
              </div>
            </section>

            <section>
              <h2 className="mb-3 font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                Alur cepat
              </h2>
              <Card className="divide-y divide-line">
                {[
                  {
                    icon: FileSpreadsheet,
                    title: 'Impor peserta',
                    text: 'Tarik data dari Google Sheets, XLSX, atau CSV.',
                    to: featured ? `/kompetisi/${featured.id}/import` : '/kompetisi',
                  },
                  {
                    icon: LayoutGrid,
                    title: 'Undi bagan',
                    text: 'Bye ke unggulan dan kontingen dipisah otomatis.',
                    to: featured ? `/kompetisi/${featured.id}` : '/kompetisi',
                  },
                  {
                    icon: MonitorPlayIcon,
                    title: 'Jalankan desktop',
                    text: 'Pasangkan perangkat tatami, lalu mulai scoring.',
                    to: featured ? `/kompetisi/${featured.id}?tab=perangkat` : '/kompetisi',
                  },
                  {
                    icon: Radio,
                    title: 'Bagikan live page',
                    text: 'Penonton melihat bagan dan hasil secara langsung.',
                    to: '/live',
                  },
                ].map((step, index) => {
                  const Icon = step.icon;
                  return (
                    <Link key={step.title} to={step.to} className="group flex items-start gap-3 p-4 transition hover:bg-[#fbfaf6]">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600 transition group-hover:bg-ink group-hover:text-white">
                        <Icon className="size-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-[12.5px] font-semibold text-ink">{step.title}</span>
                          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-300">
                            0{index + 1}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">{step.text}</span>
                      </span>
                      <ArrowRight className="mt-1 size-3.5 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-ink" />
                    </Link>
                  );
                })}
              </Card>
            </section>
          </div>
        </>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat kompetisi"
        description="Isi informasi dasar. Nomor pertandingan dan peserta bisa ditambahkan setelahnya."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button
              loading={createMutation.isPending}
              disabled={form.name.trim().length < 3}
              onClick={() => createMutation.mutate()}
            >
              Buat kompetisi
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="Nama kompetisi" htmlFor="competition-name">
            <Input
              id="competition-name"
              placeholder="Contoh: Piala BKC Kab. Tangerang 2026"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              autoFocus
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Venue" htmlFor="competition-venue">
              <Input
                id="competition-venue"
                placeholder="GOR / gedung"
                value={form.venue}
                onChange={(event) => setForm({ ...form, venue: event.target.value })}
              />
            </Field>
            <Field label="Kota" htmlFor="competition-city">
              <Input
                id="competition-city"
                placeholder="Kota / kabupaten"
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
              />
            </Field>
          </div>
          <Field label="Penyelenggara" htmlFor="competition-organizer">
            <Input
              id="competition-organizer"
              placeholder="Nama organisasi / dojo"
              value={form.organizer}
              onChange={(event) => setForm({ ...form, organizer: event.target.value })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tanggal mulai" htmlFor="competition-start">
              <Input
                id="competition-start"
                type="date"
                value={form.startDate}
                onChange={(event) => setForm({ ...form, startDate: event.target.value })}
              />
            </Field>
            <Field label="Tanggal selesai" htmlFor="competition-end">
              <Input
                id="competition-end"
                type="date"
                value={form.endDate}
                onChange={(event) => setForm({ ...form, endDate: event.target.value })}
              />
            </Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function MonitorPlayIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
      <path d="m10 8 4 2.5-4 2.5z" fill="currentColor" stroke="none" />
    </svg>
  );
}
