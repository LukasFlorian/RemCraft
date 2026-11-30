/**
 * TaskCraft service and selectors: tasks, projects (incl. the Inbox),
 * sections, labels and the activity log, plus the synced preferences.
 */
import { dayKey } from '@core/habits/days';
import { compareOrder, orderBetween } from '@core/model/ordering';
import type {
  Task,
  TaskEvent,
  TaskLabel,
  TaskProject,
  TaskSection,
  TaskSettings,
  TaskViewConfig,
} from '@core/model/types';
import { completion, isDone } from '@core/tasks/tasks';
import { parseQuickAdd } from '@core/tasks/quickadd';
import type { QuickTask } from '@core/tasks/quickadd';
import { newId } from '@core/util/ids';
import { selectSettings } from '../selectors';
import type { Store, Transaction } from '../store/store';

/** Id of the Inbox project. */
export const INBOX_ID = 'inbox';

/** Colours offered for projects and labels (Todoist-like palette). */
export const TASK_COLORS = [
  '#b8255f',
  '#db4035',
  '#ff9933',
  '#fad000',
  '#afb83b',
  '#7ecc49',
  '#299438',
  '#6accbc',
  '#158fad',
  '#14aaf5',
  '#96c3eb',
  '#4073ff',
  '#884dff',
  '#af38eb',
  '#eb96eb',
  '#e05194',
  '#ff8d85',
  '#808080',
  '#b8b8b8',
  '#ccac93',
];

/** TaskCraft preferences. */
export function selectTaskSettings(store: Store): TaskSettings {
  return selectSettings(store).tasks ?? {};
}

/** All tasks (memoised). */
export function selectTasks(store: Store): Task[] {
  return store.memo('tasks:all', [store.collectionVersion('tasks')], () => [...store.all('tasks')]);
}

/** Open tasks (not done). */
export function selectOpenTasks(store: Store): Task[] {
  return store.memo('tasks:open', [store.collectionVersion('tasks')], () =>
    selectTasks(store).filter((t) => !isDone(t)),
  );
}

/** Projects in order; the Inbox always exists (virtual until first stored). */
export function selectProjects(store: Store, archived = false): TaskProject[] {
  return store.memo(`taskProjects:${archived}`, [store.collectionVersion('taskProjects')], () => {
    const list = [...store.all('taskProjects')].filter((p) => Boolean(p.archived) === archived);
    if (!archived && !list.some((p) => p.id === INBOX_ID))
      list.push({
        id: INBOX_ID,
        name: 'Inbox',
        color: '#808080',
        inbox: true,
        order: '',
        createdAt: 0,
        updatedAt: 0,
      });
    return list.sort(compareOrder);
  });
}

/** Sections of a project in order. */
export function selectSections(store: Store, projectId: string): TaskSection[] {
  return store.memo(`taskSections:${projectId}`, [store.collectionVersion('taskSections')], () =>
    [...store.all('taskSections')]
      .filter((s) => s.projectId === projectId && !s.archived)
      .sort(compareOrder),
  );
}

/** Labels in order. */
export function selectLabels(store: Store): TaskLabel[] {
  return store.memo('taskLabels', [store.collectionVersion('taskLabels')], () =>
    [...store.all('taskLabels')].sort(compareOrder),
  );
}

/** Number of open tasks per project. */
export function selectProjectCounts(store: Store): Map<string, number> {
  return store.memo('taskProjectCounts', [store.collectionVersion('tasks')], () => {
    const counts = new Map<string, number>();
    for (const t of selectOpenTasks(store))
      counts.set(t.projectId, (counts.get(t.projectId) ?? 0) + 1);
    return counts;
  });
}

/** Fields of a new task. */
export type TaskInput = Partial<Omit<Task, 'id' | 'createdAt' | 'updatedAt'>> & { content: string };

/** Tasks, projects, sections, labels, preferences. */
export class TaskService {
  constructor(private readonly store: Store) {}

  /** Current time. */
  private now(): number {
    return this.store.clock.now();
  }

  /** Records an activity event inside a transaction. */
  private log(tx: Transaction, type: TaskEvent['type'], task: Task, dueDate?: string): void {
    const at = this.now();
    tx.put('taskEvents', {
      id: newId(),
      type,
      taskId: task.id,
      projectId: task.projectId,
      content: task.content,
      ...(dueDate ? { dueDate } : {}),
      at,
      updatedAt: at,
    });
  }

  /** Stores the Inbox project once (so it can be renamed/coloured like others). */
  private ensureInbox(tx: Transaction): void {
    if (!this.store.getRecord('taskProjects', INBOX_ID))
      tx.put('taskProjects', {
        id: INBOX_ID,
        name: 'Inbox',
        color: '#808080',
        inbox: true,
        order: '',
        createdAt: this.now(),
        updatedAt: this.now(),
      });
  }

  // --- tasks -------------------------------------------------------------

