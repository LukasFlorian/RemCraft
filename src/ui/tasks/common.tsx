/**
 * Shared pieces of the TaskCraft UI: date labels, the quick-add event,
 * priority names, and a small hook for "today".
 */
import type { ReactNode } from 'react';
import { addDays, daysBetween, dayDate } from '@core/habits/days';
import type { DayKey } from '@core/habits/days';
import type { TaskDue, TaskLink, TaskPriority, TaskSettings } from '@core/model/types';
import { locale, t } from '@core/i18n';

/** Event that opens the quick add dialog. */
const QUICK_ADD_EVENT = 'remcraft:quickadd';

/** Defaults handed to the quick add dialog (current project, day, …). */
export interface QuickAddDefaults {
  projectId?: string;
  sectionId?: string;
  parentId?: string;
  /** Date phrase put into the input, e.g. "today". */
  date?: DayKey;
  /** Text put into the input (e.g. "Add as task" from a Rem). */
  content?: string;
  /** Links of the new task (document, exam). */
  links?: TaskLink[];
}

/**
 * Opens the quick add dialog.
 *
 * Args:
 *   defaults: Fields of the new task.
 */
export function openQuickAdd(defaults: QuickAddDefaults = {}): void {
  window.dispatchEvent(new CustomEvent(QUICK_ADD_EVENT, { detail: defaults }));
}

/** Subscribes to quick add requests. */
export function onQuickAdd(listener: (d: QuickAddDefaults) => void): () => void {
  const handler = (e: Event): void => listener((e as CustomEvent<QuickAddDefaults>).detail ?? {});
  window.addEventListener(QUICK_ADD_EVENT, handler);
  return () => window.removeEventListener(QUICK_ADD_EVENT, handler);
}

/**
 * Short label of a day relative to today ("Today", "Tomorrow", "Friday",
 * "4 Dec", "4 Dec 2027").
 */
export function dayLabel(day: DayKey, today: DayKey): string {
  const diff = daysBetween(today, day);
  if (diff === 0) return t('Today');
  if (diff === 1) return t('Tomorrow');
  if (diff === -1) return t('Yesterday');
  const date = dayDate(day);
  if (diff > 1 && diff < 7) return date.toLocaleDateString(locale(), { weekday: 'long' });
  return date.toLocaleDateString(locale(), {
    day: 'numeric',
    month: 'short',
    ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
  });
}

/** Long heading of a day ("Fri 4 Dec · Tomorrow"). */
export function dayHeading(day: DayKey, today: DayKey): string {
  const date = dayDate(day).toLocaleDateString(locale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const diff = daysBetween(today, day);
  return diff === 0 ? `${date} · ${t('Today')}` : diff === 1 ? `${date} · ${t('Tomorrow')}` : date;
}

/** Colour class of a due date: overdue, today, tomorrow, this week, later. */
export function dueClass(due: TaskDue, today: DayKey): string {
  if (due.date < today) return 'overdue';
  if (due.date === today) return 'today';
  if (due.date === addDays(today, 1)) return 'tomorrow';
  if (daysBetween(today, due.date) < 7) return 'week';
  return '';
}

/** Default names of the priorities. */
export function priorityName(p: TaskPriority, settings?: TaskSettings): string {
  const own = settings?.priorityNames?.[p - 1];
  return own || t('Priority {n}', { n: p });
}

/** "45 min", "1 h 30 min". */
export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return t('{n} min', { n: m });
  return m ? t('{h} h {m} min', { h, m }) : t('{n} h', { n: h });
}

/** Coloured dot of a project. */
export function ProjectDot({ color, size = 9 }: { color: string; size?: number }): ReactNode {
  return (
    <span
      className="task-dot"
      style={{ background: color, width: size, height: size }}
      aria-hidden
    />
  );
}
