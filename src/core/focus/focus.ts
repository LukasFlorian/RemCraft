/**
 * Focus timer logic (Pomodoro, after FocusKit): built-in routines, the
 * wall-clock timer state machine (start, pause, resume, ±5 minutes, skip,
 * stop, phase changes) and statistics over finished sessions (focus time,
 * sessions, daily average, streaks, goal days, categories).
 *
 * Everything is pure: the timer is a plain record (`FocusTimer`) that is
 * replaced on every change, and time always comes from the caller's `now`.
 */
import type {
  FocusPhase,
  FocusRoutine,
  FocusSession,
  FocusTimer,
  RemId,
  Timestamp,
} from '../model/types';
import { addDays, dayKey, dayRange } from '../habits/days';
import type { DayKey } from '../habits/days';
import { t } from '@core/i18n';

/** Id of the single timer record. */
export const TIMER_ID = 'current';

/** Minutes added or removed by one tap. */
export const ADJUST_MINUTES = 5;

/** Built-in routines (as in FocusKit and its web timers). */
export const BUILTIN_ROUTINES: readonly FocusRoutine[] = [
  { id: 'classic', name: t('Classic Pomodoro'), focus: 25, short: 5, long: 15, rounds: 4 },
  { id: 'deep', name: t('Deep Work'), focus: 50, short: 10, long: 30, rounds: 2 },
  { id: 'flow', name: t('Flow State'), focus: 45, short: 15, long: 30, rounds: 3 },
  { id: 'sprint', name: t('Quick Sprint'), focus: 15, short: 5, long: 10, rounds: 4 },
  { id: '52-17', name: t('52/17 rule'), focus: 52, short: 17, long: 17, rounds: 3 },
  { id: 'ultradian', name: t('90/20 Ultradian'), focus: 90, short: 20, long: 30, rounds: 2 },
];

/**
 * All routines: built-in ones followed by the user's own.
 *
 * Args:
 *   own: The user's routines.
 */
export function allRoutines(own: readonly FocusRoutine[] | undefined): FocusRoutine[] {
  return [...BUILTIN_ROUTINES, ...(own ?? [])];
}

/**
 * Length of a whole cycle in minutes: all focus blocks, the short breaks
 * between them and the long break at the end.
 *
 * Args:
 *   r: The routine.
 */
export function cycleMinutes(r: FocusRoutine): number {
  return r.rounds * r.focus + Math.max(0, r.rounds - 1) * r.short + r.long;
}

/**
 * Length of a phase of a routine in ms.
 *
 * Args:
 *   r: The routine.
 *   phase: The phase.
 */
export function phaseMs(r: FocusRoutine, phase: FocusPhase): number {
  return Math.max(1, r[phase]) * 60_000;
}

/** What a new timer is about. */
export interface StartOptions {
  mode?: FocusTimer['mode'];
  categoryId?: string;
  remId?: RemId;
  /** TaskCraft task being worked on. */
  taskId?: string;
  note?: string;
}

/**
 * A new, running timer at the first focus block of a routine.
 *
 * Args:
 *   routine: The routine.
 *   now: Current time.
 *   opts: Mode, category, linked Rem and note.
 */
export function startTimer(
  routine: FocusRoutine,
  now: Timestamp,
  opts: StartOptions = {},
): FocusTimer {
  return {
    id: TIMER_ID,
    runId: now.toString(36),
    mode: opts.mode ?? 'pomodoro',
    routine,
    phase: 'focus',
    round: 1,
    step: 0,
    durationMs: phaseMs(routine, 'focus'),
    phaseStart: now,
    runningSince: now,
    elapsedMs: 0,
    categoryId: opts.categoryId,
    remId: opts.remId,
    taskId: opts.taskId,
    note: opts.note,
    updatedAt: now,
  };
}

/**
 * Time counted in the current phase (pauses excluded).
 *
 * Args:
 *   timer: The timer.
 *   now: Current time.
 */
export function elapsedMs(timer: FocusTimer, now: Timestamp): number {
  return (
    timer.elapsedMs + (timer.runningSince !== undefined ? Math.max(0, now - timer.runningSince) : 0)
  );
}

