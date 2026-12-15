/**
 * Tests of the bounded slide image cache: limited parallel renders, skipped
 * renders nobody needs any more, eviction of unused images only.
 */
import { describe, expect, it } from 'vitest';
import { SlideImageCache } from './slideImageCache';

/** A render that finishes when `done` is called. */
function deferred(url: string): {
  render: () => Promise<string>;
  done: () => void;
  started: () => boolean;
} {
  let resolve: (u: string) => void = () => undefined;
  let started = false;
  return {
    render: () => {
      started = true;
      return new Promise<string>((r) => (resolve = r));
    },
    done: () => resolve(url),
    started: () => started,
  };
}

/** Lets pending promise callbacks run. */
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('SlideImageCache', () => {
  it('runs at most `parallel` renders at a time', async () => {
    const cache = new SlideImageCache(10, 2, () => undefined);
    const jobs = [0, 1, 2, 3].map((i) => deferred(`u${i}`));
    jobs.forEach((j, i) => cache.acquire(`k${i}`, j.render));
    expect(jobs.map((j) => j.started())).toEqual([true, true, false, false]);
    jobs[0]!.done();
    await tick();
    expect(jobs[2]!.started()).toBe(true);
    expect(jobs[3]!.started()).toBe(false);
  });

  it('shares one render between users of the same image', async () => {
    const cache = new SlideImageCache(10, 2, () => undefined);
    let renders = 0;
    const render = (): Promise<string> => {
      renders++;
      return Promise.resolve('u');
    };
    const a = cache.acquire('k', render);
    const b = cache.acquire('k', render);
    expect(await a.url).toBe('u');
    expect(await b.url).toBe('u');
    expect(renders).toBe(1);
  });

  it('skips queued renders whose users are gone', async () => {
    const cache = new SlideImageCache(10, 1, () => undefined);
    const first = deferred('a');
    const second = deferred('b');
    cache.acquire('a', first.render);
    const b = cache.acquire('b', second.render);
    b.release();
    first.done();
    await expect(b.url).rejects.toThrow('cancelled');
    expect(second.started()).toBe(false);
    expect(cache.size).toBe(1);
  });

  it('evicts images nobody shows (only beyond the limit) and revokes them', async () => {
    const revoked: string[] = [];
    const cache = new SlideImageCache(2, 4, (u) => revoked.push(u));
    const handles = ['a', 'b', 'c'].map((k) => cache.acquire(k, () => Promise.resolve(`url-${k}`)));
    await Promise.all(handles.map((h) => h.url));
    // All in use: nothing is dropped although the limit is exceeded.
    expect(cache.size).toBe(3);
    handles[1]!.release();
    await tick();
    expect(cache.size).toBe(2);
    expect(revoked).toEqual(['url-b']);
    // Within the limit, released images stay cached.
    handles[0]!.release();
    await tick();
    expect(cache.size).toBe(2);
    expect(revoked).toEqual(['url-b']);
  });
});
