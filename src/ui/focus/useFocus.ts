/**
 * Hooks of the focus timer: the running timer, a fast clock while it runs,
 * the global ticker (finishes phases, rings, notifies, shows the countdown in
 * the tab title) and the alarm state shared by the page and the status bar.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { formatClock, isRunning, remainingMs, elapsedMs } from '@core/focus/focus';
import type { FocusPhase, FocusTimer } from '@core/model/types';
import { selectFocusSettings, selectTimer } from '@data/services/focus';
import { useApp, useSelector } from '../app/context';
import { notify, playAlarm } from './alarm';
import { t } from '@core/i18n';

/** The running timer (undefined when none). */
export function useFocusTimer(): FocusTimer | undefined {
  return useSelector((s) => selectTimer(s));
}

/**
 * Current time, updated every `ms` while `active`.
 *
 * Args:
 *   active: Whether to tick.
 *   ms: Interval.
 */
export function useClock(active: boolean, ms = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
  return now;
}

/** Name of a phase. */
export function phaseName(phase: FocusPhase): string {
  return phase === 'focus' ? t('Focus') : phase === 'short' ? t('Short break') : t('Long break');
}

/** The clock text of a timer: countdown, or elapsed time for stopwatches. */
export function clockText(timer: FocusTimer, now: number): string {
  return timer.mode === 'stopwatch'
    ? formatClock(elapsedMs(timer, now))
    : formatClock(timer.waiting ? timer.durationMs : remainingMs(timer, now));
}

// ---------------------------------------------------------------------------
// Alarm state (one alarm at a time, shared by page and status bar)
// ---------------------------------------------------------------------------

let stopRinging: (() => void) | null = null;
const ringListeners = new Set<() => void>();

/** Starts ringing (stops a previous alarm). */
export function ring(stop: () => void): void {
  stopRinging?.();
  stopRinging = stop;
  ringListeners.forEach((l) => l());
}

/** Silences the alarm. */
export function silence(): void {
  stopRinging?.();
  stopRinging = null;
  ringListeners.forEach((l) => l());
}

/** Whether the alarm rings. */
export function useRinging(): boolean {
  return useSyncExternalStore(
    (l) => {
      ringListeners.add(l);
      return () => ringListeners.delete(l);
    },
    () => stopRinging !== null,
  );
}

/**
 * The global ticker (mounted once in the layout): finishes phases that ran
 * out, rings and notifies, and keeps the countdown in the tab title.
 */
export function useFocusTicker(): void {
  const app = useApp();
  const timer = useFocusTimer();
  const active = Boolean(timer);
  const now = useClock(active, 500);

  // Finish phases that ran out.
  useEffect(() => {
    if (!timer) return;
    const done = app.focus.tick();
    if (!done) return;
    const s = selectFocusSettings(app.store);
    const stop = playAlarm(s.sound, s.volume);
    ring(stop);
    // Silence automatically after 20 s (playAlarm stops itself too).
    window.setTimeout(() => stopRinging === stop && silence(), 20_000);
    const next = selectTimer(app.store);
    if (s.notify) {
      notify(
        done.phase === 'focus' ? t('Focus block complete') : t('Break is over'),
        next ? `${t('Next')}: ${phaseName(next.phase)}` : t('Routine complete'),
      );
    }
  }, [app, timer, now]);

  // Countdown in the tab title.
  const showTitle = useSelector((s) => selectFocusSettings(s).tabTitle);
  useEffect(() => {
    if (!timer || !showTitle) return;
    const original = document.title;
    const icon = timer.waiting
      ? '⏸'
      : isRunning(timer)
        ? timer.phase === 'focus'
          ? '●'
          : '☕'
        : '⏸';
    document.title = `${icon} ${clockText(timer, now)} · ${phaseName(timer.phase)}`;
    return () => {
      document.title = original;
    };
  }, [timer, now, showTitle]);
}