/**
 * Time left in the current phase (never below 0; stopwatches count up and
 * have no end).
 *
 * Args:
 *   timer: The timer.
 *   now: Current time.
 */
export function remainingMs(timer: FocusTimer, now: Timestamp): number {
  if (timer.mode === 'stopwatch') return Infinity;
  return Math.max(0, timer.durationMs - elapsedMs(timer, now));
}

/** Share of the current phase that is over (0..1; 0 for stopwatches). */
export function progress(timer: FocusTimer, now: Timestamp): number {
  if (timer.mode === 'stopwatch') return 0;
  return Math.min(1, elapsedMs(timer, now) / Math.max(1, timer.durationMs));
}

/** Whether the timer counts right now. */
export function isRunning(timer: FocusTimer): boolean {
  return timer.runningSince !== undefined && !timer.waiting;
}

/** Whether the current phase has run out (and must be finished). */
export function isDue(timer: FocusTimer, now: Timestamp): boolean {
  return !timer.waiting && timer.mode === 'pomodoro' && remainingMs(timer, now) <= 0;
}

/** Pauses a running timer. */
export function pauseTimer(timer: FocusTimer, now: Timestamp): FocusTimer {
  if (timer.runningSince === undefined) return timer;
  return { ...timer, elapsedMs: elapsedMs(timer, now), runningSince: undefined, updatedAt: now };
}

/** Resumes a paused timer. */
export function resumeTimer(timer: FocusTimer, now: Timestamp): FocusTimer {
  if (timer.runningSince !== undefined) return timer;
  return { ...timer, runningSince: now, updatedAt: now };
}

/**
 * Adds or removes minutes of the current phase (a phase keeps at least one
 * minute left).
 *
 * Args:
 *   timer: The timer.
 *   minutes: Minutes to add (negative: remove).
 *   now: Current time.
 */
export function adjustTimer(timer: FocusTimer, minutes: number, now: Timestamp): FocusTimer {
  if (timer.mode === 'stopwatch' || timer.waiting) return timer;
  const min = elapsedMs(timer, now) + 60_000;
  const durationMs = Math.max(min, timer.durationMs + minutes * 60_000);
  return { ...timer, durationMs, updatedAt: now };
}

/** The phase that follows the current one. */
export function nextPhase(timer: FocusTimer): { phase: FocusPhase; round: number } | null {
  const r = timer.routine;
  if (timer.phase === 'focus') {
    return timer.round >= r.rounds
      ? { phase: 'long', round: timer.round }
      : { phase: 'short', round: timer.round };
  }
  if (timer.phase === 'short') return { phase: 'focus', round: timer.round + 1 };
  // After the long break the cycle is complete.
  return null;
}

/**
 * The session record of the current phase (ending now).
 *
 * Args:
 *   timer: The timer.
 *   now: Current time.
 *   completed: Whether the phase ran to its end.
 */
export function sessionOf(timer: FocusTimer, now: Timestamp, completed: boolean): FocusSession {
  const counted = completed && timer.mode === 'pomodoro' ? timer.durationMs : elapsedMs(timer, now);
  const end = completed && timer.mode === 'pomodoro' ? Math.min(now, endTime(timer, now)) : now;
  return {
    id: `${timer.runId}:${timer.step}`,
    phase: timer.phase,
    start: timer.phaseStart,
    end,
    seconds: Math.round(counted / 1000),
    completed,
    categoryId: timer.categoryId,
    remId: timer.remId,
    taskId: timer.taskId,
    note: timer.note?.trim() || undefined,
    routine: timer.mode === 'stopwatch' ? t('Stopwatch') : timer.routine.name,
    updatedAt: now,
  };
}

/**
 * Wall-clock time the current phase ends (running), or would end if resumed
 * now (paused). A phase that ran out while nobody looked ended in the past.
 */
export function endTime(timer: FocusTimer, now: Timestamp): Timestamp {
  const left = timer.durationMs - timer.elapsedMs;
  return timer.runningSince !== undefined ? timer.runningSince + left : now + Math.max(0, left);
}

/** Result of finishing or skipping a phase. */
export interface Advance {
  /** Session to record (none for very short skipped phases). */
  session: FocusSession | null;
  /** The next timer state; null when the run is over. */
  timer: FocusTimer | null;
}

