/**
 * Appearance: colour profiles (palettes), accent colour, contrast, dialog
 * backdrop, corner radius, font and text size - configurable separately for
 * RemCraft and TaskCraft (or shared). The resolved profile is applied as CSS
 * variables on `<html>`, so every component follows without changes.
 */
import { useEffect } from 'react';
import type { AppearanceProfile, AppearanceSettings, Settings } from '@core/model/types';
import { t } from '@core/i18n';

/** Surface and text colours of one mode. */
export interface PaletteColors {
  bg: string;
  bgElevated: string;
  bgSunken: string;
  sidebar: string;
  surface: string;
  surfaceHover: string;
  surfaceActive: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textFaint: string;
}

/** A colour profile with a dark and a light variant and its own accent. */
export interface Palette {
  id: string;
  name: () => string;
  accent: string;
  dark: PaletteColors;
  light: PaletteColors;
}

/** Shorthand to build palette colours. */
function c(
  bg: string,
  bgElevated: string,
  bgSunken: string,
  sidebar: string,
  surface: string,
  surfaceHover: string,
  surfaceActive: string,
  border: string,
  borderStrong: string,
  text: string,
  textMuted: string,
  textFaint: string,
): PaletteColors {
  return {
    bg,
    bgElevated,
    bgSunken,
    sidebar,
    surface,
    surfaceHover,
    surfaceActive,
    border,
    borderStrong,
    text,
    textMuted,
    textFaint,
  };
}

/** All colour profiles. */
export const PALETTES: Palette[] = [
  {
    id: 'remcraft',
    name: () => t('RemCraft (indigo night)'),
    accent: '#5b6cff',
    dark: c(
      '#1f2030',
      '#26273a',
      '#191a28',
      '#181926',
      '#2a2b3f',
      '#33344a',
      '#3b3d57',
      '#393b52',
      '#4a4c66',
      '#e8e8f2',
      '#a3a4bb',
      '#75778f',
    ),
    light: c(
      '#ffffff',
      '#ffffff',
      '#f5f6fa',
      '#f4f5f9',
      '#f1f2f7',
      '#e8e9f1',
      '#dfe1ec',
      '#e0e2ea',
      '#c9ccd9',
      '#1d1e2c',
      '#5f6178',
      '#8f91a6',
    ),
  },
  {
    id: 'todoist',
    name: () => t('Todoist (charcoal)'),
    accent: '#dc4c3e',
    dark: c(
      '#1e1e1e',
      '#282828',
      '#181818',
      '#282828',
      '#2c2c2c',
      '#363636',
      '#3d3d3d',
      '#333333',
      '#444444',
      '#ffffffde',
      '#b3b3b3',
      '#808080',
    ),
    light: c(
      '#ffffff',
      '#ffffff',
      '#fafafa',
      '#fcfaf8',
      '#f5f5f5',
      '#eeeeee',
      '#ffefe5',
      '#e6e6e6',
      '#d1d1d1',
      '#202020',
      '#666666',
      '#999999',
    ),
  },
  {
    id: 'graphite',
    name: () => t('Graphite (neutral grey)'),
    accent: '#8b9cff',
    dark: c(
      '#18191b',
      '#202124',
      '#131416',
      '#141517',
      '#232427',
      '#2c2d31',
      '#35363b',
      '#2e3034',
      '#404247',
      '#ececee',
      '#a1a3a8',
      '#6f7177',
    ),
    light: c(
      '#fbfbfc',
      '#ffffff',
      '#f2f3f5',
      '#f2f3f5',
      '#eef0f2',
      '#e6e8eb',
      '#dcdfe3',
      '#e1e4e8',
      '#c6cbd1',
      '#16181b',
      '#5a5f66',
      '#8a9098',
    ),
  },
  {
    id: 'midnight',
    name: () => t('Midnight (OLED black)'),
    accent: '#4f8cff',
    dark: c(
      '#000000',
      '#0d0e12',
      '#000000',
      '#07080b',
      '#111318',
      '#191c22',
      '#21252d',
      '#1d2027',
      '#2c313a',
      '#f2f4f8',
      '#9aa1ad',
      '#68707c',
    ),
    light: c(
      '#ffffff',
      '#ffffff',
      '#f6f8fb',
      '#f3f6fa',
      '#eef2f7',
      '#e5eaf1',
      '#d9e0ea',
      '#dde3ea',
      '#c3ccd8',
      '#0f1520',
      '#4f5b6c',
      '#8693a5',
    ),
  },
  {
    id: 'nord',
    name: () => t('Nord (arctic)'),
    accent: '#88c0d0',
    dark: c(
      '#2e3440',
      '#353c4a',
      '#292e39',
      '#272c36',
      '#3b4252',
      '#434c5e',
      '#4c566a',
      '#434c5e',
      '#4c566a',
      '#eceff4',
      '#c0c8d6',
      '#8a94a8',
    ),
    light: c(
      '#eceff4',
      '#f5f7fa',
      '#e5e9f0',
      '#e5e9f0',
      '#e5e9f0',
      '#d8dee9',
      '#cdd4e0',
      '#d8dee9',
      '#c0c8d6',
      '#2e3440',
      '#4c566a',
      '#7b869c',
    ),
  },
  {
    id: 'sepia',
    name: () => t('Paper (warm)'),
    accent: '#c26d3a',
    dark: c(
      '#24201b',
      '#2c2721',
      '#1e1a16',
      '#1d1915',
      '#312b24',
      '#3a332b',
      '#443c32',
      '#3b342c',
      '#4d453a',
      '#efe6d8',
      '#bdb09d',
      '#8a7f6f',
    ),
    light: c(
      '#f8f3ea',
      '#fffdf8',
      '#f1eadd',
      '#f1eadd',
      '#eee5d6',
      '#e6dccb',
      '#ddd1bd',
      '#e3d9c8',
      '#cfc1aa',
      '#2d261d',
      '#6b5f4e',
      '#9a8c78',
    ),
  },
  {
    id: 'forest',
    name: () => t('Forest (green)'),
    accent: '#3fbf7f',
    dark: c(
      '#18211d',
      '#1f2a25',
      '#131b17',
      '#141c18',
      '#22302a',
      '#2a3a33',
      '#33453d',
      '#2c3b34',
      '#3b4d45',
      '#e7f0ea',
      '#a3b5aa',
      '#72867a',
    ),
    light: c(
      '#fbfdfb',
      '#ffffff',
      '#f1f6f2',
      '#eff5f0',
      '#ecf3ee',
      '#e2ece5',
      '#d6e4da',
      '#dde8e0',
      '#c2d4c7',
      '#14201a',
      '#55685c',
      '#86998d',
    ),
  },
];