  /** Last order among siblings. */
  private lastOrder(projectId: string, sectionId?: string, parentId?: string): string | null {
    let last: string | null = null;
    for (const t of this.store.all('tasks'))
      if (
        t.projectId === projectId &&
        (t.sectionId ?? null) === (sectionId ?? null) &&
        (t.parentId ?? null) === (parentId ?? null) &&
        (last === null || t.order > last)
      )
        last = t.order;
    return last;
  }

  /**
   * Creates a task at the end of its section.
   *
   * Args:
   *   input: Fields (content required).
   */
  add(input: TaskInput): Task {
    const now = this.now();
    const projectId = input.projectId ?? INBOX_ID;
    return this.store.transact((tx) => {
      if (projectId === INBOX_ID) this.ensureInbox(tx);
      const task: Task = {
        priority: 4,
        labels: [],
        ...input,
        projectId,
        id: newId(),
        order:
          input.order ??
          orderBetween(this.lastOrder(projectId, input.sectionId, input.parentId), null),
        createdAt: now,
        updatedAt: now,
      };
      tx.put('tasks', task);
      this.log(tx, 'added', task);
      return task;
    });
  }

  /**
   * Creates a task from a quick add line: names are resolved to existing
   * projects, sections and labels (new labels are created).
   *
   * Args:
   *   line: The typed line.
   *   defaults: Fields used when the line does not set them (current project, date, …).
   *
   * Returns:
   *   The task, or null for an empty line.
   */
  quickAdd(line: string, defaults: Partial<TaskInput> = {}): Task | null {
    const parsed = this.parse(line);
    if (!parsed.content) return null;
    return this.add(this.fromParsed(parsed, defaults));
  }

  /** Parses a quick add line with the current names. */
  parse(line: string, smartDates = selectTaskSettings(this.store).quickAdd?.smartDates): QuickTask {
    const projects = selectProjects(this.store);
    const sections = [...this.store.all('taskSections')].filter((s) => !s.archived);
    return parseQuickAdd(line, {
      today: dayKey(this.now()),
      projects: projects.map((p) => p.name),
      sections: sections.map((s) => s.name),
      labels: selectLabels(this.store).map((l) => l.name),
      smartDates,
    });
  }

  /** Task fields of a parsed line (creates missing labels). */
  fromParsed(parsed: QuickTask, defaults: Partial<TaskInput> = {}): TaskInput {
    const projects = selectProjects(this.store);
    // Unknown #project names create the project (like @labels).
    const project = parsed.project
      ? (projects.find((p) => p.name.toLowerCase() === parsed.project!.toLowerCase()) ??
        this.addProject(parsed.project))
      : undefined;
    const projectId = project?.id ?? defaults.projectId ?? INBOX_ID;
    const section = parsed.section
      ? selectSections(this.store, projectId).find(
          (s) => s.name.toLowerCase() === parsed.section!.toLowerCase(),
        )
      : undefined;
    for (const name of parsed.labels) this.ensureLabel(name);
    return {
      ...defaults,
      content: parsed.content,
      projectId,
      sectionId: section?.id ?? (project ? undefined : defaults.sectionId),
      ...(parsed.priority ? { priority: parsed.priority } : {}),
      labels: [...new Set([...(defaults.labels ?? []), ...parsed.labels])],
      ...(parsed.due ? { due: parsed.due } : {}),
      ...(parsed.deadline ? { deadline: parsed.deadline } : {}),
      ...(parsed.duration ? { duration: parsed.duration } : {}),
    };
  }

  /** Changes fields of a task. */
  update(id: string, patch: Partial<Task>): void {
    const task = this.store.getRecord('tasks', id);
    if (!task) return;
    this.store.transact((tx) => {
      tx.update('tasks', id, patch);
      if (patch.projectId && patch.projectId !== task.projectId)
        this.log(tx, 'moved', { ...task, ...patch });
    });
  }

  /**
   * Completes a task (recurring: moves it to the next date). Open subtasks
   * of a non-recurring task are completed too.
   */
  complete(id: string): void {
    const task = this.store.getRecord('tasks', id);
    if (!task) return;
    const now = this.now();
    const { patch, occurrence } = completion(task, dayKey(now), now);
    this.store.transact((tx) => {
      tx.update('tasks', id, patch);
      this.log(tx, 'completed', task, occurrence);
      if (!task.due?.rrule)
        for (const sub of this.store.all('tasks'))
          if (sub.parentId === id && sub.completedAt === undefined)
            tx.update('tasks', sub.id, { completedAt: now });
    });
  }

  /** Reopens a completed task. */
  uncomplete(id: string): void {
    const task = this.store.getRecord('tasks', id);
    if (!task) return;
    this.store.transact((tx) => {
      tx.update('tasks', id, { completedAt: undefined });
      this.log(tx, 'uncompleted', task);
    });
  }