/** Phases shorter than this are not recorded when skipped or stopped. */
export const MIN_RECORD_MS = 60_000;

/**
 * Finishes the current phase and moves on.
 *
 * Args:
 *   timer: The timer.
 *   now: Current time (the phase end, when it ran out).
 *   opts.completed: The phase ran to its end (false: skipped).
 *   opts.autoStart: Start the next phase right away; otherwise it waits.
 */
export function advanceTimer(
  timer: FocusTimer,
  now: Timestamp,
  opts: { completed: boolean; autoStart: boolean },
): Advance {
  const record = opts.completed || elapsedMs(timer, now) >= MIN_RECORD_MS;
  // A phase that ran out ends at its scheduled time, even if noticed later.
  const at = opts.completed ? Math.min(now, endTime(timer, now)) : now;
  const session = record ? sessionOf(timer, now, opts.completed) : null;
  const next = nextPhase(timer);
  if (!next || timer.mode === 'stopwatch') return { session, timer: null };
  return {
    session,
    timer: {
      ...timer,
      phase: next.phase,
      round: next.round,
      step: timer.step + 1,
      durationMs: phaseMs(timer.routine, next.phase),
      phaseStart: opts.autoStart ? at : now,
      runningSince: opts.autoStart ? at : undefined,
      elapsedMs: 0,
      waiting: !opts.autoStart || undefined,
      updatedAt: now,
    },
  };
}

/** Starts a phase that waits after the previous one ended. */
export function startWaiting(timer: FocusTimer, now: Timestamp): FocusTimer {
  return {
    ...timer,
    waiting: undefined,
    phaseStart: now,
    runningSince: now,
    elapsedMs: 0,
    updatedAt: now,
  };
}

/**
 * Stops the run; returns the session of the current phase when it is worth
 * recording.
 */
export function stopTimer(timer: FocusTimer, now: Timestamp): FocusSession | null {
  if (timer.waiting || elapsedMs(timer, now) < MIN_RECORD_MS) return null;
  return sessionOf(timer, now, false);
}

/**
 * "mm:ss" or "h:mm:ss" of a duration.
 *
 * Args:
 *   ms: Duration in ms.
 */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Short duration like "2h 10m", "45m" or "0m".
 *
 * Args:
 *   seconds: Duration in seconds.
 */
