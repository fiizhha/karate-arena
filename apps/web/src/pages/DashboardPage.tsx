import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  Check,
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
import { useAuth } from '../lib/auth';
import { NO_COMPETITION_ACCESS_MESSAGE } from '../lib/labels';
import { useToast } from '../lib/toast';
import type { Competition, CompetitionListResponse } from '../lib/types';
import { CompetitionCard } from '../components/CompetitionCard';
import { OwnerInvitationsPanel } from '../components/OwnerInvitationsPanel';
import {
  Button,
  EmptyState,
  Field,
  Input,
  LoadingPanel,
  Metric,
  MetricStrip,
  Modal,
  PageHeader,
  SectionHead,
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
  const { user } = useAuth();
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
    queryFn: () => api<CompetitionListResponse>('/competitions'),
  });
  const competitions = data?.competitions ?? [];
  // Owners may create one competition; Admins cannot create any and super
  // admins can always create another. The API is the source of truth.
  const canCreateCompetition = data?.canCreateCompetition ?? false;
  const isSuperAdmin = Boolean(user?.isSuperAdmin);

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
          external: false,
        },
        {
          icon: LayoutGrid,
          title: 'Undi bagan',
          text: 'Bye ke unggulan dan kontingen dipisah otomatis.',
          to: `/kompetisi/${featured.id}`,
          external: false,
        },
        {
          icon: MonitorPlay,
          title: 'Jalankan desktop',
          text: 'Pasangkan perangkat tatami, lalu mulai scoring.',
          to: `/kompetisi/${featured.id}?tab=perangkat`,
          external: false,
        },
        {
          icon: Radio,
          title: 'Bagikan live page',
          text: 'Penonton melihat bagan dan hasil secara langsung.',
          // Full navigation: the public live pages are a separate installable PWA.
          to: '/live/',
          external: true,
        },
      ]
    : [];

  const closeCreate = () => setCreateOpen(false);

  return (
    <div className="space-y-7">
      <PageHeader
        title={
          <>
            Selamat datang di <span className="text-aka-text">arena.</span>
          </>
        }
        description="Kelola peserta, undian, bagan, dan hasil turnamen dari satu ruang kerja. Semua perubahan langsung tampil di halaman live."
        actions={
          <>
            <a href="/live/" className={buttonClass('secondary', 'md')}>
              <Radio className="size-4 text-aka-text" aria-hidden="true" />
              Live publik
            </a>
            {canCreateCompetition ? (
              <Button icon={Plus} onClick={() => setCreateOpen(true)}>
                Buat kompetisi
              </Button>
            ) : null}
          </>
        }
      />

      {isLoading ? (
        <LoadingPanel label="Memuat ringkasan turnamen" rows={3} />
      ) : competitions.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="Belum ada kompetisi"
          description={
            canCreateCompetition
              ? 'Mulai dengan membuat kompetisi, lalu impor peserta dari Google Sheets atau Excel. Bagan bisa langsung diundi setelah data masuk.'
              : NO_COMPETITION_ACCESS_MESSAGE
          }
          action={
            canCreateCompetition ? (
              <Button icon={Plus} onClick={() => setCreateOpen(true)}>
                Buat kompetisi pertama
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {featured ? (
            <section className="ink-sheet overflow-hidden">
              <div className="grid lg:grid-cols-[minmax(0,1.45fr)_minmax(0,0.75fr)]">
                <div className="min-w-0 p-5 sm:p-7 lg:p-8">
                  <h2 className="display-title max-w-2xl break-words text-[32px] leading-[0.98] sm:text-[42px] lg:text-[46px]">
                      {featured.name}
                    </h2>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/80">
                        <span
                          className={`size-1.5 rounded-full ${
                            featured.status === 'running' ? 'bg-aka-bright' : 'bg-jade-bright'
                          }`}
                          aria-hidden="true"
                        />
                        {featured.status === 'running' ? 'Sedang berjalan' : 'Siap dikelola'}
                      </span>
                      <span className="text-white/25" aria-hidden="true">
                        /
                      </span>
                      <span className="text-[12px] text-white/55">{todayLabel}</span>
                      {featured.myRole === 'admin' ? (
                        <>
                          <span className="text-white/25" aria-hidden="true">
                            /
                          </span>
                          <span className="inline-flex items-center rounded-[3px] border border-white/20 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-white/75">
                            Dibagikan
                          </span>
                        </>
                      ) : null}
                    </div>

                    <dl className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/12 pt-4 text-[12.5px] text-white/65">
                    <div className="inline-flex items-center gap-2">
                      <dt className="sr-only">Tanggal</dt>
                      <CalendarDays className="size-3.5 text-white/45" aria-hidden="true" />
                      <dd>{featured.startDate ?? 'Tanggal belum diisi'}</dd>
                    </div>
                    <div className="inline-flex items-center gap-2">
                      <dt className="sr-only">Atlet</dt>
                      <Users className="size-3.5 text-white/45" aria-hidden="true" />
                      <dd className="tnum">{featured.athleteCount ?? 0} atlet</dd>
                    </div>
                    <div className="inline-flex items-center gap-2">
                      <dt className="sr-only">Nomor pertandingan</dt>
                      <LayoutGrid className="size-3.5 text-white/45" aria-hidden="true" />
                      <dd className="tnum">{featured.eventCount ?? 0} nomor pertandingan</dd>
                    </div>
                  </dl>

                  <div className="mt-6 flex flex-wrap gap-2.5">
                    <Link
                      to={`/kompetisi/${featured.id}`}
                      className={buttonClass(
                        'secondary',
                        'md',
                        'border-paper bg-paper text-ink hover:border-paper hover:bg-paper/90',
                      )}
                    >
                      Buka workspace
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                <div className="border-t border-white/12 p-5 sm:p-7 lg:border-l lg:border-t-0 lg:p-8">
                  <h3 className="font-display text-[19px] font-semibold uppercase leading-none text-white">
                    Alur turnamen
                  </h3>
                  <ol className="mt-3">
                    {[
                      { label: 'Peserta masuk', done: true },
                      { label: 'Bagan diundi', done: (featured.eventCount ?? 0) > 0 },
                      { label: 'Pertandingan berjalan', done: featured.status === 'running' },
                      { label: 'Hasil & medali', done: featured.status === 'completed' },
                    ].map((step) => (
                      <li
                        key={step.label}
                        className="flex items-center gap-3 border-b border-white/10 py-2.5 last:border-b-0"
                      >
                        <span
                          className={`grid size-4 shrink-0 place-items-center ${
                            step.done ? 'text-jade-bright' : 'text-white/45'
                          }`}
                        >
                          {step.done ? (
                            <Check className="size-3.5" aria-hidden="true" />
                          ) : (
                            <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                          )}
                        </span>
                        <span
                          className={`min-w-0 flex-1 break-words text-[12.5px] ${
                            step.done ? 'font-medium text-white' : 'text-white/55'
                          }`}
                        >
                          {step.label}
                        </span>
                        <span
                          className={`shrink-0 text-[11px] font-semibold uppercase tracking-[0.08em] ${
                            step.done ? 'text-jade-bright' : 'text-white/60'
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

          <MetricStrip cols={4}>
            <Metric label="Total kompetisi" value={competitions.length} />
            <Metric label="Atlet terdaftar" value={stats.athletes} />
            <Metric label="Nomor pertandingan" value={stats.events} />
            <Metric label="Sedang berjalan" value={stats.running} hint="Kompetisi berstatus aktif" />
          </MetricStrip>

          <div className="grid gap-8 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] xl:gap-10">
            <section className="min-w-0">
              <SectionHead
                title="Kompetisi Anda"
                action={
                  <Link
                    to="/kompetisi"
                    className="inline-flex min-h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-fg"
                  >
                    Lihat semua <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                }
              />
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {competitions.slice(0, 4).map((competition, index) => (
                  <CompetitionCard key={competition.id} competition={competition} index={index} />
                ))}
              </div>
            </section>

            <section className="min-w-0">
              <SectionHead title="Alur kerja" />
              <div className="card-surface mt-4 overflow-hidden">
                {workflow.map((step) => {
                  const Icon = step.icon;
                  const rowClass =
                    'group flex items-center gap-3.5 border-b border-line px-4 py-3.5 transition-colors last:border-b-0 hover:bg-surface-2 sm:px-5';
                  const body = (
                    <>
                      <Icon className="size-4 shrink-0 text-muted" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold leading-snug text-fg">
                          {step.title}
                        </span>
                        <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">
                          {step.text}
                        </span>
                      </span>
                      <ArrowRight
                        className="size-4 shrink-0 text-faint transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-fg"
                        aria-hidden="true"
                      />
                    </>
                  );
                  return step.external ? (
                    <a key={step.title} href={step.to} className={rowClass}>
                      {body}
                    </a>
                  ) : (
                    <Link key={step.title} to={step.to} className={rowClass}>
                      {body}
                    </Link>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}

      {isSuperAdmin ? <OwnerInvitationsPanel /> : null}

      {canCreateCompetition ? (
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
      ) : null}
    </div>
  );
}