  /** Deletes a task with its subtasks (undoable). */
  delete(id: string): void {
    const task = this.store.getRecord('tasks', id);
    if (!task) return;
    const ids = new Set([id]);
    // Collect the whole subtree.
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of this.store.all('tasks'))
        if (t.parentId && ids.has(t.parentId) && !ids.has(t.id)) {
          ids.add(t.id);
          grew = true;
        }
    }
    this.store.transact((tx) => {
      for (const x of ids) tx.delete('tasks', x);
      this.log(tx, 'deleted', task);
    });
  }

  /**
   * Moves a task in front of another (same list) or to the end of a
   * project/section.
   *
   * Args:
   *   id: Task.
   *   target: Destination (project, section, parent) and the task it goes before.
   */
  move(
    id: string,
    target: { projectId: string; sectionId?: string; parentId?: string; beforeId?: string | null },
  ): void {
    const siblings = [...this.store.all('tasks')]
      .filter(
        (t) =>
          t.id !== id &&
          t.projectId === target.projectId &&
          (t.sectionId ?? null) === (target.sectionId ?? null) &&
          (t.parentId ?? null) === (target.parentId ?? null),
      )
      .sort(compareOrder);
    const at = target.beforeId
      ? siblings.findIndex((t) => t.id === target.beforeId)
      : siblings.length;
    const index = at < 0 ? siblings.length : at;
    const order = orderBetween(siblings[index - 1]?.order ?? null, siblings[index]?.order ?? null);
    this.update(id, {
      projectId: target.projectId,
      sectionId: target.sectionId,
      parentId: target.parentId,
      order,
    });
  }

  // --- projects, sections, labels ---------------------------------------------

  /** Creates a project at the end. */
  addProject(name: string, fields: Partial<TaskProject> = {}): TaskProject {
    const list = selectProjects(this.store);
    const now = this.now();
    return this.store.transact((tx) =>
      tx.put('taskProjects', {
        color: TASK_COLORS[(list.length * 7) % TASK_COLORS.length]!,
        ...fields,
        id: newId(),
        name: name.trim(),
        order: orderBetween(list[list.length - 1]?.order ?? null, null),
        createdAt: now,
        updatedAt: now,
      }),
    );
  }

  /** Changes a project (the Inbox is stored on first change). */
  updateProject(id: string, patch: Partial<TaskProject>): void {
    this.store.transact((tx) => {
      if (id === INBOX_ID) this.ensureInbox(tx);
      tx.update('taskProjects', id, patch);
    });
  }

  /** Deletes a project with its sections and tasks (undoable; not the Inbox). */
  deleteProject(id: string): void {
    if (id === INBOX_ID) return;
    this.store.transact((tx) => {
      for (const t of this.store.all('tasks')) if (t.projectId === id) tx.delete('tasks', t.id);
      for (const s of this.store.all('taskSections'))
        if (s.projectId === id) tx.delete('taskSections', s.id);
      tx.delete('taskProjects', id);
    });
  }

  /** Moves a project before another one (or to the end). */
  moveProject(id: string, beforeId: string | null): void {
    const list = selectProjects(this.store).filter((p) => p.id !== id && !p.inbox);
    const at = beforeId ? list.findIndex((p) => p.id === beforeId) : list.length;
    const index = at < 0 ? list.length : at;
    this.updateProject(id, {
      order: orderBetween(list[index - 1]?.order ?? null, list[index]?.order ?? null),
    });
  }

  /** Creates a section at the end of a project. */
  addSection(projectId: string, name: string): TaskSection {
    const list = selectSections(this.store, projectId);
    return this.store.transact((tx) =>
      tx.put('taskSections', {
        id: newId(),
        projectId,
        name: name.trim(),
        order: orderBetween(list[list.length - 1]?.order ?? null, null),
        updatedAt: this.now(),
      }),
    );
  }

  /** Changes a section. */
  updateSection(id: string, patch: Partial<TaskSection>): void {
    this.store.transact((tx) => void tx.update('taskSections', id, patch));
  }

  /** Deletes a section; its tasks move to the project without section. */
  deleteSection(id: string): void {
    this.store.transact((tx) => {
      for (const t of this.store.all('tasks'))
        if (t.sectionId === id) tx.update('tasks', t.id, { sectionId: undefined });
      tx.delete('taskSections', id);
    });
  }

  /** The label with a name, created when missing. */
  ensureLabel(name: string): TaskLabel {
    const existing = selectLabels(this.store).find(
      (l) => l.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) return existing;
    const list = selectLabels(this.store);
    return this.store.transact((tx) =>
      tx.put('taskLabels', {
        id: newId(),
        name,
        color: TASK_COLORS[(list.length * 5 + 3) % TASK_COLORS.length]!,
        order: orderBetween(list[list.length - 1]?.order ?? null, null),
        updatedAt: this.now(),
      }),
    );
  }

  // --- preferences ---------------------------------------------------------

  /** Changes TaskCraft preferences. */
  updateSettings(patch: Partial<TaskSettings>): void {
    const current = selectSettings(this.store);
    this.store.transact(
      (tx) => void tx.put('settings', { ...current, tasks: { ...current.tasks, ...patch } }),
      { undoable: false },
    );
  }

  /** Changes the display options of one view (null: back to the defaults). */
  updateView(view: string, patch: Partial<TaskViewConfig> | null): void {
    const views = { ...selectTaskSettings(this.store).views };
    if (patch === null) delete views[view];
    else views[view] = { ...views[view], ...patch };
    this.updateSettings({ views });
  }
}
