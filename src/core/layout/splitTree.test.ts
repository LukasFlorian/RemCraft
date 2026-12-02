import { describe, expect, it } from 'vitest';
import {
  dropOnEdge,
  dropOnLeaf,
  group,
  leaf,
  leaves,
  normalize,
  removeLeaf,
  resize,
  sanitize,
} from './splitTree';
import type { SplitNode } from './splitTree';

/** Structure without sizes, for comparisons. */
function shape(n: SplitNode | null): unknown {
  if (!n) return null;
  return n.type === 'leaf' ? n.id : { [n.dir]: n.children.map(shape) };
}

/** Deterministic pseudo random numbers. */
function rng(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
}

/** A random normalized tree over the given ids. */
function randomTree(ids: string[], rand: () => number, dir: 'row' | 'col' = 'row'): SplitNode {
  if (ids.length === 1) return leaf(ids[0]!);
  const parts: string[][] = [];
  let rest = [...ids];
  while (rest.length) {
    const take = 1 + Math.floor(rand() * Math.min(rest.length, 3));
    parts.push(rest.slice(0, take));
    rest = rest.slice(take);
  }
  if (parts.length === 1) return randomTree(ids, rand, dir);
  const other = dir === 'row' ? 'col' : 'row';
  return group(
    dir,
    parts.map((p) => randomTree(p, rand, other)),
  );
}

/**
 * Builds `target` from `start` using only drag & drop onto panes: first the
 * first widget of each child of a group, side by side, then each child.
 */
function rebuild(start: SplitNode, target: SplitNode): SplitNode {
  let tree: SplitNode | null = start;
  const expand = (n: SplitNode): void => {
    if (n.type === 'leaf') return;
    const side = n.dir === 'row' ? 'right' : 'bottom';
    for (let i = 1; i < n.children.length; i++)
      tree = dropOnLeaf(tree, leaves(n.children[i]!)[0]!, leaves(n.children[i - 1]!)[0]!, side);
    n.children.forEach(expand);
  };
  expand(target);
  return tree!;
}

describe('split layout', () => {
  const base = group(
    'row',
    [leaf('a'), group('col', [leaf('b'), leaf('c')]), leaf('d')],
    [0.2, 0.5, 0.3],
  );

  it('splits a pane at each side', () => {
    expect(shape(dropOnLeaf(base, 'd', 'b', 'top'))).toEqual({
      row: ['a', { col: ['d', 'b', 'c'] }],
    });
    expect(shape(dropOnLeaf(base, 'd', 'b', 'right'))).toEqual({
      row: ['a', { col: [{ row: ['b', 'd'] }, 'c'] }],
    });
    expect(shape(dropOnLeaf(base, 'a', 'd', 'left'))).toEqual({
      row: [{ col: ['b', 'c'] }, 'a', 'd'],
    });
  });

  it('swaps on the centre and wraps the board at its edges', () => {
    expect(leaves(dropOnLeaf(base, 'a', 'c', 'center'))).toEqual(['c', 'b', 'a', 'd']);
    expect(shape(dropOnEdge(base, 'b', 'bottom'))).toEqual({
      col: [{ row: ['a', 'c', 'd'] }, 'b'],
    });
  });

  it('removes panes and gives their space to the neighbours', () => {
    const t = removeLeaf(base, 'c')!;
    expect(shape(t)).toEqual({ row: ['a', 'b', 'd'] });
    expect((t as { sizes: number[] }).sizes.reduce((x, y) => x + y)).toBeCloseTo(1);
  });

  it('resizes continuously between two neighbours only', () => {
    const t = resize(base, [], 0, 0.1) as { sizes: number[] };
    expect(t.sizes[0]).toBeCloseTo(0.3);
    expect(t.sizes[1]).toBeCloseTo(0.4);
    expect(t.sizes[2]).toBeCloseTo(0.3);
    const clamped = resize(base, [], 0, -1) as { sizes: number[] };
    expect(clamped.sizes[0]).toBeCloseTo(0.05);
  });

  it('merges nested groups of the same direction', () => {
    const n = normalize(
      group('row', [leaf('a'), group('row', [leaf('b'), leaf('c')])], [0.5, 0.5]),
    );
    expect(shape(n)).toEqual({ row: ['a', 'b', 'c'] });
    expect((n as { sizes: number[] }).sizes).toEqual([0.5, 0.25, 0.25]);
  });

  it('reaches every arrangement from every other one', () => {
    const rand = rng(7);
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    for (let k = 0; k < 300; k++) {
      const n = 2 + Math.floor(rand() * (ids.length - 1));
      const set = [...ids.slice(0, n)].sort(() => rand() - 0.5);
      const start = randomTree(
        [...set].sort(() => rand() - 0.5),
        rand,
        rand() < 0.5 ? 'row' : 'col',
      );
      const target = randomTree(set, rand, rand() < 0.5 ? 'row' : 'col');
      expect(shape(rebuild(start, target))).toEqual(shape(target));
    }
  });

  it('sanitizes stored trees', () => {
    const stored = {
      type: 'split',
      dir: 'row',
      children: [leaf('a'), leaf('x'), leaf('a'), leaf('b')],
      sizes: [1, 1, 1, 1],
    };
    expect(shape(sanitize(stored, ['a', 'b']))).toEqual({ row: ['a', 'b'] });
    expect(sanitize('nonsense', ['a'])).toBeNull();
  });
});
