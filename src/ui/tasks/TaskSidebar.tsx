/**
 * TaskCraft sidebar: add task, the navigation (order and visibility chosen by
 * the user), favourite and all projects with open-task counts. Projects are
 * reordered by dragging.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import {
  CalendarDays,
  Inbox,
  Plus,
  Search,
  FileCheck,
  Repeat2,
  SlidersHorizontal,
  Sun,
  Tag,
  Target,
} from 'lucide-react';
import { dayKey } from '@core/habits/days';
import { isDueByToday, isOverdue, orderedItems } from '@core/tasks/tasks';
import {
  INBOX_ID,
  selectOpenTasks,
  selectProjectCounts,
  selectProjects,
  selectTaskSettings,
} from '@data/services/tasks';
import { useApp, useNow, useSelector } from '../app/context';
import { useModals } from '../app/modals';
import { feature } from '../app/channel';
import { useDialogs } from '../components/Confirm';
import { openQuickAdd, ProjectDot } from './common';
import { CustomiseList } from './TaskItem';
import { t } from '@core/i18n';

/** Navigation entries in their default order. */
export const TASK_NAV_DEFAULT = [
  'search',
  'inbox',
  'today',
  'upcoming',
  'labels',
  'documents',
  'focus',
  'habits',
  'projects',
];

/** Name of a navigation entry. */
function navLabel(id: string): string {
  switch (id) {
    case 'search':
      return t('Search');
    case 'inbox':
      return t('Inbox');
    case 'today':
      return t('Today');
    case 'upcoming':
      return t('Upcoming');
    case 'labels':
      return t('Filters & Labels');
    case 'focus':
      return t('Focus');
    case 'documents':
      return t('From documents');
    case 'habits':
      return t('Habits');
    default:
      return t('Projects');
  }
}

