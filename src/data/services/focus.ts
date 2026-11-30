/**
 * Application service and selectors of the focus timer: the synced timer
 * record, finished sessions, categories and preferences.
 */
import {
  TIMER_ID,
  adjustTimer,
  advanceTimer,
  allRoutines,
  isDue,
  pauseTimer,
  resumeTimer,
  startTimer,
  startWaiting,
  stopTimer,
} from '@core/focus/focus';
import type { StartOptions } from '@core/focus/focus';
import { compareOrder, orderBetween } from '@core/model/ordering';
import type {
  FocusCategory,
  FocusRoutine,
  FocusSession,
  FocusSettings,
  FocusTimer,
} from '@core/model/types';
import { newId } from '@core/util/ids';
import { selectSettings } from '../selectors';
import type { Store } from '../store/store';

/** Focused time of one task. */
export interface TaskFocus {
  /** Counted focus seconds. */
  seconds: number;
  /** Number of focus sessions. */
  sessions: number;
  /** End of the last session. */
  last: number;
}

/** Focused time per task (focus phases only). */
export function selectFocusPerTask(store: Store): Map<string, TaskFocus> {
  return store.memo('focusPerTask', [store.collectionVersion('focusSessions')], () => {
    const out = new Map<string, TaskFocus>();
    for (const s of store.all('focusSessions')) {
      if (!s.taskId || s.phase !== 'focus') continue;
      const cur = out.get(s.taskId) ?? { seconds: 0, sessions: 0, last: 0 };
      out.set(s.taskId, {
        seconds: cur.seconds + s.seconds,
        sessions: cur.sessions + 1,
        last: Math.max(cur.last, s.end),
      });
    }
    return out;
  });
}

/** Colours offered for categories. */
export const FOCUS_COLORS = [
  '#7c83fd',
  '#39c6b3',
  '#ffb020',
  '#ff6b6b',
  '#4dabf7',
  '#b197fc',
  '#69db7c',
  '#f783ac',
  '#ffa94d',
  '#868e96',
];

/** Preferences with defaults filled in. */
export type ResolvedFocusSettings = Required<Omit<FocusSettings, 'defaultCategoryId'>> &
  Pick<FocusSettings, 'defaultCategoryId'>;

/** Default preferences. */
export const FOCUS_DEFAULTS: ResolvedFocusSettings = {
  routines: [],
  routineId: 'classic',
  dailyGoalMinutes: 120,
  sound: 'bell',
  volume: 0.7,
  autoStartBreaks: true,
  autoStartFocus: false,
  lightsDown: false,
  tabTitle: true,
  notify: true,
  defaultCategoryId: undefined,
};

/** Focus preferences with defaults. */
export function selectFocusSettings(store: Store): ResolvedFocusSettings {
  const own = selectSettings(store).focus;
  return store.memo('focusSettings', [store.collectionVersion('settings')], () => ({
    ...FOCUS_DEFAULTS,
    ...own,
  }));
}

/** The running timer, if any. */
export function selectTimer(store: Store): FocusTimer | undefined {
  return store.getRecord('focusTimers', TIMER_ID);
}

/** All sessions, newest first. */
export function selectFocusSessions(store: Store): FocusSession[] {
  return store.memo('focusSessions', [store.collectionVersion('focusSessions')], () =>
    [...store.all('focusSessions')].sort((a, b) => b.start - a.start),
  );
}

/**
 * Categories in their order.
 *
 * Args:
 *   store: The store.
 *   archived: Include archived categories.
 */
export function selectFocusCategories(store: Store, archived = false): FocusCategory[] {
  return store.memo(
    `focusCategories:${archived}`,
    [store.collectionVersion('focusCategories')],
    () =>
      [...store.all('focusCategories')].filter((c) => archived || !c.archived).sort(compareOrder),
  );
}

/** The selected routine (falls back to the classic one). */
export function selectRoutine(store: Store): FocusRoutine {
  const s = selectFocusSettings(store);
  const all = allRoutines(s.routines);
  return all.find((r) => r.id === s.routineId) ?? all[0]!;
}

/** Timer actions, sessions, categories and preferences. */
export class FocusService {
  constructor(private readonly store: Store) {}

  /** Current time. */
  private now(): number {
    return this.store.clock.now();
  }

  /** Writes (or removes) the timer and records a session. */
  private commit(timer: FocusTimer | null, session: FocusSession | null): void {
    this.store.transact(
      (tx) => {
        if (session) tx.put('focusSessions', session);
        if (timer) tx.put('focusTimers', timer);
        else if (selectTimer(this.store)) tx.delete('focusTimers', TIMER_ID);
      },
      { undoable: false },
    );
  }

  /** Preferences with defaults. */
  settings(): ResolvedFocusSettings {
    return selectFocusSettings(this.store);
  }

  /** Changes preferences. */
  updateSettings(patch: Partial<FocusSettings>): void {
    const current = selectSettings(this.store);
    this.store.transact(
      (tx) => void tx.put('settings', { ...current, focus: { ...current.focus, ...patch } }),
      { undoable: false },
    );
  }

  /**
   * Starts a new run (a running one is stopped and recorded first).
   *
   * Args:
   *   opts: Mode, category, linked Rem and note.
   *   routine: Routine to use (default: the selected one).
   */
  start(opts: StartOptions = {}, routine: FocusRoutine = selectRoutine(this.store)): void {
    const now = this.now();
    const old = selectTimer(this.store);
    const session = old ? stopTimer(old, now) : null;
    this.commit(
      startTimer(routine, now, {
        categoryId: opts.categoryId ?? this.settings().defaultCategoryId,
        ...opts,
      }),
      session,
    );
  }

