/**
 * Split layout (like VS Code's editor groups): a tree whose leaves are
 * widgets and whose inner nodes split their area into a row or a column.
 *
 * Every pane can be split again at any of its four edges, and the whole
 * board can be split at its outer edges. Removing a widget and inserting it
 * at an edge (or swapping two widgets) are the only operations, and they
 * reach every possible arrangement from every other one: any split tree can
 * be built by inserting its widgets one by one next to a neighbour. Sizes
 * are continuous fractions, so resizing never jumps.
 */

/** A widget. */
export interface SplitLeaf {
  type: 'leaf';
  id: string;
}

/** A row (side by side) or column (stacked) of panes. */
export interface SplitGroup {
  type: 'split';
  dir: 'row' | 'col';
  children: SplitNode[];
  /** Share of each child (positive, summing to 1). */
  sizes: number[];
}

/** A node of the split tree. */
export type SplitNode = SplitLeaf | SplitGroup;

/** Where a widget is dropped relative to a target pane. */
export type DropSide = 'left' | 'right' | 'top' | 'bottom' | 'center';

/** Smallest share a pane can get by resizing. */
export const MIN_SHARE = 0.05;

/** Shorthand for a leaf. */
export const leaf = (id: string): SplitLeaf => ({ type: 'leaf', id });

/** Shorthand for a group (sizes default to equal shares). */
export function group(dir: 'row' | 'col', children: SplitNode[], sizes?: number[]): SplitGroup {
  return { type: 'split', dir, children, sizes: sizes ?? children.map(() => 1 / children.length) };
}

/** Widget ids in display order (left to right, top to bottom). */
export function leaves(node: SplitNode | null): string[] {
  if (!node) return [];
  return node.type === 'leaf' ? [node.id] : node.children.flatMap(leaves);
}

/** Scales sizes so they sum to 1 (equal shares when invalid). */
function normSizes(sizes: number[]): number[] {
  const valid = sizes.every((s) => Number.isFinite(s) && s > 0);
  const total = sizes.reduce((a, b) => a + b, 0);
  if (!valid || total <= 0) return sizes.map(() => 1 / sizes.length);
  return sizes.map((s) => s / total);
}

/**
 * Cleans a tree: drops empty groups, replaces single-child groups by their
 * child and merges a group into its parent when both have the same direction
 * (the merged children keep their absolute shares).
 */
export function normalize(node: SplitNode | null): SplitNode | null {
  if (!node || node.type === 'leaf') return node;
  const kids: SplitNode[] = [];
  const sizes: number[] = [];
  const base = normSizes(
    node.sizes.length === node.children.length ? node.sizes : node.children.map(() => 1),
  );
  node.children.forEach((c, i) => {
    const n = normalize(c);
    if (!n) return;
    if (n.type === 'split' && n.dir === node.dir) {
      n.children.forEach((cc, j) => {
        kids.push(cc);
        sizes.push(base[i]! * n.sizes[j]!);
      });
    } else {
      kids.push(n);
      sizes.push(base[i]!);
    }
  });
  if (kids.length === 0) return null;
  if (kids.length === 1) return kids[0]!;
  return { type: 'split', dir: node.dir, children: kids, sizes: normSizes(sizes) };
}

/** Removes a widget; its share goes to its neighbours. */
export function removeLeaf(node: SplitNode | null, id: string): SplitNode | null {
  if (!node) return null;
  if (node.type === 'leaf') return node.id === id ? null : node;
  const kids: SplitNode[] = [];
  const sizes: number[] = [];
  node.children.forEach((c, i) => {
    const n = removeLeaf(c, id);
    if (n) {
      kids.push(n);
      sizes.push(node.sizes[i] ?? 0);
    }
  });
  return normalize({ ...node, children: kids, sizes });
}

/** Axis and position of a side. */
function sideInfo(side: Exclude<DropSide, 'center'>): { dir: 'row' | 'col'; before: boolean } {
  return {
    dir: side === 'left' || side === 'right' ? 'row' : 'col',
    before: side === 'left' || side === 'top',
  };
}

/**
 * Moves widget `id` next to (or onto) the pane of widget `target`.
 *
 * `center` swaps the two widgets. A side splits the target pane in half
 * (or, when the target's group already runs in that direction, inserts the
 * widget as a new sibling taking half of the target's share).
 */
