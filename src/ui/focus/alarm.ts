/**
 * Alarm sounds of the focus timer, synthesised with Web Audio (no audio
 * files), and system notifications.
 */
import type { FocusSettings } from '@core/model/types';

/** Alarm sound names. */
export type AlarmSound = NonNullable<FocusSettings['sound']>;

/** Shared audio context (created on first use; browsers need a user gesture before). */
let ctx: AudioContext | null = null;

/** The audio context, resumed. */
function audio(): AudioContext | null {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/**
 * Unlocks audio during a user gesture (e.g. pressing Start), so the alarm
 * can play later without one.
 */
export function unlockAudio(): void {
  try {
    audio();
  } catch {
    // Audio is optional.
  }
}

/**
 * Plays one tone.
 *
 * Args:
 *   ac: Audio context.
 *   at: Start time (context seconds).
 *   freq: Frequency in Hz.
 *   length: Duration in seconds.
 *   volume: 0..1.
 *   type: Oscillator wave form.
 */
function tone(
  ac: AudioContext,
  at: number,
  freq: number,
  length: number,
  volume: number,
  type: OscillatorType,
): void {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(ac.destination);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

/** One ring of a sound, starting at `at`; returns its length in seconds. */
function ring(ac: AudioContext, sound: AlarmSound, at: number, volume: number): number {
  if (sound === 'bell') {
    // An alarm clock: fast double strikes with overtones.
    for (let i = 0; i < 4; i++) {
      const t0 = at + i * 0.22;
      tone(ac, t0, 1318, 0.2, volume * 0.5, 'triangle');
      tone(ac, t0, 2637, 0.12, volume * 0.2, 'sine');
    }
    return 1.2;
  }
  if (sound === 'digital') {
    for (let i = 0; i < 4; i++) tone(ac, at + i * 0.16, 2000, 0.08, volume * 0.35, 'square');
    return 1;
  }
  // soft: a calm three-note chime.
  [659, 784, 988].forEach((f, i) => tone(ac, at + i * 0.28, f, 0.9, volume * 0.45, 'sine'));
  return 1.8;
}

/**
 * Rings like an alarm clock until stopped (or `seconds` passed).
 *
 * Args:
 *   sound: The sound ("none" stays silent).
 *   volume: 0..1.
 *   seconds: Maximum ringing time.
 *
 * Returns:
 *   Function that stops the alarm.
 */
export function playAlarm(sound: AlarmSound, volume: number, seconds = 20): () => void {
  if (sound === 'none' || volume <= 0) return () => undefined;
  let ac: AudioContext | null;
  try {
    ac = audio();
  } catch {
    return () => undefined;
  }
  if (!ac) return () => undefined;
  const until = ac.currentTime + seconds;
  let next = ac.currentTime + 0.05;
  const schedule = (): void => {
    // Keep about two rings scheduled ahead.
    while (next < ac!.currentTime + 2 && next < until) next += ring(ac!, sound, next, volume) + 0.6;
  };
  schedule();
  const timer = window.setInterval(schedule, 500);
  const stopAfter = window.setTimeout(() => window.clearInterval(timer), seconds * 1000);
  return () => {
    window.clearInterval(timer);
    window.clearTimeout(stopAfter);
    // Silence scheduled tones by suspending briefly.
    void ac!.suspend().then(() => ac!.resume());
  };
}

/** Asks for permission to show notifications (call from a user gesture). */
export function requestNotifications(): void {
  if ('Notification' in window && Notification.permission === 'default') {
    void Notification.requestPermission().catch(() => undefined);
  }
}

/**
 * Shows a system notification if allowed and the page is in the background.
 *
 * Args:
 *   title: Title.
 *   body: Text.
 */
export function notify(title: string, body: string): void {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && document.hasFocus()) return;
  try {
    new Notification(title, { body, tag: 'remcraft-focus', icon: undefined });
  } catch {
    // Some mobile browsers only allow notifications from a service worker.
  }
}