/** The sidebar contents of TaskCraft. */
export function TaskSidebar({ go }: { go: (path: string) => void }): ReactNode {
  const app = useApp();
  const location = useLocation();
  const modals = useModals();
  const dialogs = useDialogs();
  const today = dayKey(useNow(60_000));
  const settings = useSelector((s) => selectTaskSettings(s));
  const projects = useSelector((s) => selectProjects(s));
  const counts = useSelector((s) => selectProjectCounts(s));
  const open = useSelector((s) => selectOpenTasks(s));
  const [customising, setCustomising] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const todayCount = open.filter((x) => isDueByToday(x, today)).length;
  // Open to-dos written in documents.
  const docTodos = useSelector((s) =>
    s.memo('remTodoCount', [s.collectionVersion('rems')], () =>
      s.all('rems').reduce((n, r) => n + (r.todo === 'unfinished' ? 1 : 0), 0),
    ),
  );
  const overdue = open.some((x) => isOverdue(x, today));
  const isActive = (path: string): boolean => location.pathname === path;
  const items = orderedItems(TASK_NAV_DEFAULT, settings.sidebar).filter(
    (i) =>
      !i.hidden &&
      (i.id !== 'focus' || feature('focus')) &&
      (i.id !== 'habits' || feature('habits')),
  );

  const entry = (id: string): ReactNode => {
    switch (id) {
      case 'search':
        return (
          <button key={id} className="nav-item" onClick={() => modals.open({ kind: 'search' })}>
            <Search size={17} /> {t('Search')} <span className="nav-count kbd">⌘K</span>
          </button>
        );
      case 'inbox':
        return (
          <button
            key={id}
            className={`nav-item${isActive('/tasks/inbox') ? ' active' : ''}`}
            onClick={() => go('/tasks/inbox')}
          >
            <Inbox size={17} /> {t('Inbox')}
            {(counts.get(INBOX_ID) ?? 0) > 0 && (
              <span className="nav-count">{counts.get(INBOX_ID)}</span>
            )}
          </button>
        );
      case 'today':
        return (
          <button
            key={id}
            className={`nav-item${isActive('/tasks/today') ? ' active' : ''}`}
            onClick={() => go('/tasks/today')}
          >
            <Sun size={17} /> {t('Today')}
            {todayCount > 0 && (
              <span className={`nav-count${overdue ? ' nav-count-danger' : ''}`}>{todayCount}</span>
            )}
          </button>
        );
      case 'upcoming':
        return (
          <button
            key={id}
            className={`nav-item${isActive('/tasks/upcoming') ? ' active' : ''}`}
            onClick={() => go('/tasks/upcoming')}
          >
            <CalendarDays size={17} /> {t('Upcoming')}
          </button>
        );
      case 'labels':
        return (
          <button
            key={id}
            className={`nav-item${isActive('/tasks/labels') || location.pathname.startsWith('/tasks/label/') ? ' active' : ''}`}
            onClick={() => go('/tasks/labels')}
          >
            <Tag size={17} /> {t('Filters & Labels')}
          </button>
        );
      case 'focus':
        return (
          <button key={id} className="nav-item" onClick={() => go('/focus')}>
            <Target size={17} /> {t('Focus')}
          </button>
        );
      case 'documents':
        return (
          <button
            key={id}
            className={`nav-item${isActive('/tasks/documents') ? ' active' : ''}`}
            onClick={() => go('/tasks/documents')}
          >
            <FileCheck size={17} /> {t('From documents')}
            {docTodos > 0 && <span className="nav-count">{docTodos}</span>}
          </button>
        );
      case 'habits':
        return (
          <button key={id} className="nav-item" onClick={() => go('/habits')}>
            <Repeat2 size={17} /> {t('Habits')}
          </button>
        );
      default:
        return (
          <div key={id} className="task-projects">
            <div className="sidebar-section-title tasks-projects-head">
              <span>{t('My projects')}</span>
              <button
                className="icon-btn"
                aria-label={t('New project')}
                title={t('New project')}
                onClick={async () => {
                  const name = await dialogs.prompt({ title: t('New project') });
                  if (name?.trim()) {
                    const p = app.tasks.addProject(name);
                    go(`/tasks/project/${p.id}`);
                  }
                }}
              >
                <Plus size={15} />
              </button>
            </div>
            {projects
              .filter((p) => !p.inbox)
              .map((p) => (
                <button
                  key={p.id}
                  draggable
                  className={`nav-item${isActive(`/tasks/project/${p.id}`) ? ' active' : ''}${over === p.id ? ' drop-before' : ''}`}
                  onClick={() => go(`/tasks/project/${p.id}`)}
                  onDragStart={() => setDragging(p.id)}
                  onDragEnd={() => (setDragging(null), setOver(null))}
                  onDragOver={(e) => {
                    if (!dragging || dragging === p.id) return;
                    e.preventDefault();
                    setOver(p.id);
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragging) app.tasks.moveProject(dragging, p.id);
                    setDragging(null);
                    setOver(null);
                  }}
                >
                  <span className="nav-icon-slot">
                    <ProjectDot color={p.color} />
                  </span>
                  <span className="ellipsis">{p.name}</span>
                  {(counts.get(p.id) ?? 0) > 0 && (
                    <span className="nav-count">{counts.get(p.id)}</span>
                  )}
                </button>
              ))}
          </div>
        );
    }
  };

  return (
    <nav className="sidebar-scroll">
      <div className="tasks-add-row">
        <button className="nav-item tasks-add-btn" onClick={() => openQuickAdd({})}>
          <Plus size={17} /> {t('Add task')} <span className="nav-count kbd">Q</span>
        </button>
        <button
          className="icon-btn"
          title={t('Customise the sidebar')}
          aria-label={t('Customise the sidebar')}
          onClick={() => setCustomising(true)}
        >
          <SlidersHorizontal size={15} />
        </button>
      </div>
      {items.map((i) => entry(i.id))}
      {customising && (
        <CustomiseList
          title={t('Customise the sidebar')}
          hint={t('Choose the order of the entries and hide what you do not need.')}
          defaults={TASK_NAV_DEFAULT}
          own={settings.sidebar}
          label={navLabel}
          onChange={(sidebar) => app.tasks.updateSettings({ sidebar })}
          onClose={() => setCustomising(false)}
        />
      )}
    </nav>
  );
}
