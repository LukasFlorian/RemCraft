/**
 * Settings as an overlay above the current page (like Todoist): a list of
 * sections with icons and a search on the left, the section on the right.
 * Opened with `?settings=<section>` on any route; `#/settings/<section>`
 * links redirect there.
 */
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeft,
  Tag,
  Bot,
  CalendarCheck,
  Database,
  FlaskConical,
  GraduationCap,
  Keyboard,
  Layers,
  Palette,
  Plug,
  Search,
  Settings as SettingsIcon,
  SlidersHorizontal,
  UserCircle,
  X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { feature } from '../../app/channel';
import { AccountSection } from './AccountSection';
import { AiSection } from './AiSection';
import { BetaSection } from './BetaSection';
import { DataSection } from './DataSection';
import { FlashcardSection } from './FlashcardSection';
import { GeneralSection } from './GeneralSection';
import { IntegrationsSection } from './IntegrationsSection';
import { LabelsSection } from './LabelsSection';
import { LectureSection } from './LectureSection';
import { SchedulerSection } from './SchedulerSection';
import { ShortcutsSection } from './ShortcutsSection';
import { TasksSection } from './TasksSection';
import { ThemeSection } from './ThemeSection';
import { t } from '@core/i18n';

/** One section of the settings. */
interface Section {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Group heading in the list. */
  group: string;
  /** Extra words found by the search. */
  keywords: string;
  render: () => ReactNode;
}

/** All sections (labels translated at call time). */
function sections(): Section[] {
  const general = t('General');
  const rc = 'RemCraft';
  const list: Section[] = [
    {
      id: 'account',
      label: t('Account & Sync'),
      icon: UserCircle,
      group: general,
      keywords: t('password sign out supabase delete account'),
      render: () => <AccountSection />,
    },
    {
      id: 'general',
      label: t('General'),
      icon: SettingsIcon,
      group: general,
      keywords: t('language english german'),
      render: () => <GeneralSection />,
    },
    {
      id: 'theme',
      label: t('Theme'),
      icon: Palette,
      group: general,
      keywords: t('colour profile dark light accent contrast font corners backdrop text size'),
      render: () => <ThemeSection />,
    },
    {
      id: 'shortcuts',
      label: t('Keyboard shortcuts'),
      icon: Keyboard,
      group: general,
      keywords: t('keys hotkeys'),
      render: () => <ShortcutsSection />,
    },
    {
      id: 'data',
      label: t('Import, Export & Data'),
      icon: Database,
      group: general,
      keywords: t('backup json markdown remnote anki'),
      render: () => <DataSection />,
    },
    {
      id: 'integrations',
      label: t('Integrations'),
      icon: Plug,
      group: general,
      keywords: t('todoist calendar'),
      render: () => <IntegrationsSection />,
    },
    {
      id: 'ai',
      label: t('AI (experimental)'),
      icon: Bot,
      group: general,
      keywords: t('claude openai api key model'),
      render: () => <AiSection />,
    },
    {
      id: 'beta',
      label: t('Beta version'),
      icon: FlaskConical,
      group: general,
      keywords: t('channel features'),
      render: () => <BetaSection />,
    },
    {
      id: 'flashcards',
      label: t('Flashcards'),
      icon: Layers,
      group: rc,
      keywords: t('daily goal practice cards'),
      render: () => <FlashcardSection />,
    },
    {
      id: 'schedulers',
      label: t('Schedulers'),
      icon: SlidersHorizontal,
      group: rc,
      keywords: t('fsrs sm-2 intervals'),
      render: () => <SchedulerSection />,
    },
    {
      id: 'lectures',
      label: t('Lectures'),
      icon: GraduationCap,
      group: rc,
      keywords: t('check-in away slides'),
      render: () => <LectureSection />,
    },
  ];
  if (feature('remLabels'))
    list.push({
      id: 'labels',
      label: t('Labels'),
      icon: Tag,
      group: rc,
      keywords: t('own notes imported tags mark'),
      render: () => <LabelsSection />,
    });
  if (feature('taskcraft'))
    list.push({
      id: 'tasks',
      label: t('Tasks'),
      icon: CalendarCheck,
      group: 'TaskCraft',
      keywords: t('start page quick add priorities sidebar menu'),
      render: () => <TasksSection />,
    });
  return list;
}

