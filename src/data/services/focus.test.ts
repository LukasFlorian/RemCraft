import { vi } from 'vitest';
import { RemCraftApp } from '../app';
import { MemoryAdapter } from '../persistence/memory';
import { FakeServer } from '../testing/fakeRemote';
import { selectFocusSessions, selectTimer } from './focus';
import { selectFocusMinutesPerDay } from './habits';
import { dayKey } from '@core/habits/days';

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

describe('FocusService', () => {
  afterEach(() => vi.useRealTimers());

  it('runs a block on one device, shows it on another and records it once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 30, 9, 0));
    const server = new FakeServer();
    const a = await device(server);
    const b = await device(server);
    const cat = a.focus.createCategory('DBS 2');
    a.focus.start({ categoryId: cat.id, note: 'Normalformen' });
    await a.syncNow();
    await b.syncNow();
    expect(selectTimer(b.store)?.note).toBe('Normalformen');

    vi.setSystemTime(new Date(2026, 10, 30, 9, 26));
    // Both devices notice the end; the session id is the same.
    expect(a.focus.tick()?.seconds).toBe(1500);
    expect(b.focus.tick()?.seconds).toBe(1500);
    await a.syncNow();
    await b.syncNow();
    await a.syncNow();
    expect(selectFocusSessions(a.store)).toHaveLength(1);
    expect(selectFocusSessions(b.store)[0]!.categoryId).toBe(cat.id);
    // Breaks start automatically by default.
    expect(selectTimer(a.store)?.phase).toBe('short');
    expect(selectFocusMinutesPerDay(a.store).get(dayKey(Date.now()))).toBe(25);

    a.focus.stop();
    expect(selectTimer(a.store)).toBeUndefined();
  });
});
