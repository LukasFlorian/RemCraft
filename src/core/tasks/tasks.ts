/**
 * Task logic shared by the app and the server (MCP, calendar sync): states,
 * completion of recurring tasks, sorting and grouping for views, and
 * user-configurable item lists (order and visibility).
 */
import type {
  OrderedItems,
  Task,
  TaskField,
  TaskGrouping,
  TaskPriority,
  TaskEvent,
  TaskSortKey,
  TaskViewConfig,
} from '../model/types';
import { addDays, dayKey } from '../habits/days';
import type { DayKey } from '../habits/days';
import { nextDue, parseRule } from './recurrence';

/** Colours of the priorities (index 0 = p1). */
export const PRIORITY_COLORS = ['#ef5a6f', '#f2a33a', '#4dabf7', 'var(--text-faint)'] as const;

/** Colour of a priority. */
export function priorityColor(p: TaskPriority): string {
  return PRIORITY_COLORS[p - 1]!;
}

/** Whether a task is done (recurring tasks never are). */
export function isDone(task: Task): boolean {
  return task.completedAt !== undefined && !task.due?.rrule;
}

/** Whether an open task is due before today. */
export function isOverdue(task: Task, today: DayKey): boolean {
  return !isDone(task) && task.due !== undefined && task.due.date < today;
}

/** Whether an open task is due today or earlier (the Today view). */
export function isDueByToday(task: Task, today: DayKey): boolean {
  return !isDone(task) && task.due !== undefined && task.due.date <= today;
}

/**
 * Changes of completing a task: a recurring task moves to its next date,
 * any other task is marked done.
 *
 * Args:
 *   task: The task.
 *   today: Completion day.
 *   now: Completion time.
 *
 * Returns:
 *   Patch for the task and the due date of the completed occurrence.
 */
export function completion(
  task: Task,
  today: DayKey,
  now: number,
): { patch: Partial<Task>; occurrence?: string } {
  const rule = task.due?.rrule ? parseRule(task.due.rrule) : null;
  if (task.due && rule) {
    const date = nextDue(rule, task.due.date, today, task.due.fromCompletion);
    return { patch: { due: { ...task.due, date }, completedAt: now }, occurrence: task.due.date };
  }
  return { patch: { completedAt: now }, occurrence: task.due?.date };
}

/** Default display options of the built-in views. */
export function defaultViewConfig(view: string): Required<Omit<TaskViewConfig, 'filter'>> {
  const base = {
    layout: 'list' as const,
    grouping: 'none' as TaskGrouping,
    sort: [{ key: 'manual' as TaskSortKey, dir: 'asc' as const }],
    showCompleted: false,
    density: 'comfortable' as const,
    fields: [
      'date',
      'duration',
      'deadline',
      'labels',
      'project',
      'description',
      'subtasks',
      'links',
    ] as TaskField[],
  };
  if (view === 'today')
    return {
      ...base,
      grouping: 'date',
      sort: [
        { key: 'date', dir: 'asc' },
        { key: 'priority', dir: 'asc' },
      ],
    };
  if (view === 'upcoming')
    return { ...base, grouping: 'date', sort: [{ key: 'date', dir: 'asc' }] };
  if (view.startsWith('project:'))
    return { ...base, grouping: 'section', fields: base.fields.filter((f) => f !== 'project') };
  return base;
}

/**
 * Display options of a view: the user's choices over the defaults.
 *
 * Args:
 *   view: View key.
 *   own: Stored options.
 */
export function viewConfig(
  view: string,
  own: TaskViewConfig | undefined,
): Required<Omit<TaskViewConfig, 'filter'>> & Pick<TaskViewConfig, 'filter'> {
  return { ...defaultViewConfig(view), ...own };
}

/** Sort key value of a task. */
function sortValue(task: Task, key: TaskSortKey): string | number {
  switch (key) {
    case 'date':
      return task.due ? `${task.due.date} ${task.due.time ?? '99:99'}` : '9999';
    case 'priority':
      return task.priority;
    case 'name':
      return task.content.toLowerCase();
    case 'project':
      return task.projectId;
    case 'deadline':
      return task.deadline ?? '9999';
    case 'added':
      return task.createdAt;
    case 'duration':
      return task.duration ?? Infinity;
    default:
      return task.order;
  }
}

/**
 * Sorts tasks by several keys.
 *
 * Args:
 *   tasks: Tasks.
 *   sort: Keys in order of importance.
 */
export function sortTasks(tasks: readonly Task[], sort: TaskViewConfig['sort']): Task[] {
  const keys = sort?.length ? sort : [{ key: 'manual' as TaskSortKey, dir: 'asc' as const }];
  return [...tasks].sort((a, b) => {
    for (const { key, dir } of keys) {
      const va = sortValue(a, key);
      const vb = sortValue(b, key);
      if (va < vb) return dir === 'asc' ? -1 : 1;
      if (va > vb) return dir === 'asc' ? 1 : -1;
    }
    return a.order < b.order ? -1 : a.order > b.order ? 1 : 0;
  });
}

