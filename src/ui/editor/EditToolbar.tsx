/**
 * Bottom toolbar while editing (like RemNote's): flashcard types, heading,
 * todo, image, table, all commands and undo. Especially useful on touch
 * devices without a keyboard.
 *
 * The bar can be dragged anywhere by its grip (position remembered per
 * device); a double click on the grip puts it back at the bottom centre.
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  GripVertical,
  Heading,
  Image,
  Layers,
  MoreHorizontal,
  Table,
  Undo2,
  IndentIncrease,
  IndentDecrease,
} from 'lucide-react';
import { useApp } from '../app/context';
import { useLocalState } from '../hooks/useLocalState';
import { Menu } from '../components/Menu';
import type { MenuEntry } from '../components/Menu';
import { COMMAND_GROUPS, COMMANDS } from './commands';
import { useController, useControllerState } from './controller';
import { useCommandContextFactory } from './useCommandContext';
import { t } from '@core/i18n';

/** The editing toolbar (visible while a Rem is being edited, never in practice). */
export function EditToolbar(): ReactNode {
  const app = useApp();
  const controller = useController();
  const focus = useControllerState((s) => s.focus);
  const makeCtx = useCommandContextFactory();
  const [menu, setMenu] = useState<{ anchor: HTMLElement; entries: MenuEntry[] } | null>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const barRef = useRef<HTMLDivElement>(null);
  /** Top-left corner in viewport pixels after the user moved the bar (null = default). */
  const [pos, setPos] = useLocalState<{ x: number; y: number } | null>('editToolbar.pos', null);
  // Keep a moved bar on screen when the window shrinks.
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const onResize = (): void => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // Re-checks whether the focused editor is still on screen when the page changes.
  const [, recheck] = useState(0);
  useEffect(() => {
    if (!focus) return;
    let frame = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => recheck((n) => n + 1));
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [focus]);
  // Never while practising: the bar would cover the answer buttons.
  if (!focus || pathname.startsWith('/practice')) return null;
  // Only while the focused editor is still on screen: a closed dialog or a
  // left page must not leave the bar behind (e.g. if no blur event arrived).
  if (!document.querySelector(`[data-instance="${CSS.escape(focus.instance)}"]`)) return null;
  const rem = app.store.get(focus.remId);
  if (!rem) return null;

  /** Runs a command by id on the focused Rem. */
  const run = (id: string): void => {
    const cmd = COMMANDS.find((c) => c.id === id);
    const current = app.store.get(focus.remId);
    if (cmd && current) void cmd.run(makeCtx(focus.remId, focus.instance), current);
  };
  /** Menu entries of all commands in some groups. */
  const entries = (groups: readonly string[]): MenuEntry[] => {
    const ctx = makeCtx(focus.remId, focus.instance);
    const out: MenuEntry[] = [];
    for (const g of groups) {
      const cmds = COMMANDS.filter((c) => c.group === g && (!c.available || c.available(ctx, rem)));
      if (cmds.length === 0) continue;
      out.push({ heading: g });
      for (const c of cmds)
        out.push({
          label: c.label,
          icon: <c.icon size={15} />,
          ...(c.hint ? { hint: c.hint } : {}),
          onSelect: () => run(c.id),
        });
    }
    return out;
  };

  const button = (
    label: string,
    icon: ReactNode,
    onClick: () => void,
    ref?: React.RefObject<HTMLButtonElement | null>,
  ): ReactNode => (
    <button ref={ref} onMouseDown={(e) => e.preventDefault()} onClick={onClick} aria-label={label}>
      {icon}
      <span>{label}</span>
    </button>
  );

  /** Drags the bar by its grip (pointer events: mouse, pen and touch). */
  const onGripDown = (e: React.PointerEvent): void => {
    const bar = barRef.current;
    if (!bar) return;
    e.preventDefault();
    const rect = bar.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    const move = (ev: PointerEvent): void =>
      setPos({ x: ev.clientX - dx, y: ev.clientY - dy });
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // Clamped position (the bar never leaves the screen).
  const width = barRef.current?.offsetWidth ?? 0;
  const height = barRef.current?.offsetHeight ?? 0;
  const style: React.CSSProperties | undefined = pos
    ? {
        left: Math.max(0, Math.min(pos.x, viewport.w - width)),
        top: Math.max(0, Math.min(pos.y, viewport.h - height)),
        bottom: 'auto',
        transform: 'none',
      }
    : undefined;

  return (
    <div
      ref={barRef}
      className={`edit-toolbar${pos ? ' is-moved' : ''}`}
      style={style}
      role="toolbar"
      aria-label={t('Editing tools')}
    >
      <span
        className="edit-toolbar-grip"
        role="separator"
        aria-label={t('Move the toolbar (double-click: back to the bottom)')}
        title={t('Move the toolbar (double-click: back to the bottom)')}
        onPointerDown={onGripDown}
        onMouseDown={(e) => e.preventDefault()}
        onDoubleClick={() => setPos(null)}
      >
        <GripVertical size={16} />
      </span>
      {button(
        t('Flashcard'),
        <Layers size={17} />,
        () =>
          setMenu({
            anchor: cardRef.current!,
            entries: entries([t('Insert Flashcard'), t('Flashcard Configuration')]),
          }),
        cardRef,
      )}
      {button(t('Heading'), <Heading size={17} />, () =>
        app.rems.update(rem.id, {
          heading:
            rem.heading === 1 ? 2 : rem.heading === 2 ? 3 : rem.heading === 3 ? undefined : 1,
        }),
      )}
      {button(t('Todo'), <CheckSquare size={17} />, () => run('todo'))}
      {button(t('Image'), <Image size={17} />, () => run('image-upload'))}
      {button(t('Table'), <Table size={17} />, () => run('table'))}
      {button(t('Indent'), <IndentIncrease size={17} />, () => run('indent'))}
      {button(t('Outdent'), <IndentDecrease size={17} />, () => run('outdent'))}
      {/* Moving lines (and images) without drag and drop, e.g. on touch screens. */}
      {button(t('Up'), <ArrowUp size={17} />, () => {
        run('move-up');
        controller.focus(focus.instance, focus.remId, 'end');
      })}
      {button(t('Down'), <ArrowDown size={17} />, () => {
        run('move-down');
        controller.focus(focus.instance, focus.remId, 'end');
      })}
      {button(
        t('More'),
        <MoreHorizontal size={17} />,
        () => setMenu({ anchor: moreRef.current!, entries: entries(COMMAND_GROUPS) }),
        moreRef,
      )}
      {button(t('Undo'), <Undo2 size={17} />, () => {
        app.store.undo();
        controller.focus(focus.instance, focus.remId, 'end');
      })}
      {menu && <Menu anchor={menu.anchor} entries={menu.entries} onClose={() => setMenu(null)} />}
    </div>
  );
}
