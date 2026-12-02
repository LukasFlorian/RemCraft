/**
 * Status bar of a running focus session. It docks to one of the four screen
 * edges (drag the grip, or focus it and press an arrow key) and takes its
 * own space there, so it never covers the app: the layout shrinks around it.
 */
import { useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react';
import { useNavigate } from 'react-router';
import {
  BellOff,
  Coffee,
  GripHorizontal,
  GripVertical,
  Pause,
  Play,
  SkipForward,
  Square,
  Target,
} from 'lucide-react';
import { isRunning, progress } from '@core/focus/focus';
import { selectFocusCategories } from '@data/services/focus';
import { useApp, useSelector } from '../app/context';
import { unlockAudio } from './alarm';
import { FocusTaskChip } from './FocusTask';
import { clockText, phaseName, silence, useClock, useFocusTimer, useRinging } from './useFocus';
import { t } from '@core/i18n';

/** Screen edge of the bar. */
export type BarEdge = 'top' | 'bottom' | 'left' | 'right';

/**
 * Nearest screen edge of a point.
 *
 * Args:
 *   x: Client x.
 *   y: Client y.
 *   w: Viewport width.
 *   h: Viewport height.
 */
export function nearestEdge(x: number, y: number, w: number, h: number): BarEdge {
  // Compare relative distances, so wide screens do not favour top/bottom.
  const d: [BarEdge, number][] = [
    ['top', y / h],
    ['bottom', (h - y) / h],
    ['left', x / w],
    ['right', (w - x) / w],
  ];
  return d.sort((a, b) => a[1] - b[1])[0]![0];
}

/** Edge chosen by an arrow key. */
const KEY_EDGE: Record<string, BarEdge> = {
  ArrowUp: 'top',
  ArrowDown: 'bottom',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/** The status bar (renders nothing without a running timer). */
export function FocusBar({
  edge,
  onEdge,
}: {
  edge: BarEdge;
  onEdge: (edge: BarEdge) => void;
}): ReactNode {
  const app = useApp();
  const navigate = useNavigate();
  const timer = useFocusTimer();
  const ringing = useRinging();
  const now = useClock(Boolean(timer), 250);
  const category = useSelector((s) =>
    timer?.categoryId
      ? selectFocusCategories(s, true).find((c) => c.id === timer.categoryId)
      : undefined,
  );
  /** Edge under the pointer while dragging. */
  const [target, setTarget] = useState<BarEdge | null>(null);
  if (!timer) return null;

  const vertical = edge === 'left' || edge === 'right';
  const running = isRunning(timer);
  const color = timer.phase === 'focus' ? (category?.color ?? 'var(--accent)') : 'var(--success)';
  const p = progress(timer, now);

  const startDrag = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent): void =>
      setTarget(nearestEdge(ev.clientX, ev.clientY, window.innerWidth, window.innerHeight));
    const up = (ev: PointerEvent): void => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setTarget(null);
      if (ev.type === 'pointerup')
        onEdge(nearestEdge(ev.clientX, ev.clientY, window.innerWidth, window.innerHeight));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const onGripKey = (e: ReactKeyboardEvent): void => {
    const next = KEY_EDGE[e.key];
    if (next) {
      e.preventDefault();
      onEdge(next);
    }
  };
  const label = timer.mode === 'stopwatch' ? t('Stopwatch') : phaseName(timer.phase);

  return (
    <>
      <div
        className={`focus-bar edge-${edge}${running ? ' running' : ''}`}
        role="status"
        aria-label={t('Focus session')}
        data-testid="focus-bar"
        style={{ ['--focus-color' as string]: color }}
      >
        <div
          className="focus-bar-progress"
          style={vertical ? { height: `${p * 100}%` } : { width: `${p * 100}%` }}
        />
        <button
          className="focus-bar-grip"
          title={t('Drag to another screen edge (or use the arrow keys)')}
          aria-label={t('Move status bar')}
          onPointerDown={startDrag}
          onKeyDown={onGripKey}
        >
          {vertical ? <GripHorizontal size={15} /> : <GripVertical size={15} />}
        </button>
        <button
          className="focus-bar-info"
          onClick={() => navigate('/focus')}
          title={t('Open the focus timer')}
        >
          <span className="focus-bar-phase">
            {timer.phase === 'focus' ? <Target size={14} /> : <Coffee size={14} />}
            <span className="focus-bar-label">{label}</span>
          </span>
          <span className="focus-bar-time" data-testid="focus-bar-time">
            {clockText(timer, now)}
          </span>
          {!vertical && timer.mode === 'pomodoro' && (
            <span className="focus-bar-round faint">
              {timer.round}/{timer.routine.rounds}
            </span>
          )}
          {!vertical && category && (
            <span className="focus-bar-category">
              <span className="focus-cat-dot" style={{ background: category.color }} />
              {category.name}
            </span>
          )}
          {!vertical && timer.note && <span className="focus-bar-note faint">{timer.note}</span>}
        </button>
        <div className="focus-bar-actions">
          {ringing && (
            <button
              className="icon-btn focus-bar-alarm"
              title={t('Stop alarm')}
              aria-label={t('Stop alarm')}
              onClick={silence}
            >
              <BellOff size={16} />
            </button>
          )}
          {!vertical && timer.mode === 'pomodoro' && !timer.waiting && (
            <button
              className="icon-btn focus-bar-adjust"
              title={t('5 minutes more')}
              onClick={() => app.focus.adjust(5)}
            >
              +5
            </button>
          )}
          <button
            className="icon-btn"
            title={timer.waiting ? t('Start next phase') : running ? t('Pause') : t('Resume')}
            aria-label={timer.waiting ? t('Start next phase') : running ? t('Pause') : t('Resume')}
            onClick={() => {
              silence();
              unlockAudio();
              app.focus.toggle();
            }}
          >
            {running ? <Pause size={16} /> : <Play size={16} />}
          </button>
          {timer.taskId && <FocusTaskChip taskId={timer.taskId} compact />}
          {timer.mode === 'pomodoro' && (
            <button
              className="icon-btn"
              title={t('Skip')}
              aria-label={t('Skip')}
              onClick={() => (silence(), app.focus.skip())}
            >
              <SkipForward size={16} />
            </button>
          )}
          <button
            className="icon-btn"
            title={t('Stop')}
            aria-label={t('Stop focus session')}
            onClick={() => (silence(), app.focus.stop())}
          >
            <Square size={14} />
          </button>
        </div>
      </div>
      {target && <div className={`focus-bar-drop edge-${target}`} aria-hidden />}
    </>
  );
}
