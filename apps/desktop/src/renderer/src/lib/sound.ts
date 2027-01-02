import atoshiAudio from '../assets/atoshi.mp3?inline';
import timeUpAudio from '../assets/time-up.mp3?inline';

/**
 * Kumite cue set. The final-15-seconds warning uses the bundled atoshi clip;
 * time-up replays the bundled time-up clip twice back-to-back with no gap.
 * Timer cues are scheduled on the AudioContext clock against epoch timestamps
 * so they start on the exact clock tick rather than waiting for the next React
 * render. The AudioContext is created lazily so the renderer starts without
 * touching the audio device.
 */
let context: AudioContext | null = null;
let master: GainNode | null = null;

const TIME_UP_REPEATS = 2;
const NOW_START_LEAD_SEC = 0.01;

type KumiteCueKind = 'atoshi' | 'timeup';

const CUE_AUDIO: Record<KumiteCueKind, string> = {
  atoshi: atoshiAudio,
  timeup: timeUpAudio,
};

const cueBuffers: Record<KumiteCueKind, AudioBuffer | null> = {
  atoshi: null,
  timeup: null,
};

const cuePromises: Record<KumiteCueKind, Promise<AudioBuffer | null> | null> = {
  atoshi: null,
  timeup: null,
};

export interface KumiteCueSchedule {
  /** Epoch milliseconds (Date.now) for the 15-second warning. */
  atoshiAt?: number | null;
  /** Epoch milliseconds (Date.now) for time-up. */
  timeUpAt?: number | null;
}

interface ScheduledVoice {
  node: AudioScheduledSourceNode;
  cleanup: () => void;
}

const pendingTimerCues = new Set<() => void>();
let timerCueVersion = 0;

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (context) return context;
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
    master = context.createGain();
    master.gain.value = 0.55;
    master.connect(context.destination);
    return context;
  } catch {
    return null;
  }
}

function ensureRunning(ctx: AudioContext): Promise<void> {
  return ctx.state === 'suspended'
    ? ctx.resume().catch(() => undefined)
    : Promise.resolve();
}

function loadCue(ctx: AudioContext, kind: KumiteCueKind): Promise<AudioBuffer | null> {
  const cached = cueBuffers[kind];
  if (cached) return Promise.resolve(cached);
  const pending = cuePromises[kind];
  if (pending) return pending;
  const promise = fetch(CUE_AUDIO[kind])
    .then((response) => {
      if (!response.ok) throw new Error(`Audio request failed: ${response.status}`);
      return response.arrayBuffer();
    })
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => {
      cueBuffers[kind] = buffer;
      return buffer;
    })
    .catch(() => {
      // Allow a later cue to retry loading instead of caching the failure.
      cuePromises[kind] = null;
      return null;
    });
  cuePromises[kind] = promise;
  return promise;
}

/** Call from a click/tap handler so later timer cues are allowed to play. */
export function unlockAudio(): void {
  const ctx = audioContext();
  if (!ctx) return;
  void ensureRunning(ctx);
  void loadCue(ctx, 'atoshi');
  void loadCue(ctx, 'timeup');
}

function playToneNode(
  ctx: AudioContext,
  frequency: number,
  start: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
): ScheduledVoice | null {
  if (!master) return null;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(master);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.03);
  const cleanup = () => {
    try {
      oscillator.stop(0);
    } catch {
      // Already stopped or ended.
    }
    try {
      oscillator.disconnect();
      gain.disconnect();
    } catch {
      // Already disconnected.
    }
  };
  return { node: oscillator, cleanup };
}

function playBufferNode(
  ctx: AudioContext,
  buffer: AudioBuffer,
  when: number,
): ScheduledVoice | null {
  if (!master) return null;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.9, when);
  source.connect(gain);
  gain.connect(master);
  source.start(when);
  const cleanup = () => {
    try {
      source.stop(0);
    } catch {
      // Already stopped or ended.
    }
    try {
      source.disconnect();
      gain.disconnect();
    } catch {
      // Already disconnected.
    }
  };
  return { node: source, cleanup };
}

function registerTimerCue(voice: ScheduledVoice): void {
  let active = true;
  const stop = () => {
    if (!active) return;
    active = false;
    pendingTimerCues.delete(stop);
    voice.cleanup();
  };
  pendingTimerCues.add(stop);
  voice.node.addEventListener(
    'ended',
    () => {
      active = false;
      pendingTimerCues.delete(stop);
    },
    { once: true },
  );
}