  /** Pauses or resumes; starts a waiting phase. */
  toggle(): void {
    const timer = selectTimer(this.store);
    if (!timer) return this.start();
    const now = this.now();
    if (timer.waiting) return this.commit(startWaiting(timer, now), null);
    this.commit(
      timer.runningSince !== undefined ? pauseTimer(timer, now) : resumeTimer(timer, now),
      null,
    );
  }

  /** Adds or removes minutes of the current phase. */
  adjust(minutes: number): void {
    const timer = selectTimer(this.store);
    if (timer) this.commit(adjustTimer(timer, minutes, this.now()), null);
  }

  /** Skips to the next phase (the skipped one is recorded when ≥ 1 minute). */
  skip(): void {
    const timer = selectTimer(this.store);
    if (!timer) return;
    if (timer.waiting) return this.commit(startWaiting(timer, this.now()), null);
    const s = this.settings();
    const next = advanceTimer(timer, this.now(), {
      completed: false,
      autoStart: timer.phase === 'focus' ? s.autoStartBreaks : s.autoStartFocus,
    });
    this.commit(next.timer, next.session);
  }

  /** Stops the run; returns the recorded session (if any). */
  stop(): FocusSession | null {
    const timer = selectTimer(this.store);
    if (!timer) return null;
    const session = stopTimer(timer, this.now());
    this.commit(null, session);
    return session;
  }

  /**
   * Finishes the current phase if it ran out (called by the ticker on every
   * device; the session id makes double writes harmless).
   *
   * Returns:
   *   The finished session, or null when nothing was due.
   */
  tick(): FocusSession | null {
    const timer = selectTimer(this.store);
    const now = this.now();
    if (!timer || !isDue(timer, now)) return null;
    const s = this.settings();
    const next = advanceTimer(timer, now, {
      completed: true,
      autoStart: timer.phase === 'focus' ? s.autoStartBreaks : s.autoStartFocus,
    });
    this.commit(next.timer, next.session);
    return next.session;
  }

  /**
   * Focuses on a TaskCraft task: links the task (and its first linked Rem),
   * uses the task as the note and picks the focus category named like the
   * task's project, if there is one. A running timer is relinked instead of
   * restarted.
   *
   * Args:
   *   taskId: The task.
   */
  startTask(taskId: string): void {
    const task = this.store.getRecord('tasks', taskId);
    if (!task) return;
    const project = this.store.getRecord('taskProjects', task.projectId);
    const category = project
      ? selectFocusCategories(this.store).find(
          (c) => c.name.trim().toLowerCase() === project.name.trim().toLowerCase(),
        )
      : undefined;
    const link = {
      taskId,
      note: task.content,
      remId: task.links?.find((l) => l.remId)?.remId,
      ...(category ? { categoryId: category.id } : {}),
    };
    if (selectTimer(this.store)) this.updateTimer(link);
    else this.start(link);
  }

  /** Changes what the running timer is about. */
  updateTimer(patch: Partial<Pick<FocusTimer, 'categoryId' | 'remId' | 'taskId' | 'note'>>): void {
    const timer = selectTimer(this.store);
    if (timer) this.commit({ ...timer, ...patch, updatedAt: this.now() }, null);
  }

  /** Edits a finished session. */
  updateSession(id: string, patch: Partial<FocusSession>): void {
    this.store.transact((tx) => void tx.update('focusSessions', id, patch));
  }

  /** Deletes a session (undoable). */
  deleteSession(id: string): void {
    this.store.transact((tx) => void tx.delete('focusSessions', id));
  }

  /**
   * Records a session that was not timed (e.g. forgot to start the timer).
   *
   * Args:
   *   start: Start time.
   *   minutes: Length.
   *   fields: Category, note, linked Rem.
   */
  addSession(
    start: number,
    minutes: number,
    fields: Pick<FocusSession, 'categoryId' | 'note' | 'remId' | 'taskId'> = {},
  ): FocusSession {
    const seconds = Math.max(60, Math.round(minutes * 60));
    return this.store.transact((tx) =>
      tx.put('focusSessions', {
        id: `manual:${newId()}`,
        phase: 'focus',
        start,
        end: start + seconds * 1000,
        seconds,
        completed: true,
        ...fields,
        updatedAt: this.now(),
      }),
    );
  }

  /** Creates a category at the end of the list. */
  createCategory(name: string, color?: string): FocusCategory {
    const list = selectFocusCategories(this.store, true);
    const now = this.now();
    return this.store.transact((tx) =>
      tx.put('focusCategories', {
        id: newId(),
        name: name.trim(),
        color: color ?? FOCUS_COLORS[list.length % FOCUS_COLORS.length]!,
        order: orderBetween(list[list.length - 1]?.order ?? null, null),
        createdAt: now,
        updatedAt: now,
      }),
    );
  }

  /** Updates a category. */
  updateCategory(id: string, patch: Partial<FocusCategory>): void {
    this.store.transact((tx) => void tx.update('focusCategories', id, patch));
  }

  /** Saves an own routine (new or changed). */
  saveRoutine(routine: FocusRoutine): void {
    const own = this.settings().routines.filter((r) => r.id !== routine.id);
    this.updateSettings({ routines: [...own, routine], routineId: routine.id });
  }

  /** Deletes an own routine. */
  deleteRoutine(id: string): void {
    const s = this.settings();
    this.updateSettings({
      routines: s.routines.filter((r) => r.id !== id),
      routineId: s.routineId === id ? 'classic' : s.routineId,
    });
  }
}
