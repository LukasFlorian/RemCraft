/**
 * The day across the apps: study per course (from the real flashcard
 * queue), the daily card goal, focus minutes, habits and upcoming exams.
 * Used by the TaskCraft agenda (Today and Upcoming).
 */
import { computeDailyGoal } from '@core/stats/stats';
import type { DailyGoal } from '@core/stats/stats';
import type { DailyTask } from '@core/planning/daily';
import { dayKey } from '@core/habits/days';
import type { DayKey } from '@core/habits/days';
import { isDone as isHabitDone, doneInPeriod } from '@core/habits/habits';
import { periodStart } from '@core/habits/days';
import { completionsPerDay } from '@core/tasks/tasks';
import type { Exam, Habit, Timestamp } from '@core/model/types';
import {
  countsTowardsGoal,
  selectGlobalQueue,
  selectSettings,
  selectTodayLogs,
} from '../selectors';
import type { Store } from '../store/store';
import { forecastDailyPlans } from './integrations';
import { selectFocusSettings } from './focus';
import { selectFocusMinutesPerDay, selectHabitData, selectHabits } from './habits';

/** Minutes the study plan stays cached (the queue changes with every answer anyway). */
const STUDY_BUCKET_MS = 5 * 60_000;

/**
 * Study tasks of today, one per course, with cards and estimated minutes.
 *
 * Args:
 *   store: The store.
 *   now: Current time.
 */
export function selectStudyToday(store: Store, now: Timestamp): DailyTask[] {
  return store.memo(
    'studyToday',
    [
      store.collectionVersion('rems'),
      store.collectionVersion('cards'),
      store.collectionVersion('logs'),
      store.collectionVersion('exams'),
      store.collectionVersion('settings'),
      Math.floor(now / STUDY_BUCKET_MS),
    ],
    () => forecastDailyPlans(store, now, 1)[0]?.tasks ?? [],
  );
}

/** The daily card goal (same numbers as the flashcards home). */
export function selectCardGoal(store: Store, now: Timestamp): DailyGoal {
  const settings = selectSettings(store);
  const queue = selectGlobalQueue(store, now);
  const correct = selectTodayLogs(store, now).filter((l) => l.rating > 1).length;
  const forGoal = queue.filter((q) => countsTowardsGoal(q.bucket, settings.dailyGoalMode)).length;
  return computeDailyGoal(settings.dailyGoalMode, forGoal, correct, settings.dailyGoalNumber);
}

/** A habit on the agenda with its state today. */
export interface AgendaHabit {
  habit: Habit;
  /** Done today. */
  done: boolean;
  /** The goal of the current week/month is already reached (nothing to do today). */
  periodReached: boolean;
}

/**
 * Active build habits for today (quit habits need no action).
 *
 * Args:
 *   store: The store.
 *   today: Today's day key.
 */
export function selectHabitsToday(store: Store, today: DayKey): AgendaHabit[] {
  return selectHabits(store)
    .filter((h) => h.kind === 'build' && h.startDay <= today)
    .map((habit) => {
      const d = selectHabitData(store, habit, today);
      const done = isHabitDone(d, today);
      const period = habit.goal.period;
      const reached =
        period !== 'day' && doneInPeriod(d, periodStart(today, period), period) >= habit.goal.times;
      return { habit, done, periodReached: reached && !done };
    });
}

/** Summary numbers of a day. */
export interface DaySummary {
  focusMinutes: number;
  focusGoal: number;
  tasksDone: number;
  habitsDone: number;
  habitsTotal: number;
}

/**
 * Focus minutes, completed tasks and habits of today.
 *
 * Args:
 *   store: The store.
 *   today: Today's day key.
 */
export function selectDaySummary(store: Store, today: DayKey): DaySummary {
  const habits = selectHabitsToday(store, today).filter((h) => !h.periodReached || h.done);
  return {
    focusMinutes: selectFocusMinutesPerDay(store).get(today) ?? 0,
    focusGoal: selectFocusSettings(store).dailyGoalMinutes,
    tasksDone: store.memo(
      'tasksDoneToday',
      [store.collectionVersion('taskEvents'), today],
      () => completionsPerDay(store.all('taskEvents')).get(today) ?? 0,
    ),
    habitsDone: habits.filter((h) => h.done).length,
    habitsTotal: habits.length,
  };
}

/**
 * Exams from today up to `days` ahead, by local day.
 *
 * Args:
 *   store: The store.
 *   today: Today's day key.
 *   days: Days ahead.
 */
export function selectExamsAhead(store: Store, today: DayKey, days = 14): Map<DayKey, Exam[]> {
  return store.memo(`examsAhead:${today}:${days}`, [store.collectionVersion('exams')], () => {
    const out = new Map<DayKey, Exam[]>();
    const end = new Date(`${today}T00:00:00`);
    end.setDate(end.getDate() + days + 1);
    for (const e of store.all('exams')) {
      if (e.archived) continue;
      const day = dayKey(e.date);
      if (day < today || e.date >= end.getTime()) continue;
      out.set(day, [...(out.get(day) ?? []), e]);
    }
    return out;
  });
}
