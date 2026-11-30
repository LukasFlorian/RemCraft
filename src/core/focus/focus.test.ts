import { describe, expect, it } from 'vitest';
import type { FocusSession } from '../model/types';
import {
  BUILTIN_ROUTINES,
  adjustTimer,
  advanceTimer,
  cycleMinutes,
  elapsedMs,
  focusStats,
  focusStreaks,
  formatClock,
  formatDuration,
  isDue,
  pauseTimer,
  rangeBounds,
  remainingMs,
  resumeTimer,
  secondsPerDay,
  startTimer,
  startWaiting,
  stopTimer,
} from './focus';

const classic = BUILTIN_ROUTINES[0]!;
const MIN = 60_000;
/** A local timestamp. */
const at = (day: string, h = 10, m = 0): number => {
  const [y, mo, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, mo - 1, d, h, m).getTime();
};

describe('focus timer', () => {
  it('cycle of the classic routine is 2h 10m', () => {
    expect(cycleMinutes(classic)).toBe(130);
  });

  it('counts wall-clock time and excludes pauses', () => {
    let tm = startTimer(classic, 0);
    expect(remainingMs(tm, 10 * MIN)).toBe(15 * MIN);
    tm = pauseTimer(tm, 10 * MIN);
    expect(elapsedMs(tm, 30 * MIN)).toBe(10 * MIN);
    tm = resumeTimer(tm, 30 * MIN);
    expect(remainingMs(tm, 35 * MIN)).toBe(10 * MIN);
    expect(isDue(tm, 45 * MIN)).toBe(true);
  });

  it('±5 minutes keeps at least one minute left', () => {
    let tm = startTimer(classic, 0);
    tm = adjustTimer(tm, 5, 0);
    expect(tm.durationMs).toBe(30 * MIN);
    tm = adjustTimer(tm, -5, 28 * MIN);
    tm = adjustTimer(tm, -5, 28 * MIN);
    expect(remainingMs(tm, 28 * MIN)).toBe(MIN);
  });

  it('walks through focus, short breaks and the long break', () => {
    let tm = startTimer(classic, 0);
    const phases: string[] = [];
    let now = 0;
    for (let i = 0; i < 20; i++) {
      phases.push(`${tm.phase}${tm.round}`);
      now += tm.durationMs;
      const step = advanceTimer(tm, now, { completed: true, autoStart: true });
      expect(step.session?.seconds).toBe(Math.round(tm.durationMs / 1000));
      if (!step.timer) break;
      tm = step.timer;
    }
    expect(phases).toEqual([
      'focus1',
      'short1',
      'focus2',
      'short2',
      'focus3',
      'short3',
      'focus4',
      'long4',
    ]);
  });

  it('records a phase that ran out at its scheduled end, even if noticed late', () => {
    const tm = startTimer(classic, 0);
    const step = advanceTimer(tm, 40 * MIN, { completed: true, autoStart: true });
    expect(step.session?.end).toBe(25 * MIN);
    expect(step.timer?.phaseStart).toBe(25 * MIN);
    expect(remainingMs(step.timer!, 30 * MIN)).toBe(0);
  });

  it('waits for the next phase without auto start', () => {
    const tm = startTimer(classic, 0);
    const step = advanceTimer(tm, 25 * MIN, { completed: true, autoStart: false });
    expect(step.timer?.waiting).toBe(true);
    expect(step.timer?.phase).toBe('short');
    const running = startWaiting(step.timer!, 30 * MIN);
    expect(remainingMs(running, 31 * MIN)).toBe(4 * MIN);
  });

  it('skipped or stopped phases under a minute are not recorded', () => {
    const tm = startTimer(classic, 0);
    expect(advanceTimer(tm, 30_000, { completed: false, autoStart: true }).session).toBeNull();
    expect(stopTimer(tm, 30_000)).toBeNull();
    const s = stopTimer(tm, 10 * MIN)!;
    expect(s.completed).toBe(false);
    expect(s.seconds).toBe(600);
    expect(s.id).toBe(`${tm.runId}:0`);
  });

  it('stopwatch counts up and ends with stop', () => {
    const tm = startTimer(classic, 0, { mode: 'stopwatch' });
    expect(isDue(tm, 500 * MIN)).toBe(false);
    expect(stopTimer(tm, 70 * MIN)?.seconds).toBe(4200);
  });

  it('formats clocks and durations', () => {
    expect(formatClock(25 * MIN)).toBe('25:00');
    expect(formatClock(90 * MIN + 1000)).toBe('1:30:01');
    expect(formatDuration(130 * 60)).toBe('2h 10m');
    expect(formatDuration(45 * 60)).toBe('45m');
  });
});

describe('focus statistics', () => {
  /** A focus session. */
  const s = (day: string, minutes: number, extra: Partial<FocusSession> = {}): FocusSession => ({
    id: `${day}-${minutes}-${Math.random()}`,
    phase: 'focus',
    start: at(day),
    end: at(day) + minutes * MIN,
    seconds: minutes * 60,
    completed: true,
    updatedAt: 0,
    ...extra,
  });

  it('week bounds start on Monday', () => {
    expect(rangeBounds('week', '2026-11-26', '2026-01-01')).toEqual(['2026-11-23', '2026-11-29']);
    expect(rangeBounds('month', '2026-02-10', '2026-01-01')).toEqual(['2026-02-01', '2026-02-28']);
  });

  it('sums a week, averages over past days and counts goal days', () => {
    const sessions = [
      s('2026-11-23', 50),
      s('2026-11-23', 25, { categoryId: 'a' }),
      s('2026-11-24', 25, { categoryId: 'a', completed: false }),
      s('2026-11-25', 5, { phase: 'short' }),
      s('2026-11-16', 25),
    ];
    const st = focusStats(sessions, 'week', '2026-11-25', '2026-11-25', 60);
    expect(st.seconds).toBe(100 * 60);
    expect(st.sessions).toBe(3);
    expect(st.completed).toBe(2);
    expect(st.dailyAverage).toBeCloseTo((100 * 60) / 3);
    expect(st.goalDays).toBe(1);
    expect(st.categories[0]).toEqual({ id: '', seconds: 50 * 60 });
    expect(st.days).toHaveLength(7);
    expect(focusStats(sessions, 'week', '2026-11-25', '2026-11-25', 0, 'a').seconds).toBe(50 * 60);
  });

  it('streaks: today does not break the current one', () => {
    const per = secondsPerDay([
      s('2026-11-20', 30),
      s('2026-11-21', 30),
      s('2026-11-22', 30),
      s('2026-11-10', 30),
    ]);
    expect(focusStreaks(per, '2026-11-23')).toEqual({ current: 3, longest: 3 });
    expect(focusStreaks(per, '2026-11-24')).toEqual({ current: 0, longest: 3 });
    expect(focusStreaks(per, '2026-11-23', 45)).toEqual({ current: 0, longest: 0 });
  });
});