/** Key of the last page below the settings (to return to). */
const LAST_PAGE_KEY = 'remcraft.lastPage';

/** Remembers the current page (call on every non-settings route). */
export function rememberPage(path: string): void {
  try {
    sessionStorage.setItem(LAST_PAGE_KEY, path);
  } catch {
    // Private mode: settings links open above the start page.
  }
}

/** `#/settings/<section>`: opens the overlay above the last page. */
export function SettingsRedirect(): ReactNode {
  // Without a section the list is shown first (on phones).
  const { section = '' } = useParams();
  let last = '/';
  try {
    last = sessionStorage.getItem(LAST_PAGE_KEY) ?? '/';
  } catch {
    // Keep the start page.
  }
  const [path] = last.split('?');
  return <Navigate to={`${path}?settings=${encodeURIComponent(section)}`} replace />;
}

/** Opens the settings overlay on the current page. */
export function useOpenSettings(): (section?: string) => void {
  const navigate = useNavigate();
  const location = useLocation();
  return (section = '') => {
    const params = new URLSearchParams(location.search);
    params.set('settings', section);
    navigate({ pathname: location.pathname, search: `?${params}` });
  };
}

/** The overlay (renders nothing without `?settings=`). */
export function SettingsOverlay(): ReactNode {
  const [params, setParams] = useSearchParams();
  const sectionId = params.get('settings');
  const [query, setQuery] = useState('');
  // Phone: the list first, then a section (back arrow).
  const [showList, setShowList] = useState(!sectionId);
  const all = useMemo(() => (sectionId === null ? [] : sections()), [sectionId]);
  useEffect(() => setShowList(!sectionId), [sectionId === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = (): void => {
    const next = new URLSearchParams(params);
    next.delete('settings');
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if (sectionId === null) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || document.querySelectorAll('.modal-backdrop').length > 1) return;
      e.stopPropagation();
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (sectionId === null) return null;

  const current = all.find((s) => s.id === sectionId) ?? all[0]!;
  const q = query.trim().toLowerCase();
  const visible = q
    ? all.filter((s) => `${s.label} ${s.keywords} ${s.group}`.toLowerCase().includes(q))
    : all;
  const groups = [...new Set(visible.map((s) => s.group))];
  const open = (id: string): void => {
    const next = new URLSearchParams(params);
    next.set('settings', id);
    setParams(next, { replace: true });
    setShowList(false);
  };

  return createPortal(
    <div
      className="modal-backdrop settings-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        className={`settings-overlay${showList ? ' show-list' : ' show-content'}`}
        role="dialog"
        aria-modal="true"
        aria-label={t('Settings')}
      >
        <aside className="settings-side">
          <div className="settings-side-head">
            <h2>{t('Settings')}</h2>
            <button
              className="icon-btn settings-close-mobile"
              aria-label={t('Close')}
              onClick={close}
            >
              <X size={18} />
            </button>
          </div>
          <label className="settings-search">
            <Search size={15} />
            <input
              placeholder={t('Search')}
              value={query}
              aria-label={t('Search settings')}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <nav className="settings-list">
            {groups.map((g) => (
              <div key={g} className="settings-group">
                {groups.length > 1 && <div className="settings-group-title">{g}</div>}
                {visible
                  .filter((s) => s.group === g)
                  .map((s) => (
                    <button
                      key={s.id}
                      className={`settings-item${s.id === current.id ? ' active' : ''}`}
                      onClick={() => open(s.id)}
                    >
                      <s.icon size={18} /> {s.label}
                    </button>
                  ))}
              </div>
            ))}
            {visible.length === 0 && (
              <p className="faint settings-none">{t('No setting found.')}</p>
            )}
          </nav>
        </aside>
        <section className="settings-main">
          <header className="settings-main-head">
            <button
              className="icon-btn settings-back"
              aria-label={t('Back')}
              onClick={() => setShowList(true)}
            >
              <ArrowLeft size={18} />
            </button>
            <h2>{current.label}</h2>
            <span className="spacer" />
            <button className="icon-btn" aria-label={t('Close')} onClick={close}>
              <X size={20} />
            </button>
          </header>
          <div className="settings-main-body">{current.render()}</div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
