/**
 * Small synthesized cue set for the operator app. No audio assets are
 * required, and the AudioContext is created lazily so the renderer starts
 * without touching the audio device.
 */
let context: AudioContext | null = null;
let master: GainNode | null = null;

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

/** Call from a click/tap handler so later timer cues are allowed to play. */
export function unlockAudio(): void {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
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

/** Atoshi baraku: a short two-note warning as the clock enters its last 15s. */
export function playAtoshiCue(): void {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  const start = ctx.currentTime + 0.02;
  tone(ctx, 880, start, 0.14, 0.32, 'triangle');
  tone(ctx, 1174.66, start + 0.17, 0.22, 0.28, 'triangle');
}

/** Time up: a lower, longer three-beat buzzer. */
export function playTimeUpCue(): void {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  const start = ctx.currentTime + 0.02;
  tone(ctx, 220, start, 0.32, 0.36, 'square');
  tone(ctx, 220, start + 0.4, 0.32, 0.36, 'square');
  tone(ctx, 165, start + 0.8, 0.6, 0.4, 'square');
}
