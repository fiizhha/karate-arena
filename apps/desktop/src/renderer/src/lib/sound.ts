import finishMatchAudio from '../assets/finish-match.mp3?inline';

/**
 * Kumite cue set. The final-15-seconds warning and the time-up cue use the
 * bundled finish-match recording; Web Audio lets time-up replay it twice at a
 * faster tempo. The AudioContext is created lazily so the renderer starts
 * without touching the audio device.
 */
let context: AudioContext | null = null;
let master: GainNode | null = null;
let samplePromise: Promise<AudioBuffer | null> | null = null;
let sampleBuffer: AudioBuffer | null = null;

const TIME_UP_PLAYBACK_RATE = 1.3;
const TIME_UP_REPEAT_GAP_SEC = 0.12;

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

function loadFinishMatch(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (sampleBuffer) return Promise.resolve(sampleBuffer);
  if (samplePromise) return samplePromise;
  samplePromise = fetch(finishMatchAudio)
    .then((response) => {
      if (!response.ok) throw new Error(`Audio request failed: ${response.status}`);
      return response.arrayBuffer();
    })
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => {
      sampleBuffer = buffer;
      return buffer;
    })
    .catch(() => {
      // Allow a later cue to retry loading instead of caching the failure.
      samplePromise = null;
      return null;
    });
  return samplePromise;
}

/** Call from a click/tap handler so later timer cues are allowed to play. */
export function unlockAudio(): void {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  void loadFinishMatch(ctx);
}

function tone(
  ctx: AudioContext,
  frequency: number,
  start: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
): void {
  if (!master) return;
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
}

function playBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  when: number,
  playbackRate: number,
): void {
  if (!master) return;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.setValueAtTime(playbackRate, when);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.9, when);
  source.connect(gain);
  gain.connect(master);
  source.start(when);
}

function withFinishMatch(
  play: (ctx: AudioContext, buffer: AudioBuffer, start: number) => void,
  fallback: (ctx: AudioContext, start: number) => void,
): void {
  const ctx = audioContext();
  if (!ctx) return;
  const resumed =
    ctx.state === 'suspended' ? ctx.resume().catch(() => undefined) : Promise.resolve();
  void resumed
    .then(() => loadFinishMatch(ctx))
    .then((buffer) => {
      if (ctx.state !== 'running') return;
      const start = ctx.currentTime + 0.02;
      if (buffer) play(ctx, buffer, start);
      else fallback(ctx, start);
    });
}

/** Atoshi baraku: finish-match audio as the clock enters its last 15 seconds. */
export function playAtoshiCue(): void {
  withFinishMatch(
    (ctx, buffer, start) => {
      playBuffer(ctx, buffer, start, 1);
    },
    (ctx, start) => {
      tone(ctx, 880, start, 0.14, 0.32, 'triangle');
      tone(ctx, 1174.66, start + 0.17, 0.22, 0.28, 'triangle');
    },
  );
}

/** Time up: finish-match audio played twice back-to-back at a faster tempo. */
export function playTimeUpCue(): void {
  withFinishMatch(
    (ctx, buffer, start) => {
      const clipDuration = buffer.duration / TIME_UP_PLAYBACK_RATE;
      playBuffer(ctx, buffer, start, TIME_UP_PLAYBACK_RATE);
      playBuffer(
        ctx,
        buffer,
        start + clipDuration + TIME_UP_REPEAT_GAP_SEC,
        TIME_UP_PLAYBACK_RATE,
      );
    },
    (ctx, start) => {
      tone(ctx, 220, start, 0.32, 0.36, 'square');
      tone(ctx, 220, start + 0.4, 0.32, 0.36, 'square');
      tone(ctx, 165, start + 0.8, 0.6, 0.4, 'square');
    },
  );
}
