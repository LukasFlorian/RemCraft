/**
 * Top of the sidebar: the current app (RemCraft or TaskCraft). A click opens
 * the switcher; each app remembers where you were (per device).
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Check, ChevronDown } from 'lucide-react';
import { feature } from '../app/channel';
import { Menu } from '../components/Menu';
import type { MenuEntry } from '../components/Menu';
import { t } from '@core/i18n';

/** The apps. */
export type AppId = 'remcraft' | 'taskcraft';

/** Storage key of the last route per app. */
const LAST_KEY = 'remcraft.lastRoute.';

/**
 * App a route belongs to.
 *
 * Args:
 *   pathname: Router path, e.g. "/tasks/today".
 */
export function appOf(pathname: string): AppId {
  return pathname === '/tasks' || pathname.startsWith('/tasks/') ? 'taskcraft' : 'remcraft';
}

/** The app of the current route. */
export function useCurrentApp(): AppId {
  return appOf(useLocation().pathname);
}

/** Logo of an app (small rounded square). */
export function AppLogo({ app, size = 24 }: { app: AppId; size?: number }): ReactNode {
  if (app === 'remcraft')
    return (
      <img
        className="sidebar-logo"
        src={`${import.meta.env.BASE_URL}favicon.svg`}
        alt=""
        style={{ width: size, height: size }}
      />
    );
  return (
    <span className="taskcraft-logo" style={{ width: size, height: size }} aria-hidden>
      <Check size={Math.round(size * 0.62)} strokeWidth={3} />
    </span>
  );
}

/** Reads the last route of an app (null when unknown). */
function lastRoute(app: AppId): string | null {
  try {
    return localStorage.getItem(LAST_KEY + app);
  } catch {
    return null;
  }
}

/** The app name with the switcher menu. */
export function AppSwitcher({ onNavigate }: { onNavigate?: () => void }): ReactNode {
  const location = useLocation();
  const navigate = useNavigate();
  const current = appOf(location.pathname);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  // Remember the route per app, so switching back returns there.
  useEffect(() => {
    try {
      localStorage.setItem(LAST_KEY + current, location.pathname + location.search);
    } catch {
      // Private mode: switching starts at the app's home.
    }
  }, [current, location.pathname, location.search]);

  const name = current === 'remcraft' ? 'RemCraft' : 'TaskCraft';
  if (!feature('taskcraft'))
    return (
      <span className="app-switcher static">
        <AppLogo app="remcraft" />
        <span className="sidebar-title ellipsis">RemCraft</span>
      </span>
    );

  const open = (app: AppId): void => {
    if (app !== current) navigate(lastRoute(app) ?? (app === 'taskcraft' ? '/tasks' : '/'));
    onNavigate?.();
  };
  const entry = (app: AppId, title: string, hint: string): MenuEntry => ({
    label: (
      <span className="app-switch-entry">
        <AppLogo app={app} size={30} />
        <span>
          <strong>{title}</strong>
          <span className="faint">{hint}</span>
        </span>
      </span>
    ),
    hint: app === current ? <Check size={15} /> : app === 'remcraft' ? '⌥1' : '⌥2',
    onSelect: () => open(app),
  });

  return (
    <>
      <button
        className={`app-switcher${anchor ? ' open' : ''}`}
        aria-haspopup="menu"
        aria-label={t('Switch app ({name})', { name })}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <AppLogo app={current} />
        <span className="sidebar-title ellipsis">{name}</span>
        <ChevronDown size={14} className="faint" />
      </button>
      {anchor && (
        <Menu
          anchor={anchor}
          onClose={() => setAnchor(null)}
          entries={[
            entry('remcraft', 'RemCraft', t('Notes, flashcards, lectures')),
            entry('taskcraft', 'TaskCraft', t('Tasks, projects, day plan')),
          ]}
        />
      )}
    </>
  );
}

/**
 * Global shortcuts ⌥1 / ⌥2 to switch apps.
 *
 * Returns:
 *   Handler for keydown events.
 */
export function useAppShortcuts(): void {
  const navigate = useNavigate();
  useEffect(() => {
    if (!feature('taskcraft')) return;
    const onKey = (e: KeyboardEvent): void => {
      if (!e.altKey || e.metaKey || e.ctrlKey) return;
      const app: AppId | null =
        e.code === 'Digit1' ? 'remcraft' : e.code === 'Digit2' ? 'taskcraft' : null;
      if (!app) return;
      e.preventDefault();
      navigate(lastRoute(app) ?? (app === 'taskcraft' ? '/tasks' : '/'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);
}