function startBufferCue(
  ctx: AudioContext,
  buffer: AudioBuffer,
  kind: KumiteCueKind,
  start: number,
  tracked: boolean,
): void {
  const play = (when: number) => {
    const voice = playBufferNode(ctx, buffer, when);
    if (voice && tracked) registerTimerCue(voice);
  };
  if (kind === 'atoshi') {
    play(start);
    return;
  }
  const clipDuration = buffer.duration;
  for (let index = 0; index < TIME_UP_REPEATS; index += 1) {
    play(start + index * clipDuration);
  }
}

function startFallbackCue(
  ctx: AudioContext,
  kind: KumiteCueKind,
  start: number,
  tracked: boolean,
): void {
  const voices =
    kind === 'atoshi'
      ? [
          playToneNode(ctx, 880, start, 0.14, 0.32, 'triangle'),
          playToneNode(ctx, 1174.66, start + 0.17, 0.22, 0.28, 'triangle'),
        ]
      : [
          playToneNode(ctx, 220, start, 0.32, 0.36, 'square'),
          playToneNode(ctx, 220, start + 0.4, 0.32, 0.36, 'square'),
          playToneNode(ctx, 165, start + 0.8, 0.6, 0.4, 'square'),
        ];
  for (const voice of voices) {
    if (voice && tracked) registerTimerCue(voice);
  }
}

/** Cancel any timer cues that were scheduled ahead of time. */
export function cancelKumiteCues(): void {
  timerCueVersion += 1;
  const pending = [...pendingTimerCues];
  pendingTimerCues.clear();
  for (const stop of pending) {
    try {
      stop();
    } catch {
      // Nothing left to stop.
    }
  }
}

/**
 * Schedule the kumite warning and/or time-up cue against epoch timestamps.
 * Calling this again replaces any previously scheduled timer cues.
 */
export function scheduleKumiteCues(schedule: KumiteCueSchedule): void {
  cancelKumiteCues();
  const version = timerCueVersion;
  const cues: Array<{ kind: KumiteCueKind; targetWall: number }> = [];
  if (schedule.atoshiAt != null) cues.push({ kind: 'atoshi', targetWall: schedule.atoshiAt });
  if (schedule.timeUpAt != null) cues.push({ kind: 'timeup', targetWall: schedule.timeUpAt });
  if (cues.length === 0) return;

  const ctx = audioContext();
  if (!ctx) return;
  const atoshiLoad =
    schedule.atoshiAt != null ? loadCue(ctx, 'atoshi') : Promise.resolve(null);
  const timeUpLoad =
    schedule.timeUpAt != null ? loadCue(ctx, 'timeup') : Promise.resolve(null);
  void ensureRunning(ctx)
    .then(() => Promise.all([atoshiLoad, timeUpLoad]))
    .then(([atoshiBuffer, timeUpBuffer]) => {
      if (version !== timerCueVersion || ctx.state !== 'running') return;
      const nowCtx = ctx.currentTime;
      const nowWall = Date.now();
      for (const cue of cues) {
        const start = Math.max(nowCtx, nowCtx + (cue.targetWall - nowWall) / 1000);
        const buffer = cue.kind === 'atoshi' ? atoshiBuffer : timeUpBuffer;
        if (buffer) startBufferCue(ctx, buffer, cue.kind, start, true);
        else startFallbackCue(ctx, cue.kind, start, true);
      }
    });
}

function playNow(kind: KumiteCueKind): void {
  const ctx = audioContext();
  if (!ctx) return;
  void ensureRunning(ctx)
    .then(() => loadCue(ctx, kind))
    .then((buffer) => {
      if (ctx.state !== 'running') return;
      const start = ctx.currentTime + NOW_START_LEAD_SEC;
      if (buffer) startBufferCue(ctx, buffer, kind, start, false);
      else startFallbackCue(ctx, kind, start, false);
    });
}

/** Atoshi baraku preview / immediate cue. */
export function playAtoshiCue(): void {
  playNow('atoshi');
}

/** Time up preview / immediate cue: two gapless replays of the time-up clip. */
export function playTimeUpCue(): void {
  playNow('timeup');
}