/** Accent presets. */
export const ACCENTS = [
  '#dc4c3e',
  '#5b6cff',
  '#3b82f6',
  '#14b8a6',
  '#22a06b',
  '#f08c00',
  '#8b5cf6',
  '#e05194',
  '#8a8f98',
];

/** Fonts (system stacks, no downloads). */
export const FONTS: Record<
  NonNullable<AppearanceProfile['font']>,
  { name: () => string; stack: string }
> = {
  system: {
    name: () => t('System'),
    stack:
      "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  },
  inter: {
    name: () => 'Inter',
    stack:
      "'Inter', 'Inter Variable', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  rounded: {
    name: () => t('Rounded'),
    stack:
      "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Varela Round', 'Quicksand', system-ui, sans-serif",
  },
  serif: {
    name: () => t('Serif'),
    stack: "ui-serif, 'Iowan Old Style', 'Charter', 'Georgia', 'Cambria', 'Times New Roman', serif",
  },
  mono: {
    name: () => t('Monospace'),
    stack: "ui-monospace, 'SFMono-Regular', 'JetBrains Mono', 'Menlo', 'Consolas', monospace",
  },
};

/** Which app a profile belongs to. */
export type AppKey = 'remcraft' | 'taskcraft';

/** Defaults per app: RemCraft keeps its look, TaskCraft looks like Todoist. */
export function defaultProfile(app: AppKey, theme: Settings['theme']): Required<AppearanceProfile> {
  return app === 'taskcraft'
    ? {
        palette: 'todoist',
        mode: theme,
        accent: '#dc4c3e',
        contrast: 'normal',
        backdrop: 0.5,
        corners: 'medium',
        font: 'system',
        textSize: 'normal',
      }
    : {
        palette: 'remcraft',
        mode: theme,
        accent: '#5b6cff',
        contrast: 'normal',
        backdrop: 0.5,
        corners: 'medium',
        font: 'inter',
        textSize: 'normal',
      };
}

/**
 * Effective profile of an app.
 *
 * Args:
 *   settings: Appearance settings.
 *   app: The app shown.
 *   theme: Legacy theme setting (default mode).
 */
export function resolveProfile(
  settings: AppearanceSettings | undefined,
  app: AppKey,
  theme: Settings['theme'],
): Required<AppearanceProfile> {
  const source: AppKey = settings?.shared ? 'remcraft' : app;
  return { ...defaultProfile(source, theme), ...settings?.[source] };
}

/** Mixes two colours (CSS `color-mix`). */
function mix(a: string, b: string, pct: number): string {
  return `color-mix(in srgb, ${a} ${pct}%, ${b})`;
}

/**
 * CSS variables of a profile.
 *
 * Args:
 *   profile: The resolved profile.
 *   dark: Dark mode (after resolving "system").
 */
export function profileVariables(
  profile: Required<AppearanceProfile>,
  dark: boolean,
): Record<string, string> {
  const palette = PALETTES.find((p) => p.id === profile.palette) ?? PALETTES[0]!;
  const col = dark ? palette.dark : palette.light;
  const accent = profile.accent || palette.accent;
  const vars: Record<string, string> = {
    '--bg': col.bg,
    '--bg-elevated': col.bgElevated,
    '--bg-sunken': col.bgSunken,
    '--sidebar': col.sidebar,
    '--surface': col.surface,
    '--surface-hover': col.surfaceHover,
    '--surface-active': col.surfaceActive,
    '--border': col.border,
    '--border-strong': col.borderStrong,
    '--text': col.text,
    '--text-muted': col.textMuted,
    '--text-faint': col.textFaint,
    '--accent': accent,
    '--accent-hover': mix(accent, dark ? '#ffffff' : '#000000', 85),
    '--accent-soft': mix(accent, 'transparent', dark ? 20 : 13),
    '--accent-text': '#ffffff',
    '--cloze': mix(accent, dark ? '#ffffff' : '#000000', 85),
    '--cloze-bg': mix(accent, 'transparent', 22),
    '--ref': mix(accent, dark ? '#ffffff' : '#000000', 75),
    '--banner': mix(accent, '#000000', 70),
  };
  // Contrast: pull secondary text and lines towards the background or the text.
  if (profile.contrast === 'high') {
    vars['--text'] = dark ? '#ffffff' : '#000000';
    vars['--text-muted'] = mix(col.text, col.textMuted, 55);
    vars['--text-faint'] = mix(col.text, col.textFaint, 45);
    vars['--border'] = col.borderStrong;
    vars['--border-strong'] = mix(col.text, col.borderStrong, 30);
  } else if (profile.contrast === 'low') {
    vars['--text'] = mix(col.text, col.bg, 85);
    vars['--text-muted'] = mix(col.textMuted, col.bg, 80);
    vars['--text-faint'] = mix(col.textFaint, col.bg, 75);
    vars['--border'] = mix(col.border, col.bg, 70);
  }
  // Backdrop behind dialogs: dim and blur.
  const b = Math.min(1, Math.max(0, profile.backdrop));
  vars['--backdrop'] = `rgb(0 0 0 / ${(0.1 + 0.75 * b).toFixed(2)})`;
  vars['--backdrop-blur'] = `${Math.round(b * 10)}px`;
  // Corners.
  const radius = { sharp: [2, 3, 4], medium: [6, 8, 12], round: [10, 14, 20] }[profile.corners];
  vars['--radius-sm'] = `${radius[0]}px`;
  vars['--radius'] = `${radius[1]}px`;
  vars['--radius-lg'] = `${radius[2]}px`;
  vars['--font'] = FONTS[profile.font]?.stack ?? FONTS.system.stack;
  vars['--font-size'] = { small: '14px', normal: '15px', large: '16.5px' }[profile.textSize];
  return vars;
}

/** Variables written last time (removed before writing new ones). */
let applied: string[] = [];

/**
 * Applies a profile to `<html>`.
 *
 * Args:
 *   profile: Resolved profile.
 *   app: App shown (class `app-<id>` on `<html>`).
 */
export function applyProfile(profile: Required<AppearanceProfile>, app: AppKey): () => void {
  const root = document.documentElement;
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  const write = (): void => {
    const dark = profile.mode === 'system' ? Boolean(media?.matches) : profile.mode === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.app = app;
    for (const k of applied) root.style.removeProperty(k);
    const vars = profileVariables(profile, dark);
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    applied = Object.keys(vars);
    // Browser UI colour (address bar on phones).
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--sidebar']!);
  };
  write();
  media?.addEventListener?.('change', write);
  return () => media?.removeEventListener?.('change', write);
}

/**
 * Keeps `<html>` in sync with the profile of the current app.
 *
 * Args:
 *   settings: Appearance settings.
 *   app: App shown.
 *   theme: Legacy theme setting.
 */
export function useAppearance(
  settings: AppearanceSettings | undefined,
  app: AppKey,
  theme: Settings['theme'],
): void {
  const profile = resolveProfile(settings, app, theme);
  const key = JSON.stringify(profile);
  useEffect(
    () => applyProfile(profile, app),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, app],
  );
}
