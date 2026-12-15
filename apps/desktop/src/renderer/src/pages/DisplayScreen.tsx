import { useEffect, useState } from 'react';
import { MonitorX } from 'lucide-react';
import { Scoreboard, type ScoreboardData } from '@karate/scoreboard';
import { readDisplaySnapshot, subscribeDisplay } from '../lib/display';

const FALLBACK: ScoreboardData = {
  kind: 'idle',
  competitionName: 'Tatami Arena',
  status: 'idle',
  message: 'Menunggu operator memilih pertandingan.',
  nextUp: null,
};

export function DisplayScreen() {
  const [data, setData] = useState<ScoreboardData | null>(() => readDisplaySnapshot());

  useEffect(() => {
    document.title = 'Tatami Arena — Tampilan';
    // The spectator board is always dark; make sure a saved operator theme
    // never leaks surface overrides into this window.
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = 'dark';
    return subscribeDisplay((next) => setData(next));
  }, []);

  return (
    <div className="group relative h-dvh w-screen overflow-hidden bg-[#050b18]">
      <Scoreboard data={data ?? FALLBACK} />
      <button
        type="button"
        onClick={() => void window.tatamiDesktop?.closeDisplay()}
        className="absolute right-3 top-3 z-50 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/70 opacity-0 backdrop-blur transition hover:bg-black/60 hover:text-white focus:opacity-100 group-hover:opacity-100"
        title="Tutup tampilan (F11 untuk layar penuh, Esc untuk keluar)"
      >
        <MonitorX className="size-3.5" />
        Tutup tampilan
      </button>
    </div>
  );
}
