import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ClipboardList,
  FileSpreadsheet,
  LayoutGrid,
  MonitorPlay,
  Plus,
  Radio,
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
  LoadingPanel,
  Modal,
  PageHeader,
  StatCard,
  buttonClass,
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

  const workflow = featured
    ? [
        {
          icon: FileSpreadsheet,
          title: 'Impor peserta',
          text: 'Tarik data dari Google Sheets, XLSX, atau CSV.',
          to: `/kompetisi/${featured.id}/import`,
        },
        {
          icon: LayoutGrid,
          title: 'Undi bagan',
          text: 'Bye ke unggulan dan kontingen dipisah otomatis.',
          to: `/kompetisi/${featured.id}`,
        },
        {
          icon: MonitorPlay,
          title: 'Jalankan desktop',
          text: 'Pasangkan perangkat tatami, lalu mulai scoring.',
          to: `/kompetisi/${featured.id}?tab=perangkat`,
        },
        {
          icon: Radio,
          title: 'Bagikan live page',
          text: 'Penonton melihat bagan dan hasil secara langsung.',
          to: '/live',
        },
      ]
    : [];

  const closeCreate = () => setCreateOpen(false);

  return (
    <div className="space-y-8">
      <PageHeader
        title={
          <>
            Selamat datang di <span className="text-aka-text">arena.</span>
          </>
        }
        description="Kelola peserta, undian, bagan, dan hasil turnamen dari satu ruang kerja. Semua perubahan langsung tampil di halaman live."
        actions={
          <>
            <Link to="/live" className={buttonClass('secondary', 'md')}>
              <Radio className="size-4 text-aka-text" aria-hidden="true" />
              Live publik
            </Link>
            <Button icon={Plus} onClick={() => setCreateOpen(true)}>
              Buat kompetisi
            </Button>
          </>
        }
      />

      {isLoading ? (
        <LoadingPanel label="Memuat ringkasan turnamen" rows={3} />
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
            <section className="relative overflow-hidden rounded-[20px] bg-ink text-white">
              <div className="grid gap-8 p-5 sm:p-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)] lg:items-center lg:gap-12 lg:p-10">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-white/75">
                      <span className="size-1.5 rounded-full bg-aka-bright" aria-hidden="true" />
                      {featured.status === 'running' ? 'Sedang berjalan' : 'Siap dikelola'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-white/55">
                      <CalendarDays className="size-3.5" aria-hidden="true" />
                      {todayLabel}
                    </span>
                  </div>

                  <h2 className="display-title mt-5 max-w-2xl break-words text-[40px] leading-[0.94] sm:text-[56px]">
                    {featured.name}
                  </h2>

                  <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-white/65">
                    <span className="inline-flex items-center gap-2">
                      <CalendarDays className="size-4" aria-hidden="true" />
                      {featured.startDate ?? 'Tanggal belum diisi'}
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <Users className="size-4" aria-hidden="true" />
                      {featured.athleteCount ?? 0} atlet
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <LayoutGrid className="size-4" aria-hidden="true" />
                      {featured.eventCount ?? 0} nomor pertandingan
                    </span>
                  </div>

                  <div className="mt-7 flex flex-wrap gap-2.5">
                    <Link
                      to={`/kompetisi/${featured.id}`}
                      className={buttonClass('secondary', 'md', 'border-white bg-paper text-ink hover:border-white hover:bg-paper/90')}
                    >
                      Buka workspace
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                    <Link
                      to={`/kompetisi/${featured.id}/import`}
                      className={buttonClass('ghost', 'md', 'border-white/15 text-white/80 hover:bg-white/10 hover:text-white')}
                    >
                      <FileSpreadsheet className="size-4" aria-hidden="true" />
                      Impor peserta
                    </Link>
                  </div>
                </div>

                <div className="min-w-0 rounded-[14px] border border-white/12 bg-white/[0.04] p-4 sm:p-5">
                  <div className="mb-1 flex items-center justify-between gap-3">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/50">
                      Alur turnamen
                    </p>
                    <Trophy className="size-4 text-gold-bright" aria-hidden="true" />
                  </div>
                  <ol>
                    {[
                      { label: 'Peserta masuk', done: true },
                      { label: 'Bagan diundi', done: (featured.eventCount ?? 0) > 0 },
                      { label: 'Pertandingan berjalan', done: featured.status === 'running' },
                      { label: 'Hasil & medali', done: featured.status === 'completed' },
                    ].map((step, index) => (
                      <li
                        key={step.label}
                        className="flex items-center gap-3 border-b border-white/10 py-3 last:border-b-0 last:pb-1"
                      >
                        <span
                          className={`grid size-7 shrink-0 place-items-center rounded-[8px] text-[11px] font-semibold tnum ${
                            step.done ? 'bg-jade-bright text-ink' : 'bg-white/10 text-white/50'
                          }`}
                        >
                          {step.done ? <Check className="size-4" aria-hidden="true" /> : index + 1}
                        </span>
                        <span className={`min-w-0 flex-1 break-words text-[13px] ${step.done ? 'font-medium text-white' : 'text-white/55'}`}>
                          {step.label}
                        </span>
                        <span
                          className={`shrink-0 text-[10px] font-semibold uppercase tracking-[0.08em] ${
                            step.done ? 'text-jade-bright' : 'text-white/35'
                          }`}
                        >
                          {step.done ? 'Siap' : 'Menunggu'}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </section>
          ) : null}

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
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

          <div className="grid gap-8 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] xl:gap-10">
            <section className="min-w-0">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                <h2 className="font-display text-[30px] font-semibold uppercase leading-none text-fg">
                  Kompetisi Anda
                </h2>
                <Link
                  to="/kompetisi"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md text-[12.5px] font-semibold text-muted transition-colors hover:text-fg"
                >
                  Lihat semua <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {competitions.slice(0, 4).map((competition, index) => (
                  <CompetitionCard key={competition.id} competition={competition} index={index} />
                ))}
              </div>
            </section>

            <section className="min-w-0">
              <h2 className="mb-4 font-display text-[30px] font-semibold uppercase leading-none text-fg">
                Alur kerja
              </h2>
              <Card className="overflow-hidden p-0">
                {workflow.map((step, index) => {
                  const Icon = step.icon;
                  return (
                    <Link
                      key={step.title}
                      to={step.to}
                      className="group flex items-start gap-3.5 border-b border-line p-4 last:border-b-0 sm:px-5"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-surface-3 text-muted-strong transition-colors group-hover:bg-ink group-hover:text-white">
                        <Icon className="size-[18px]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="text-[13.5px] font-semibold text-fg">{step.title}</span>
                          <span className="text-[10.5px] font-semibold tracking-[0.08em] text-faint tnum">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[12.5px] leading-relaxed text-muted">{step.text}</span>
                      </span>
                      <ArrowRight className="mt-2 size-4 shrink-0 text-faint transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-fg" aria-hidden="true" />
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
        onClose={closeCreate}
        title="Buat kompetisi"
        description="Isi informasi dasar. Nomor pertandingan dan peserta bisa ditambahkan setelahnya."
        footer={
          <>
            <Button variant="ghost" onClick={closeCreate}>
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
              data-autofocus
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
