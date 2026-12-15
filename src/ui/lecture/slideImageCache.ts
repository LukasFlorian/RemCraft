/**
 * Memory-bounded cache of rendered slide images.
 *
 * Large decks (hundreds of slides) used to crash mobile browsers: every
 * thumbnail was rendered at once and every image was kept forever. This
 * cache
 *
 * - runs at most {@link MAX_PARALLEL} renders at a time (each render holds a
 *   full-size canvas until it is encoded),
 * - counts the users of every image and, once more than `limit` images are
 *   cached, drops the least recently used images nobody shows any more
 *   (revoking their object URLs).
 */

/** Renders running at the same time. */
export const MAX_PARALLEL = 2;

/** Images kept although nobody shows them (beyond those in use). */
export const DEFAULT_LIMIT = 48;

/** A cached image. */
interface Entry {
  job: Promise<string>;
  /** Mounted views showing it. */
  users: number;
}

/** Bounded, reference-counted image cache with a render queue. */
export class SlideImageCache {
  private readonly entries = new Map<string, Entry>();
  private readonly queue: (() => void)[] = [];
  private running = 0;

  /**
   * Args:
   *   limit: Maximum number of cached images (images in use are never dropped).
   *   parallel: Maximum number of renders at the same time.
   *   revoke: Releases an image URL (default: `URL.revokeObjectURL` for `blob:` URLs).
   */
  constructor(
    private readonly limit: number = DEFAULT_LIMIT,
    private readonly parallel: number = MAX_PARALLEL,
    private readonly revoke: (url: string) => void = (url) => {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    },
  ) {}

  /** Number of cached images. */
  get size(): number {
    return this.entries.size;
  }

  /**
   * Gets (or starts rendering) an image and registers one user of it.
   *
   * Args:
   *   key: Identity of the image (source, page, box, width).
   *   render: Produces the image URL; queued behind other renders.
   *
   * Returns:
   *   The image URL and a function that unregisters the user again.
   */
  acquire(
    key: string,
    render: () => Promise<string>,
  ): { url: Promise<string>; release: () => void } {
    let entry = this.entries.get(key);
    if (entry) {
      // Most recently used: move to the end of the map.
      this.entries.delete(key);
      this.entries.set(key, entry);
      entry.users++;
    } else {
      // Registered as used before scheduling (a free slot runs it at once).
      const created: Entry = { job: Promise.resolve(''), users: 1 };
      // Renders nobody waits for any more (scrolled past) are skipped.
      const job = this.schedule(render, () => created.users > 0);
      created.job = job;
      entry = created;
      job.catch(() => {
        if (this.entries.get(key) === created) this.entries.delete(key);
      });
      this.entries.set(key, entry);
    }
    const held = entry;
    let released = false;
    return {
      url: entry.job,
      release: () => {
        if (released) return;
        released = true;
        held.users--;
        this.evict();
      },
    };
  }

  /**
   * Runs `render` once fewer than `parallel` renders are running.
   *
   * Args:
   *   render: The render.
   *   wanted: Checked when the render's turn comes; `false` cancels it.
   */
  private schedule(render: () => Promise<string>, wanted: () => boolean): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const run = (): void => {
        if (!wanted()) {
          reject(new Error('cancelled'));
          this.queue.shift()?.();
          return;
        }
        this.running++;
        render()
          .then(resolve, reject)
          .finally(() => {
            this.running--;
            this.queue.shift()?.();
          });
      };
      if (this.running < this.parallel) run();
      else this.queue.push(run);
    });
  }

  /** Drops unused images, oldest first, while the cache is over its limit. */
  private evict(): void {
    if (this.entries.size <= this.limit) return;
    for (const [key, entry] of this.entries) {
      if (this.entries.size <= this.limit) break;
      if (entry.users > 0) continue;
      this.entries.delete(key);
      void entry.job.then(this.revoke, () => undefined);
    }
  }
}
