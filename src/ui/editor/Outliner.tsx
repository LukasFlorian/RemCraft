/**
 * The outliner: renders the children of a root Rem as an editable tree.
 *
 * Several outliners can be on screen at once (portals, practice edit dialog);
 * each one is an *instance* with its own root, so keyboard navigation stays
 * inside the outliner the user is working in.
 */
import { Fragment, useEffect, useId, useMemo, useRef } from 'react';
import { IMPORTED, OWN, splitByOrigin } from '@core/labels/labels';
import type { ReactNode } from 'react';
import type { RemId } from '@core/model/types';
import { isEmpty } from '@core/richtext/ops';
import { useApp, useChildren, useRem } from '../app/context';
import { isEditableTarget, isMod } from '../hooks/useHotkeys';
import { appendRem, copyRems, deleteRems, indent, moveRem, outdent } from './actions';
import type { EditorEnv } from './actions';
import { OutlinerContext, useController } from './controller';
import { useLabels } from './labels';
import { RemBlock } from './RemBlock';
import type { ChildMode } from './RemBlock';
import { t } from '@core/i18n';

/** Props of {@link Outliner}. */
export interface OutlinerProps {
  rootId: RemId;
  /** Rendered inside another Rem (portal): compact, no "click to add" area. */
  embedded?: boolean;
  /** Show only this child of the root (with its subtree), e.g. one card to edit. */
  only?: RemId;
  /** Own notes first, imported Rems below, each under a small header. */
  groupByOrigin?: boolean;
}

/** Answer mode the root imposes on its children. */
function childModeOf(
  rem: { direction: string; back: unknown; answerMode: ChildMode } | undefined,
): ChildMode {
  if (!rem || rem.direction === 'none') return 'none';
  return rem.answerMode;
}