/** A group of tasks in a view. */
export interface TaskGroup {
  /** Stable key ("p1", "2026-12-04", section id, …). */
  key: string;
  tasks: Task[];
}

/**
 * Groups tasks (keys only; the UI turns keys into titles).
 *
 * Args:
 *   tasks: Sorted tasks.
 *   grouping: Grouping.
 *   today: Today (date groups put everything overdue into "overdue").
 */
export function groupTasks(
  tasks: readonly Task[],
  grouping: TaskGrouping,
  today: DayKey,
): TaskGroup[] {
  if (grouping === 'none') return [{ key: '', tasks: [...tasks] }];
  const groups = new Map<string, Task[]>();
  const push = (key: string, t: Task): void => {
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(t);
  };
  for (const t of tasks) {
    switch (grouping) {
      case 'date':
        push(!t.due ? 'none' : t.due.date < today && !isDone(t) ? 'overdue' : t.due.date, t);
        break;
      case 'deadline':
        push(t.deadline ?? 'none', t);
        break;
      case 'priority':
        push(`p${t.priority}`, t);
        break;
      case 'project':
        push(t.projectId, t);
        break;
      case 'section':
        push(t.sectionId ?? '', t);
        break;
      case 'label':
        if (!t.labels.length) push('none', t);
        for (const l of t.labels) push(`@${l}`, t);
        break;
    }
  }
  const order = (k: string): string =>
    k === 'overdue' ? '0000' : k === 'none' ? '~~~~' : k === '' ? '' : k;
  const entries = [...groups.entries()];
  if (
    grouping === 'date' ||
    grouping === 'deadline' ||
    grouping === 'priority' ||
    grouping === 'label'
  )
    entries.sort((a, b) => (order(a[0]) < order(b[0]) ? -1 : 1));
  return entries.map(([key, list]) => ({ key, tasks: list }));
}

/**
 * Days of the Upcoming view starting today.
 *
 * Args:
 *   today: First day.
 *   count: Number of days.
 */
export function upcomingDays(today: DayKey, count: number): DayKey[] {
  return Array.from({ length: count }, (_, i) => addDays(today, i));
}

/**
 * Applies the user's order and visibility to a list of known items. Items
 * the user never ordered (e.g. added in an update) keep their default
 * position after the ordered ones.
 *
 * Args:
 *   defaults: Item ids in the default order.
 *   own: Stored order and hidden ids.
 *
 * Returns:
 *   All items in order with their visibility.
 */
export function orderedItems(
  defaults: readonly string[],
  own: OrderedItems | undefined,
): { id: string; hidden: boolean }[] {
  const known = new Set(defaults);
  const order = (own?.order ?? []).filter((id) => known.has(id));
  const rest = defaults.filter((id) => !order.includes(id));
  const hidden = new Set(own?.hidden ?? []);
  return [...order, ...rest].map((id) => ({ id, hidden: hidden.has(id) }));
}

/**
 * Moves an item within an ordered list.
 *
 * Args:
 *   ids: Current order.
 *   id: Item to move.
 *   beforeId: Item it goes in front of (null: to the end).
 */
export function moveItem(ids: readonly string[], id: string, beforeId: string | null): string[] {
  const rest = ids.filter((x) => x !== id);
  const at = beforeId === null ? rest.length : rest.indexOf(beforeId);
  rest.splice(at < 0 ? rest.length : at, 0, id);
  return rest;
}

/**
 * Completed tasks per local day, from the activity log: every completion
 * counts (each occurrence of a recurring task), a later "reopen" takes the
 * last completion of that task back.
 *
 * Args:
 *   events: Activity events (any order).
 *   projectId: Only count tasks of this project.
 */
export function completionsPerDay(
  events: Iterable<TaskEvent>,
  projectId?: string,
): Map<DayKey, number> {
  const sorted = [...events]
    .filter((e) => e.type === 'completed' || e.type === 'uncompleted')
    .sort((a, b) => a.at - b.at);
  // Days of the completions still standing, per task.
  // (null: a completion of another project, kept so "reopen" pops the right one).
  const open = new Map<string, (DayKey | null)[]>();
  for (const e of sorted) {
    const list = open.get(e.taskId) ?? [];
    if (e.type === 'completed')
      list.push(!projectId || e.projectId === projectId ? dayKey(e.at) : null);
    else list.pop();
    open.set(e.taskId, list);
  }
  const out = new Map<DayKey, number>();
  for (const days of open.values()) for (const d of days) if (d) out.set(d, (out.get(d) ?? 0) + 1);
  return out;
}