export function dropOnLeaf(
  tree: SplitNode | null,
  id: string,
  target: string,
  side: DropSide,
): SplitNode | null {
  if (id === target) return tree;
  if (side === 'center') {
    const swap = (n: SplitNode): SplitNode =>
      n.type === 'leaf'
        ? n.id === target
          ? leaf(id)
          : n.id === id
            ? leaf(target)
            : n
        : { ...n, children: n.children.map(swap) };
    // A widget that is not on the board yet takes the target's place.
    return tree ? swap(tree) : tree;
  }
  const { dir, before } = sideInfo(side);
  const insert = (n: SplitNode): SplitNode => {
    if (n.type === 'leaf') {
      if (n.id !== target) return n;
      return group(dir, before ? [leaf(id), n] : [n, leaf(id)]);
    }
    const i = n.children.findIndex((c) => c.type === 'leaf' && c.id === target);
    if (i !== -1 && n.dir === dir) {
      // Same direction: become a sibling, sharing the target's space.
      const half = n.sizes[i]! / 2;
      const children = [...n.children];
      const sizes = [...n.sizes];
      children.splice(before ? i : i + 1, 0, leaf(id));
      sizes.splice(i, 1, half, half);
      return { ...n, children, sizes };
    }
    return { ...n, children: n.children.map(insert) };
  };
  const without = removeLeaf(tree, id);
  if (!without) return leaf(id);
  if (!leaves(without).includes(target)) return without;
  return normalize(insert(without));
}

/**
 * Moves widget `id` to an outer edge of the board: it spans the whole
 * height (left/right) or width (top/bottom) with the given share.
 */
export function dropOnEdge(
  tree: SplitNode | null,
  id: string,
  side: Exclude<DropSide, 'center'>,
  share = 0.25,
): SplitNode | null {
  const without = removeLeaf(tree, id);
  if (!without) return leaf(id);
  const { dir, before } = sideInfo(side);
  const children = before ? [leaf(id), without] : [without, leaf(id)];
  const sizes = before ? [share, 1 - share] : [1 - share, share];
  return normalize({ type: 'split', dir, children, sizes });
}

/** Path of child indexes from the root to a group. */
export type SplitPath = number[];

/** The group at a path. */
export function groupAt(tree: SplitNode | null, path: SplitPath): SplitGroup | null {
  let n: SplitNode | null = tree;
  for (const i of path) {
    if (!n || n.type !== 'split') return null;
    n = n.children[i] ?? null;
  }
  return n && n.type === 'split' ? n : null;
}

/**
 * Moves the border after child `index` of the group at `path` by `delta`
 * (a share of that group's size). Only the two neighbouring panes change;
 * neither gets smaller than `min`.
 */
export function resize(
  tree: SplitNode,
  path: SplitPath,
  index: number,
  delta: number,
  min = MIN_SHARE,
): SplitNode {
  const update = (n: SplitNode, depth: number): SplitNode => {
    if (n.type !== 'split') return n;
    if (depth < path.length)
      return {
        ...n,
        children: n.children.map((c, i) => (i === path[depth] ? update(c, depth + 1) : c)),
      };
    const a = n.sizes[index];
    const b = n.sizes[index + 1];
    if (a === undefined || b === undefined) return n;
    const lo = Math.min(min, a);
    const hi = Math.min(min, b);
    const d = Math.max(lo - a, Math.min(delta, b - hi));
    const sizes = [...n.sizes];
    sizes[index] = a + d;
    sizes[index + 1] = b - d;
    return { ...n, sizes };
  };
  return update(tree, 0);
}

/**
 * Makes a stored tree usable with the current widgets: unknown ids and
 * duplicates are removed, invalid nodes dropped. Returns `null` when nothing
 * valid remains.
 */
export function sanitize(value: unknown, known: readonly string[]): SplitNode | null {
  const seen = new Set<string>();
  const walk = (v: unknown): SplitNode | null => {
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    if (o.type === 'leaf' && typeof o.id === 'string') {
      if (!known.includes(o.id) || seen.has(o.id)) return null;
      seen.add(o.id);
      return leaf(o.id);
    }
    if (o.type === 'split' && (o.dir === 'row' || o.dir === 'col') && Array.isArray(o.children)) {
      const raw = Array.isArray(o.sizes) ? (o.sizes as unknown[]) : [];
      const kids: SplitNode[] = [];
      const sizes: number[] = [];
      o.children.forEach((c, i) => {
        const n = walk(c);
        if (!n) return;
        kids.push(n);
        const s = raw[i];
        sizes.push(typeof s === 'number' ? s : 0);
      });
      return normalize({ type: 'split', dir: o.dir, children: kids, sizes });
    }
    return null;
  };
  return walk(value);
}
