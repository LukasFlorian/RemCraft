/**
 * Integration of TaskCraft, focus timer and habits: task-linked focus
 * sessions, task habits, focus habits per category.
 */
import { RemCraftApp } from '../app';
import { MemoryAdapter } from '../persistence/memory';
import { completionsPerDay } from '@core/tasks/tasks';
import { dayKey } from '@core/habits/days';
import { dayValue, isDone } from '@core/habits/habits';
import { defaultHabit, selectHabitData } from './habits';
import { selectFocusPerTask, selectTimer } from './focus';

/** A local app without sync. */
async function local(): Promise<RemCraftApp> {
  return RemCraftApp.create({ persistence: new MemoryAdapter(), backend: null, seed: false });
}

describe('completionsPerDay', () => {
  const ev = (type: 'completed' | 'uncompleted', taskId: string, at: number, projectId = 'p') => ({
    id: `${type}${taskId}${at}`,
    type,
    taskId,
    projectId,
    content: taskId,
    at,
    updatedAt: at,
  });
  const day1 = new Date(2026, 10, 2, 10).getTime();
  const day2 = new Date(2026, 10, 3, 10).getTime();

  it('counts every completion and takes reopened ones back', () => {
    const m = completionsPerDay([
      ev('completed', 'a', day1),
      ev('completed', 'b', day1 + 1),
      ev('uncompleted', 'b', day1 + 2),
      ev('completed', 'r', day1 + 3),
      ev('completed', 'r', day2),
    ]);
    expect(m.get(dayKey(day1))).toBe(2);
    expect(m.get(dayKey(day2))).toBe(1);
  });

  it('filters by project', () => {
    const m = completionsPerDay(
      [ev('completed', 'a', day1, 'x'), ev('completed', 'b', day1, 'y')],
      'x',
    );
    expect(m.get(dayKey(day1))).toBe(1);
  });
});

describe('focus on tasks', () => {
  it('links the task, picks the category of the project and credits the time', async () => {
    const app = await local();
    const project = app.tasks.addProject('Uni');
    const cat = app.focus.createCategory('uni');
    const task = app.tasks.add({ content: 'Sheet 5', projectId: project.id });
    app.focus.startTask(task.id);
    const timer = selectTimer(app.store)!;
    expect(timer.taskId).toBe(task.id);
    expect(timer.note).toBe('Sheet 5');
    expect(timer.categoryId).toBe(cat.id);
    app.focus.addSession(Date.now() - 3_600_000, 25, { taskId: task.id });
    expect(selectFocusPerTask(app.store).get(task.id)?.seconds).toBe(25 * 60);
  });

  it('relinks a running timer instead of restarting it', async () => {
    const app = await local();
    app.focus.start({ note: 'x' });
    const runId = selectTimer(app.store)!.runId;
    const task = app.tasks.add({ content: 'Read paper' });
    app.focus.startTask(task.id);
    expect(selectTimer(app.store)!.runId).toBe(runId);
    expect(selectTimer(app.store)!.taskId).toBe(task.id);
  });
});

describe('habits from tasks and focus categories', () => {
  it('counts completed tasks of a project', async () => {
    const app = await local();
    const today = dayKey(Date.now());
    const p = app.tasks.addProject('Sport');
    const habit = app.habits.create({
      ...defaultHabit(today),
      name: 'Three tasks',
      tracking: 'tasks',
      target: 2,
      taskProjectId: p.id,
    });
    const a = app.tasks.add({ content: 'a', projectId: p.id });
    const b = app.tasks.add({ content: 'b', projectId: p.id });
    const c = app.tasks.add({ content: 'c' });
    app.tasks.complete(a.id);
    app.tasks.complete(c.id);
    let d = selectHabitData(app.store, app.store.getRecord('habits', habit.id)!, today);
    expect(dayValue(d, today)).toBe(1);
    app.tasks.complete(b.id);
    d = selectHabitData(app.store, app.store.getRecord('habits', habit.id)!, today);
    expect(isDone(d, today)).toBe(true);
    app.tasks.uncomplete(b.id);
    d = selectHabitData(app.store, app.store.getRecord('habits', habit.id)!, today);
    expect(isDone(d, today)).toBe(false);
  });

  it('counts focus minutes of one category only', async () => {
    const app = await local();
    const today = dayKey(Date.now());
    const math = app.focus.createCategory('Math');
    const habit = app.habits.create({
      ...defaultHabit(today),
      name: 'Math',
      tracking: 'focus',
      target: 30,
      focusCategoryId: math.id,
    });
    const start = new Date();
    start.setHours(0, 5, 0, 0);
    app.focus.addSession(start.getTime(), 20, { categoryId: math.id });
    app.focus.addSession(start.getTime() + 3_600_000, 40, {});
    const d = selectHabitData(app.store, app.store.getRecord('habits', habit.id)!, today);
    expect(dayValue(d, today)).toBe(20);
  });
});
