import { vi } from 'vitest';
import { RemCraftApp } from '../app';
import { MemoryAdapter } from '../persistence/memory';
import { FakeServer } from '../testing/fakeRemote';
import { INBOX_ID, selectProjects, selectTasks } from './tasks';
import { orderedItems, moveItem, groupTasks, sortTasks } from '@core/tasks/tasks';

/** A signed-in device on the fake server. */
async function device(server: FakeServer): Promise<RemCraftApp> {
  const app = await RemCraftApp.create({
    persistence: new MemoryAdapter(),
    backend: null,
    seed: false,
    remoteFactory: () => server.client(),
  });
  await app.handleUser({ id: 'user-1', email: null });
  await app.syncNow();
  return app;
}

describe('TaskService', () => {
  afterEach(() => vi.useRealTimers());

  it('quick add resolves projects, sections and labels and syncs', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 30, 9, 0));
    const server = new FakeServer();
    const a = await device(server);
    const b = await device(server);
    const uni = a.tasks.addProject('Uni · TIK24');
    const dbs = a.tasks.addSection(uni.id, 'Datenbanksysteme 2');
    const task = a.tasks.quickAdd(
      'Blatt 5 jeden Freitag p1 #Uni · TIK24 /Datenbanksysteme 2 @1-2h',
    )!;
    expect(task).toMatchObject({
      content: 'Blatt 5',
      projectId: uni.id,
      sectionId: dbs.id,
      priority: 1,
      labels: ['1-2h'],
      due: { date: '2026-12-04', rrule: 'FREQ=WEEKLY;BYDAY=FR' },
    });
    // Without a project it lands in the Inbox (stored on first use).
    const inbox = a.tasks.quickAdd('Milch kaufen morgen')!;
    expect(inbox.projectId).toBe(INBOX_ID);
    await a.syncNow();
    await b.syncNow();
    expect(selectTasks(b.store)).toHaveLength(2);
    expect(selectProjects(b.store).map((p) => p.name)).toEqual(['Inbox', 'Uni · TIK24']);
  });

  it('completing a recurring task moves it; a normal one is done with its subtasks', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 30, 9, 0));
    const app = await device(new FakeServer());
    const rec = app.tasks.quickAdd('Karten täglich')!;
    app.tasks.complete(rec.id);
    expect(app.store.getRecord('tasks', rec.id)!.due!.date).toBe('2026-12-01');
    const parent = app.tasks.add({ content: 'Projekt' });
    const child = app.tasks.add({ content: 'Teil', parentId: parent.id });
    app.tasks.complete(parent.id);
    expect(app.store.getRecord('tasks', child.id)!.completedAt).toBeDefined();
    app.tasks.uncomplete(parent.id);
    expect(app.store.getRecord('tasks', parent.id)!.completedAt).toBeUndefined();
    app.tasks.delete(parent.id);
    expect(app.store.getRecord('tasks', child.id)).toBeUndefined();
    expect([...app.store.all('taskEvents')].map((e) => e.type)).toContain('completed');
  });
});

describe('task views', () => {
  it('user order and visibility survive new default items', () => {
    const items = orderedItems(['inbox', 'today', 'upcoming', 'filters'], {
      order: ['today', 'inbox'],
      hidden: ['filters'],
    });
    expect(items).toEqual([
      { id: 'today', hidden: false },
      { id: 'inbox', hidden: false },
      { id: 'upcoming', hidden: false },
      { id: 'filters', hidden: true },
    ]);
    expect(moveItem(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
  });

  it('sorts by several keys and groups by date with an overdue group', () => {
    const base = { projectId: 'p', labels: [], createdAt: 0, updatedAt: 0 };
    const tasks = [
      {
        ...base,
        id: '1',
        content: 'a',
        order: 'a',
        priority: 4 as const,
        due: { date: '2026-12-02' },
      },
      {
        ...base,
        id: '2',
        content: 'b',
        order: 'b',
        priority: 1 as const,
        due: { date: '2026-12-02' },
      },
      {
        ...base,
        id: '3',
        content: 'c',
        order: 'c',
        priority: 2 as const,
        due: { date: '2026-11-20' },
      },
    ];
    const sorted = sortTasks(tasks, [
      { key: 'date', dir: 'asc' },
      { key: 'priority', dir: 'asc' },
    ]);
    expect(sorted.map((t) => t.id)).toEqual(['3', '2', '1']);
    expect(groupTasks(sorted, 'date', '2026-11-30').map((g) => g.key)).toEqual([
      'overdue',
      '2026-12-02',
    ]);
  });
});