export function formatDuration(seconds: number): string {
  const m = Math.round(seconds / 60);
  const h = Math.floor(m / 60);
  if (!h) return `${m}m`;
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

/** Period of the statistics. */
export type FocusRange = 'week' | 'month' | 'year' | 'all';

/** Focus seconds per local day. */
export function secondsPerDay(sessions: Iterable<FocusSession>): Map<DayKey, number> {
  const out = new Map<DayKey, number>();
  for (const s of sessions) {
    if (s.phase !== 'focus') continue;
    const k = dayKey(s.start);
    out.set(k, (out.get(k) ?? 0) + s.seconds);
  }
  return out;
}

/**
 * First and last day of a statistics period containing `anchor`.
 *
 * Args:
 *   range: The period.
 *   anchor: A day in it.
 *   first: First day with data (start of "all").
 */
export function rangeBounds(range: FocusRange, anchor: DayKey, first: DayKey): [DayKey, DayKey] {
  const [y, m] = anchor.split('-').map(Number) as [number, number];
  if (range === 'week') {
    const d = new Date(y, m - 1, Number(anchor.slice(8)));
    const monday = addDays(anchor, -((d.getDay() + 6) % 7));
    return [monday, addDays(monday, 6)];
  }
  if (range === 'month') {
    const last = new Date(y, m, 0).getDate();
    const mm = String(m).padStart(2, '0');
    return [`${y}-${mm}-01`, `${y}-${mm}-${String(last).padStart(2, '0')}`];
  }
  if (range === 'year') return [`${y}-01-01`, `${y}-12-31`];
  return [first < anchor ? first : anchor, anchor];
}

/**
 * Moves a period anchor one period back or forward.
 *
 * Args:
 *   range: The period.
 *   anchor: Current anchor day.
 *   dir: -1 or +1.
 */
export function shiftAnchor(range: FocusRange, anchor: DayKey, dir: number): DayKey {
  const [y, m] = anchor.split('-').map(Number) as [number, number];
  if (range === 'week') return addDays(anchor, 7 * dir);
  if (range === 'month') {
    const d = new Date(y, m - 1 + dir, 1);
    return dayKey(d);
  }
  if (range === 'year') return `${y + dir}-01-01`;
  return anchor;
}

/** Statistics of a period. */
export interface FocusStats {
  from: DayKey;
  to: DayKey;
  /** Focus seconds in the period. */
  seconds: number;
  /** Finished focus blocks (full length) and all focus sessions. */
  completed: number;
  sessions: number;
  /** Average focus seconds per day (days up to today). */
  dailyAverage: number;
  /** Days that reached the daily goal (0 without a goal). */
  goalDays: number;
  /** Focus seconds per day of the period. */
  days: { day: DayKey; seconds: number }[];
  /** Focus seconds per category id ("" = none), largest first. */
  categories: { id: string; seconds: number }[];
  /** Focus seconds per hour of the day (0..23). */
  hours: number[];
}

/**
 * Statistics of a period.
 *
 * Args:
 *   sessions: All sessions.
 *   range: The period.
 *   anchor: A day in the period.
 *   today: Today (days after it do not count for averages).
 *   goalMinutes: Daily goal (0 = none).
 *   categoryId: Only sessions of this category (undefined = all).
 */
export function focusStats(
  sessions: readonly FocusSession[],
  range: FocusRange,
  anchor: DayKey,
  today: DayKey,
  goalMinutes = 0,
  categoryId?: string,
): FocusStats {
  const focus = sessions.filter(
    (s) => s.phase === 'focus' && (categoryId === undefined || (s.categoryId ?? '') === categoryId),
  );
  let first = today;
  for (const s of focus) {
    const k = dayKey(s.start);
    if (k < first) first = k;
  }
  const [from, to] = rangeBounds(range, anchor, first);
  const inRange = focus.filter((s) => {
    const k = dayKey(s.start);
    return k >= from && k <= to;
  });
  const perDay = secondsPerDay(inRange);
  const days = dayRange(from, to).map((day) => ({ day, seconds: perDay.get(day) ?? 0 }));
  const seconds = inRange.reduce((a, s) => a + s.seconds, 0);
  // Average over the days that already happened (from the first day with data for "all").
  const lastCounted = to < today ? to : today;
  const counted = lastCounted >= from ? dayRange(from, lastCounted).length : 0;
  const cats = new Map<string, number>();
  const hours = Array.from({ length: 24 }, () => 0);
  for (const s of inRange) {
    cats.set(s.categoryId ?? '', (cats.get(s.categoryId ?? '') ?? 0) + s.seconds);
    hours[new Date(s.start).getHours()]! += s.seconds;
  }
  return {
    from,
    to,
    seconds,
    completed: inRange.filter((s) => s.completed).length,
    sessions: inRange.length,
    dailyAverage: counted ? seconds / counted : 0,
    goalDays: goalMinutes > 0 ? days.filter((d) => d.seconds >= goalMinutes * 60).length : 0,
    days,
    categories: [...cats.entries()]
      .map(([id, secs]) => ({ id, seconds: secs }))
      .sort((a, b) => b.seconds - a.seconds),
    hours,
  };
}

/**
 * Current and longest streak: consecutive days with focus time (or, with a
 * goal, days that reached it). Today does not break the current streak
 * while it is still open.
 *
 * Args:
 *   perDay: Focus seconds per day.
 *   today: Today.
 *   goalMinutes: Daily goal (0 = any focus time counts).
 */
export function focusStreaks(
  perDay: ReadonlyMap<DayKey, number>,
  today: DayKey,
  goalMinutes = 0,
): { current: number; longest: number } {
  const need = goalMinutes > 0 ? goalMinutes * 60 : 1;
  const ok = (d: DayKey): boolean => (perDay.get(d) ?? 0) >= need;
  let current = 0;
  let day = ok(today) ? today : addDays(today, -1);
  while (ok(day)) {
    current++;
    day = addDays(day, -1);
  }
  let longest = 0;
  let run = 0;
  let prev: DayKey | null = null;
  for (const d of [...perDay.keys()].filter(ok).sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest: Math.max(longest, current) };
}
