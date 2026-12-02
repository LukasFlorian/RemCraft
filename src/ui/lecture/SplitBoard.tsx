/**
 * The lecture widgets as a split layout (like VS Code's editor groups).
 *
 * - Drag a widget by its header onto another widget: dropping near an edge
 *   splits that pane there, dropping in the middle swaps the two widgets.
 *   Dropping at an outer edge of the board puts the widget along that edge.
 * - Drag the border between two panes to resize them (continuous, no grid).
 * - Hidden widgets come back via the layout button.
 *
 * The tree logic lives in `core/layout/splitTree.ts`. On phones the widgets
 * are stacked (see lecture.css).
 */
import { Fragment, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import {
  dropOnEdge,
  dropOnLeaf,
  leaves,
  removeLeaf,
  resize,
  sanitize,
} from '@core/layout/splitTree';
import type { DropSide, SplitNode, SplitPath } from '@core/layout/splitTree';
import { useLocalState } from '../hooks/useLocalState';
import type { Widget } from './WidgetBoard';
import { t } from '@core/i18n';

/** Props of {@link SplitBoard}. */
export interface SplitBoardProps {
  storageKey: string;
  /** Layout stored elsewhere (synced settings); wins over the local copy. */
  synced?: unknown;
  /** Called after every finished change, to store it elsewhere. */
  onSyncedChange?: (tree: SplitNode | null) => void;
  widgets: Widget[];
  defaults: SplitNode;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}

/** Pixels from the board's border that count as "drop at the board edge". */
const EDGE_ZONE = 28;
/** Smallest pane size in pixels when resizing. */
const MIN_PANE_PX = 60;

/** Drop target while dragging a widget. */
interface DropTarget {
  /** Widget pane, or `null` for an outer edge of the board. */
  target: string | null;
  side: DropSide;
  /** Preview rectangle relative to the board (px). */
  rect: { left: number; top: number; width: number; height: number };
}

/** A drag in progress. */
interface DragState {
  id: string;
  x: number;
  y: number;
  drop: DropTarget | null;
}

/** Preview of the area a drop would give the widget. */
function previewRect(
  r: { left: number; top: number; width: number; height: number },
  side: DropSide,
  share = 0.5,
): DropTarget['rect'] {
  switch (side) {
    case 'left':
      return { ...r, width: r.width * share };
    case 'right':
      return { ...r, left: r.left + r.width * (1 - share), width: r.width * share };
    case 'top':
      return { ...r, height: r.height * share };
    case 'bottom':
      return { ...r, top: r.top + r.height * (1 - share), height: r.height * share };
    default:
      return r;
  }
}

/** The split widget board. */
export function SplitBoard({
  storageKey,
  synced,
  onSyncedChange,
  widgets,
  defaults,
  editing,
  onEditingChange,
}: SplitBoardProps): ReactNode {
  const ids = widgets.map((w) => w.id);
  const [local, setLocal] = useLocalState<unknown>(storageKey, defaults);
  // While dragging a border, the layout lives here and is stored on release.
  const [live, setLive] = useState<SplitNode | null | undefined>(undefined);
  const [drag, setDrag] = useState<DragState | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const stored = synced !== undefined && synced !== null ? synced : local;
  const tree: SplitNode | null =
    live !== undefined ? live : stored === null ? null : (sanitize(stored, ids) ?? defaults);
  const byId = new Map(widgets.map((w) => [w.id, w]));

  /** Stores a finished change. */
  const commit = (next: SplitNode | null): void => {
    setLive(undefined);
    setLocal(next);
    onSyncedChange?.(next);
  };

  /** Where a widget would land at a viewport point. */
  const dropAt = (id: string, x: number, y: number): DropTarget | null => {
    const board = boardRef.current?.getBoundingClientRect();
    if (!board) return null;
    const rel = { left: 0, top: 0, width: board.width, height: board.height };
    const dl = x - board.left;
    const dt = y - board.top;
    const dr = board.right - x;
    const db = board.bottom - y;
    const edge = Math.min(dl, dt, dr, db);
    if (edge >= 0 && edge < EDGE_ZONE) {
      const side: Exclude<DropSide, 'center'> =
        edge === dl ? 'left' : edge === dr ? 'right' : edge === dt ? 'top' : 'bottom';
      return { target: null, side, rect: previewRect(rel, side, 0.25) };
    }
    const pane = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>('.split-board .widget[data-w]');
    const target = pane?.dataset.w;
    if (!pane || !target || target === id || !boardRef.current?.contains(pane)) return null;
    const r = pane.getBoundingClientRect();
    const fx = (x - r.left) / r.width;
    const fy = (y - r.top) / r.height;
    const rect = {
      left: r.left - board.left,
      top: r.top - board.top,
      width: r.width,
      height: r.height,
    };
    // Middle third: swap; otherwise the nearest edge of the pane.
    if (fx > 0.3 && fx < 0.7 && fy > 0.3 && fy < 0.7) return { target, side: 'center', rect };
    const d = { left: fx, right: 1 - fx, top: fy, bottom: 1 - fy };
    const side = (Object.keys(d) as (keyof typeof d)[]).reduce((a, b) => (d[a] <= d[b] ? a : b));
    return { target, side, rect: previewRect(rect, side) };
  };

  /** Starts moving a widget by its header (after a few pixels of movement). */
  const startMove = (id: string, e: React.PointerEvent): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, select, input')) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let current: DragState | null = null;
    const move = (ev: PointerEvent): void => {
      if (!current && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      ev.preventDefault();
      current = { id, x: ev.clientX, y: ev.clientY, drop: dropAt(id, ev.clientX, ev.clientY) };
      setDrag(current);
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      const drop = current?.drop;
      if (!drop) return;
      commit(
        drop.target
          ? dropOnLeaf(tree, id, drop.target, drop.side)
          : dropOnEdge(tree, id, drop.side as Exclude<DropSide, 'center'>),
      );
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /** Drags the border after child `index` of the group at `path`. */
  const startResize = (
    path: SplitPath,
    index: number,
    dir: 'row' | 'col',
    e: React.PointerEvent,
  ): void => {
    if (!tree) return;
    e.preventDefault();
    e.stopPropagation();
    const container = (e.currentTarget as HTMLElement).parentElement!;
    const rect = container.getBoundingClientRect();
    const sashes = container.querySelectorAll(':scope > .split-sash').length;
    const px = (dir === 'row' ? rect.width : rect.height) - sashes * 6;
    const start = dir === 'row' ? e.clientX : e.clientY;
    const snapshot = tree;
    let latest: SplitNode = snapshot;
    const min = Math.min(0.45, MIN_PANE_PX / Math.max(px, 1));
    const move = (ev: PointerEvent): void => {
      const delta = ((dir === 'row' ? ev.clientX : ev.clientY) - start) / Math.max(px, 1);
      latest = resize(snapshot, path, index, delta, min);
      setLive(latest);
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      commit(latest);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    setLive(snapshot);
  };

  /** Renders a node of the tree. */
  const render = (node: SplitNode, path: SplitPath): ReactNode => {
    if (node.type === 'leaf') {
      const w = byId.get(node.id);
      if (!w) return null;
      return (
        <section className={`widget${drag?.id === w.id ? ' moving' : ''}`} data-w={w.id}>
          <header
            className="widget-head"
            onPointerDown={(e) => startMove(w.id, e)}
            title={t('Drag onto another widget to split it or swap places')}
          >
            <span className="widget-title">{w.title}</span>
            <span className="spacer" />
            {w.actions}
            <button
              className="icon-btn widget-hide"
              aria-label={t('Hide')}
              title={t('Hide (show again via the layout icon)')}
              onClick={() => commit(removeLeaf(tree, w.id))}
            >
              <X size={13} />
            </button>
          </header>
          <div className="widget-body">{w.render()}</div>
        </section>
      );
    }
    return (
      <div className={`split split-${node.dir}`}>
        {node.children.map((child, i) => (
          <Fragment key={leaves(child)[0] ?? i}>
            {i > 0 && (
              <div
                className={`split-sash sash-${node.dir}`}
                role="separator"
                aria-orientation={node.dir === 'row' ? 'vertical' : 'horizontal'}
                onPointerDown={(e) => startResize(path, i - 1, node.dir, e)}
              />
            )}
            <div className="split-cell" style={{ flex: `${node.sizes[i]} 1 0px` }}>
              {render(child, [...path, i])}
            </div>
          </Fragment>
        ))}
      </div>
    );
  };

  const shown = leaves(tree);
  const hidden = widgets.filter((w) => !shown.includes(w.id));
  return (
    <div
      className={`widget-board split-board${drag || live !== undefined ? ' dragging' : ''}`}
      ref={boardRef}
    >
      {editing && (
        <div className="board-bar">
          <span>
            {t(
              'Drag a header onto another widget: near an edge splits it, the middle swaps. Drag borders to resize.',
            )}
          </span>
          {hidden.map((w) => (
            <button
              key={w.id}
              className="btn btn-sm"
              onClick={() => commit(dropOnEdge(tree, w.id, 'right', 0.25))}
            >
              + {w.title}
            </button>
          ))}
          <button className="btn btn-sm" onClick={() => commit(defaults)}>
            {t('Default layout')}
          </button>
          <button className="btn btn-sm btn-primary" onClick={() => onEditingChange(false)}>
            {t('Done')}
          </button>
        </div>
      )}
      {tree ? (
        <div className="split-root">{render(tree, [])}</div>
      ) : (
        <div className="split-empty faint">{t('All widgets are hidden.')}</div>
      )}
      {drag?.drop && (
        <div
          className={`split-drop-preview${drag.drop.side === 'center' ? ' is-swap' : ''}`}
          style={drag.drop.rect}
        />
      )}
      {drag && (
        <div className="split-drag-ghost" style={{ left: drag.x + 12, top: drag.y + 12 }}>
          {byId.get(drag.id)?.title}
        </div>
      )}
    </div>
  );
}
