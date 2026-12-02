/**
 * Release channels and feature flags.
 *
 * RemCraft is deployed twice from `main`: the stable app at `/<repo>/` and a
 * beta app at `/<repo>/beta/` (`VITE_CHANNEL=beta`). New user-facing features
 * are registered here with status `beta`: they are merged into `main` once
 * the automated tests pass, but only the beta app shows them. After people
 * tested them for a while, the status becomes `stable` (plus a release note)
 * and the stable app shows them too. See docs/development.md → "Beta channel".
 */
import { t } from '@core/i18n';

/** Deployment channel of this build. */
export type Channel = 'stable' | 'beta';

/** Status of a feature. */
export type FeatureStatus = 'beta' | 'stable';

/** A feature behind a flag. */
export interface FeatureInfo {
  status: FeatureStatus;
  /** Name shown to beta testers. */
  title: string;
  /** One sentence for beta testers: what to try. */
  description: string;
}

/** All flagged features. Promote by setting `status: 'stable'`. */
export const FEATURES = {
  habits: {
    status: 'stable',
    title: t('Habits'),
    description: t(
      'Habits with a year grid, goals per day/week/month, streaks, statistics, notes, reminders and share cards.',
    ),
  },
  fileDrop: {
    status: 'stable',
    title: t('Drag files in'),
    description: t(
      'Simply drag PDFs, cards (.cards.json), Markdown, CSV, shares, images and other files into the sidebar, onto folders, documents or an open lecture.',
    ),
  },
  focus: {
    status: 'stable',
    title: t('Focus timer'),
    description: t(
      'Pomodoro routines with breaks, alarm, categories, a timeline and statistics. A running session shows as a status bar you can drag to any screen edge.',
    ),
  },
  taskcraft: {
    status: 'beta',
    title: t('TaskCraft'),
    description: t(
      'A task manager inside RemCraft (switch apps at the top of the sidebar): inbox, today, projects, quick add with date recognition. Today shows what to study, your habits and exams; tasks link to documents and to the focus timer. Work in progress.',
    ),
  },
  remLabels: {
    status: 'beta',
    title: t('Labels for Rems'),
    description: t(
      'Rems carry labels: "Own notes" and "Imported" are assigned automatically, and you can add your own (Labels… in the command menu, or click a label). The notes of a slide show your own notes first and imported cards below.',
    ),
  },
  splitLayout: {
    status: 'beta',
    title: t('Split layout for lectures'),
    description: t(
      'Arrange the lecture widgets like editor groups in VS Code: drag a widget header onto another widget - near an edge splits that pane, the middle swaps them, the outer edges of the board span the whole side. Borders resize smoothly.',
    ),
  },
} satisfies Record<string, FeatureInfo>;

/** Name of a flagged feature. */
export type FeatureName = keyof typeof FEATURES;

/**
 * Whether a feature is available in a channel.
 *
 * Args:
 *   name: The feature.
 *   channel: The channel of the running build.
 */
export function isFeatureEnabled(name: FeatureName, channel: Channel): boolean {
  const info: FeatureInfo = FEATURES[name];
  return info.status === 'stable' || channel === 'beta';
}

/** Features that are only available in the beta channel. */
export function betaFeatures(): (FeatureInfo & { name: FeatureName })[] {
  return (Object.entries(FEATURES) as [FeatureName, FeatureInfo][])
    .filter(([, f]) => f.status === 'beta')
    .map(([name, f]) => ({ name, ...f }));
}

/**
 * Channel from a build-time value (`VITE_CHANNEL`).
 *
 * Args:
 *   value: The variable, e.g. "beta".
 */
export function parseChannel(value: string | undefined): Channel {
  return value === 'beta' ? 'beta' : 'stable';
}