/** An editable tree of Rems. */
export function Outliner({ rootId, embedded, only, groupByOrigin }: OutlinerProps): ReactNode {
  const app = useApp();
  const controller = useController();
  const instance = useId();
  const root = useRem(rootId);
  const children = useChildren(rootId);
  const labels = useLabels();
  /** Display name of a (possibly renamed) built-in label. */
  const labelName = (id: string): string => labels.find((l) => l.id === id)?.name ?? id;

  const info = useMemo(
    () => ({ rootId, grouped: Boolean(groupByOrigin) }),
    [rootId, groupByOrigin],
  );
  const ref = useRef<HTMLDivElement>(null);
  const hasRoot = root !== undefined;

  useEffect(
    () => controller.register(instance, rootId, groupByOrigin),
    [controller, instance, rootId, groupByOrigin],
  );

  // Drag selection: press inside a Rem's text and drag onto other Rems - the
  // text selection turns into a selection of whole Rem blocks.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    /** Rem (of this outliner, not of a nested portal) under a viewport point. */
    const remAt = (x: number, y: number): RemId | null => {
      const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('.rem');
      if (!hit || hit.closest('.outliner')?.getAttribute('data-instance') !== instance) return null;
      return hit.dataset.remId ?? null;
    };
    let anchor: RemId | null = null;
    let blocks = false;
    const onMove = (e: MouseEvent): void => {
      if (!anchor || !(e.buttons & 1)) return stop();
      const over = remAt(e.clientX, e.clientY);
      if (!over) return;
      if (over === anchor && !blocks) return; // still selecting text inside one Rem
      blocks = true;
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      document.body.classList.add('is-block-selecting');
      const ids = controller.visibleIds(instance);
      const [a, b] = [ids.indexOf(anchor), ids.indexOf(over)].sort((x, y) => x - y);
      if (a === undefined || b === undefined || a < 0) return;
      const sel = controller.getState().selection;
      const range = ids.slice(a, b + 1);
      // Only notify subscribers when the range changes.
      if (sel?.instance !== instance || sel.ids.join() !== range.join())
        controller.select(instance, range, anchor);
    };
    const stop = (): void => {
      anchor = null;
      blocks = false;
      document.body.classList.remove('is-block-selecting');
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', stop);
    };
    const onDown = (e: MouseEvent): void => {
      if (e.button !== 0 || e.shiftKey) return;
      const target = e.target as HTMLElement;
      // Bullets are drag handles for moving Rems; controls keep their clicks.
      if (target.closest('.rem-gutter, button, input, a')) return;
      anchor = remAt(e.clientX, e.clientY);
      if (!anchor) return;
      blocks = false;
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', stop);
    };
    el.addEventListener('mousedown', onDown, true);
    return () => {
      el.removeEventListener('mousedown', onDown, true);
      stop();
    };
  }, [controller, instance, hasRoot]);

  // Keyboard handling while blocks of this outliner are selected.
  useEffect(() => {
    const env: EditorEnv = { app, controller, instance };
    const onKey = (e: KeyboardEvent): void => {
      const sel = controller.getState().selection;
      if (!sel || sel.instance !== instance || isEditableTarget(e.target)) return;
      const ids = controller.selectedRoots();
      const mod = isMod(e);
      switch (e.key) {
        case 'ArrowUp':
        case 'ArrowDown': {
          e.preventDefault();
          const delta = e.key === 'ArrowUp' ? -1 : 1;
          if (mod && e.shiftKey) {
            if (delta < 0) ids.forEach((id) => moveRem(env, id, -1));
            else [...ids].reverse().forEach((id) => moveRem(env, id, 1));
          } else if (e.shiftKey) controller.extendSelection(delta);
          else {
            const visible = controller.visibleIds(instance);
            const edge = delta < 0 ? sel.ids[0]! : sel.ids[sel.ids.length - 1]!;
            const next = visible[visible.indexOf(edge) + delta];
            if (next) controller.select(instance, [next]);
          }
          return;
        }
        case 'Enter':
          e.preventDefault();
          controller.focus(instance, sel.ids[0]!, 'end');
          return;
        case 'Escape':
          controller.clearSelection();
          return;
        case 'Backspace':
        case 'Delete':
          e.preventDefault();
          deleteRems(env, ids);
          return;
        case 'Tab':
          e.preventDefault();
          if (e.shiftKey) outdent(env, ids, null);
          else indent(env, ids, null);
          controller.select(instance, sel.ids, sel.anchor);
          return;
      }
      if (mod && (e.key === 'c' || e.key === 'x')) {
        e.preventDefault();
        // Copy exactly the selected Rems; cut removes (and so copies) whole subtrees.
        const cut = e.key === 'x';
        void copyRems(env, sel.ids, cut).then(() => cut && deleteRems(env, ids));
      } else if (mod && e.key === 'd') {
        e.preventDefault();
        ids.forEach((id) => app.rems.duplicate(id));
      } else if (mod && e.key === 'a') {
        e.preventDefault();
        controller.select(instance, controller.visibleIds(instance));
      } else if (mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) app.store.redo();
        else app.store.undo();
      }
    };
    // Paste while blocks are selected: the Rems go right after the last selected one.
    const onPaste = (e: ClipboardEvent): void => {
      const sel = controller.getState().selection;
      if (!sel || sel.instance !== instance || isEditableTarget(e.target)) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      const roots = controller.selectedRoots();
      const last = app.store.get(roots[roots.length - 1] ?? '');
      if (!text.trim() || !last) return;
      e.preventDefault();
      const created = app.io.pasteAt({ parentId: last.parentId, afterId: last.id }, text);
      if (created.length)
        controller.select(
          instance,
          created.map((r) => r.id),
        );
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, [app, controller, instance]);

  if (!root) return null;
  const mode = childModeOf({
    direction: root.direction,
    back: root.back,
    answerMode:
      root.back !== null && isEmpty(root.back) && root.answerMode === 'inline'
        ? 'set'
        : root.answerMode,
  });

  // Own notes and imported Rems as two groups (headers only when there are imported ones).
  const [own, imported] = groupByOrigin ? splitByOrigin(children) : [children, []];
  const groups: { key: string; title: string | null; rems: typeof children }[] =
    imported.length === 0
      ? [{ key: 'all', title: null, rems: own }]
      : [
          ...(own.length ? [{ key: 'own', title: labelName(OWN), rems: own }] : []),
          { key: 'imported', title: labelName(IMPORTED), rems: imported },
        ];

  return (
    <OutlinerContext.Provider value={info}>
      <div
        ref={ref}
        className={`outliner${embedded ? ' is-embedded' : ''}`}
        data-instance={instance}
      >
        {groups.map(({ key, title, rems }) => (
          <Fragment key={key}>
            {title && (
              <div className="outliner-group-head" data-testid={`notes-group-${key}`}>
                <span>{title}</span>
                <span className="faint">{rems.length}</span>
              </div>
            )}
            {rems.map((child) =>
              only && child.id !== only ? null : (
                <RemBlock
                  key={child.id}
                  remId={child.id}
                  instance={instance}
                  parentMode={mode}
                  index={children.indexOf(child)}
                  depth={0}
                />
              ),
            )}
          </Fragment>
        ))}
        {!embedded && (
          <div
            className="outliner-tail"
            onMouseDown={(e) => {
              e.preventDefault();
              appendRem({ app, controller, instance });
            }}
          >
            {children.length === 0 && (
              <span className="faint">{t('Click here or press Enter to start writing…')}</span>
            )}
          </div>
        )}
        {embedded && !only && children.length === 0 && (
          <div
            className="outliner-tail is-small"
            onMouseDown={(e) => (e.preventDefault(), appendRem({ app, controller, instance }))}
          >
            <span className="faint">{t('Empty - click to add')}</span>
          </div>
        )}
      </div>
    </OutlinerContext.Provider>
  );
}
