/**
 * Bottom of the sidebar: the account (avatar, name, sync state). A click
 * opens a menu with settings, sync, backup, release notes, the other release
 * channel, legal notice and sign-out.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  ChevronUp,
  Download,
  FlaskConical,
  LogIn,
  LogOut,
  RefreshCw,
  Scale,
  Settings,
  Sparkles,
  User,
} from 'lucide-react';
import { useAccount, useApp } from '../app/context';
import { CHANNEL, otherChannelUrl } from '../app/channel';
import { Menu } from '../components/Menu';
import type { MenuEntry } from '../components/Menu';
import { useDialogs } from '../components/Confirm';
import { useToast } from '../components/Toast';
import { downloadText } from '../hooks/useFilePicker';
import { selectSettings } from '@data/selectors';
import { useSelector } from '../app/context';
import { showWhatsNew } from '../whatsnew/WhatsNew';
import { useOpenSettings } from '../pages/settings/SettingsPage';
import { t } from '@core/i18n';

/**
 * Short display name of an account: the part of the e-mail before the "@".
 *
 * Args:
 *   email: E-mail address (null when signed out).
 */
export function accountName(email: string | null | undefined): string {
  return email ? email.split('@')[0]! : t('Local only');
}

/**
 * Two letters for the avatar ("lukas.f.richter" → "LF").
 *
 * Args:
 *   name: Display name.
 */
export function initials(name: string): string {
  const parts = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters = parts.length >= 2 ? parts[0]![0]! + parts[1]![0]! : (parts[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

/** The account row with its menu. */
export function AccountMenu({ onNavigate }: { onNavigate?: () => void }): ReactNode {
  const app = useApp();
  const navigate = useNavigate();
  const account = useAccount();
  const dialogs = useDialogs();
  const toast = useToast();
  const betaTester = useSelector((s) => selectSettings(s).betaTester ?? false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const openSettings = useOpenSettings();
  const name = accountName(account.user?.email);
  const go = (path: string): void => {
    navigate(path);
    onNavigate?.();
  };
  const state = !account.configured
    ? t('This device only')
    : !account.user
      ? t('Not signed in')
      : account.sync.error
        ? t('Sync error')
        : account.sync.pending > 0
          ? t('Changes waiting')
          : t('Synchronised');

  const entries: MenuEntry[] = [
    {
      heading: <span className="account-menu-email">{account.user?.email ?? t('Local only')}</span>,
    },
    {
      label: t('Settings'),
      icon: <Settings size={15} />,
      hint: '⌘,',
      onSelect: () => openSettings(),
    },
    ...(account.user
      ? [
          {
            label: t('Sync now'),
            icon: <RefreshCw size={15} />,
            onSelect: () => void app.syncNow().then(() => toast(t('Synchronised'))),
          },
        ]
      : [
          {
            label: account.configured ? t('Sign in') : t('Set up sync'),
            icon: <LogIn size={15} />,
            onSelect: () => openSettings('account'),
          },
        ]),
    {
      label: t('Export backup'),
      icon: <Download size={15} />,
      onSelect: () =>
        downloadText(
          `remcraft-backup-${new Date().toISOString().slice(0, 10)}.json`,
          JSON.stringify(app.io.exportBackup()),
          'application/json',
        ),
    },
    { label: t("What's new"), icon: <Sparkles size={15} />, onSelect: showWhatsNew },
    { separator: true },
    ...(CHANNEL === 'beta' || betaTester
      ? [
          {
            label:
              CHANNEL === 'beta' ? t('Switch to the stable version') : t('Open the beta version'),
            icon: <FlaskConical size={15} />,
            onSelect: () => window.location.assign(otherChannelUrl()),
          },
        ]
      : []),
    { label: t('Legal notice & privacy'), icon: <Scale size={15} />, onSelect: () => go('/legal') },
    ...(account.user
      ? [
          { separator: true } as const,
          {
            label: t('Sign out'),
            icon: <LogOut size={15} />,
            danger: true,
            onSelect: () =>
              void (async () => {
                const clear = await dialogs.confirm({
                  title: t('Sign out'),
                  message: t(
                    'Remove the local copy of your notes from this device? Choose “Sign out & clear” on shared devices. Your data stays safe in the cloud.',
                  ),
                  confirmLabel: t('Sign out & clear'),
                  danger: true,
                });
                await app.signOut(clear);
              })(),
          },
        ]
      : []),
  ];

  return (
    <>
      <button
        className={`account-row${anchor ? ' open' : ''}`}
        aria-label={t('Account and settings')}
        aria-haspopup="menu"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <span className="account-avatar" aria-hidden>
          {account.user ? initials(name) : <User size={16} />}
        </span>
        <span className="account-text">
          <span className="account-name ellipsis">{name}</span>
          <span className="account-state">
            {account.configured && account.user && (
              <span className={`sync-dot ${account.sync.state}`} aria-hidden />
            )}
            {state}
          </span>
        </span>
        <ChevronUp size={15} className="account-chevron" />
      </button>
      {anchor && <Menu anchor={anchor} entries={entries} onClose={() => setAnchor(null)} />}
    </>
  );
}
