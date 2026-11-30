/**
 * Tasks in RemCraft documents: the open tasks linked to a document (and, on
 * daily documents, the tasks due that day) as a strip below the title, with
 * a check box and a link into TaskCraft.
 */
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Check, ListChecks, Plus } from 'lucide-react';
import type { RemId, Task } from '@core/model/types';
import { isDone, isDueByToday, priorityColor } from '@core/tasks/tasks';
import { selectTasks } from '@data/services/tasks';
import { useApp, useSelector } from '../app/context';
import { feature } from '../app/channel';
import { openQuickAdd } from './common';
import { t } from '@core/i18n';

/**
 * Tasks of a document: linked to it, or due on its day (daily documents).
 *
 * Args:
 *   tasks: All tasks.
 *   remId: The document.
 *   dailyDate: Day of a daily document.
 */
export function documentTasks(tasks: readonly Task[], remId: RemId, dailyDate?: string): Task[] {
  return tasks.filter(
    (x) =>
      !isDone(x) &&
      (x.links?.some((l) => l.remId === remId) ||
        (dailyDate !== undefined &&
          x.due !== undefined &&
          (x.due.date === dailyDate || isDueByToday(x, dailyDate)) &&
          !x.parentId)),
  );
}

/** The strip below the document title (nothing without TaskCraft or tasks). */
export function DocTasks({ remId, dailyDate }: { remId: RemId; dailyDate?: string }): ReactNode {
  const app = useApp();
  const navigate = useNavigate();
  const tasks = useSelector((s) => documentTasks(selectTasks(s), remId, dailyDate));
  if (!feature('taskcraft') || tasks.length === 0) return null;
  return (
    <div className="doc-tasks" data-testid="doc-tasks">
      <span className="doc-tasks-title faint">
        <ListChecks size={14} /> {t('Tasks')}
      </span>
      {tasks.map((x) => (
        <span key={x.id} className="doc-task">
          <button
            className={`task-check p${x.priority}`}
            style={{ ['--prio' as string]: priorityColor(x.priority) }}
            aria-label={t('Complete task')}
            title={t('Complete task')}
            onClick={() => app.tasks.complete(x.id)}
          >
            <Check size={10} strokeWidth={3} />
          </button>
          <button className="doc-task-name" onClick={() => navigate(`/tasks/today?task=${x.id}`)}>
            {x.content}
          </button>
        </span>
      ))}
      <button
        className="icon-btn"
        aria-label={t('Add task')}
        title={t('Add task')}
        onClick={() => openQuickAdd({ links: [{ remId }] })}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}
