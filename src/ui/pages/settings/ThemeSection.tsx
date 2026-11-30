/**
 * Theme settings: colour profile, light/dark, accent colour, contrast,
 * backdrop strength, corners, font and text size - for RemCraft and
 * TaskCraft separately, or one shared scheme for both.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import type { AppearanceProfile } from '@core/model/types';
import { selectSettings } from '@data/selectors';
import { useApp, useSelector } from '../../app/context';
import { feature } from '../../app/channel';
import { Switch } from '../../components/Controls';
import { useCurrentApp } from '../../layout/AppSwitcher';
import { ACCENTS, FONTS, PALETTES, resolveProfile } from '../../theme/appearance';
import type { AppKey } from '../../theme/appearance';
import { t } from '@core/i18n';

/** A labelled row of the theme settings. */
function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}): ReactNode {
  return (
    <div className="theme-row">
      <div className="theme-row-label">
        <strong>{label}</strong>
        {hint && <span className="faint">{hint}</span>}
      </div>
      <div className="theme-row-control">{children}</div>
    </div>
  );
}

/** Segmented control for a profile option. */
function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  label: string;
}): ReactNode {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([id, name]) => (
        <button
          key={id}
          role="radio"
          aria-checked={value === id}
          className={value === id ? 'active' : ''}
          onClick={() => onChange(id)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** The theme section. */
export function ThemeSection(): ReactNode {
  const app = useApp();
  const settings = useSelector(selectSettings);
  const current = useCurrentApp();
  const appearance = settings.appearance ?? {};
  const shared = Boolean(appearance.shared);
  const [target, setTarget] = useState<AppKey>(feature('taskcraft') ? current : 'remcraft');
  const editing: AppKey = shared ? 'remcraft' : target;
  const profile = resolveProfile(appearance, editing, settings.theme);

  /** Writes profile fields of the app being edited. */
  const set = (patch: Partial<AppearanceProfile>): void => {
    const next = { ...appearance, [editing]: { ...appearance[editing], ...patch } };
    app.settings.update({
      appearance: next,
      ...(patch.mode && editing === 'remcraft' ? { theme: patch.mode } : {}),
    });
  };
  const other: AppKey = editing === 'remcraft' ? 'taskcraft' : 'remcraft';
  const appName = (k: AppKey): string => (k === 'remcraft' ? 'RemCraft' : 'TaskCraft');

  return (
    <div className="theme-settings">
      {feature('taskcraft') && (
        <div className="theme-scope">
          {!shared && (
            <Segmented
              label={t('App')}
              value={target}
              options={[
                ['remcraft', 'RemCraft'],
                ['taskcraft', 'TaskCraft'],
              ]}
              onChange={setTarget}
            />
          )}
          <Switch
            checked={shared}
            onChange={(v) => app.settings.update({ appearance: { ...appearance, shared: v } })}
            label={t('Use the same scheme for both apps')}
          />
        </div>
      )}

      <Row label={t('Mode')}>
        <Segmented
          label={t('Mode')}
          value={profile.mode}
          options={[
            ['dark', t('Dark')],
            ['light', t('Light')],
            ['system', t('System')],
          ]}
          onChange={(mode) => set({ mode })}
        />
      </Row>

      <Row label={t('Colour profile')}>
        <div className="palette-grid">
          {PALETTES.map((p) => {
            const dark = profile.mode !== 'light';
            const col = dark ? p.dark : p.light;
            const active = profile.palette === p.id;
            return (
              <button
                key={p.id}
                className={`palette-card${active ? ' active' : ''}`}
                aria-pressed={active}
                onClick={() => set({ palette: p.id, accent: p.accent })}
              >
                <span
                  className="palette-preview"
                  style={{ background: col.bg, borderColor: col.border }}
                >
                  <span className="palette-side" style={{ background: col.sidebar }} />
                  <span className="palette-lines">
                    <span style={{ background: col.text }} />
                    <span style={{ background: col.textMuted }} />
                    <span style={{ background: p.accent }} />
                  </span>
                </span>
                <span className="palette-name">
                  {active && <Check size={13} />} {p.name()}
                </span>
              </button>
            );
          })}
        </div>
      </Row>

      <Row label={t('Accent colour')}>
        <div className="accent-row">
          {ACCENTS.map((a) => (
            <button
              key={a}
              className={`accent-swatch${profile.accent.toLowerCase() === a ? ' active' : ''}`}
              style={{ background: a }}
              aria-label={t('Accent colour {color}', { color: a })}
              onClick={() => set({ accent: a })}
            />
          ))}
          <label className="accent-custom" title={t('Own colour')}>
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(profile.accent) ? profile.accent : '#5b6cff'}
              aria-label={t('Own colour')}
              onChange={(e) => set({ accent: e.target.value })}
            />
          </label>
        </div>
      </Row>

      <Row label={t('Contrast')}>
        <Segmented
          label={t('Contrast')}
          value={profile.contrast}
          options={[
            ['low', t('Soft')],
            ['normal', t('Normal')],
            ['high', t('High')],
          ]}
          onChange={(contrast) => set({ contrast })}
        />
      </Row>

      <Row label={t('Backdrop')} hint={t('How much the app is dimmed and blurred behind dialogs.')}>
        <div className="row" style={{ gap: 10 }}>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={profile.backdrop}
            aria-label={t('Backdrop')}
            onChange={(e) => set({ backdrop: Number(e.target.value) })}
          />
          <span className="faint">{Math.round(profile.backdrop * 100)}%</span>
        </div>
      </Row>

      <Row label={t('Corners')}>
        <Segmented
          label={t('Corners')}
          value={profile.corners}
          options={[
            ['sharp', t('Sharp')],
            ['medium', t('Medium')],
            ['round', t('Round')],
          ]}
          onChange={(corners) => set({ corners })}
        />
      </Row>

      <Row label={t('Font')}>
        <div className="font-grid">
          {(Object.keys(FONTS) as NonNullable<AppearanceProfile['font']>[]).map((f) => (
            <button
              key={f}
              className={`font-card${profile.font === f ? ' active' : ''}`}
              style={{ fontFamily: FONTS[f].stack }}
              aria-pressed={profile.font === f}
              onClick={() => set({ font: f })}
            >
              <span className="font-sample">Aa</span>
              {FONTS[f].name()}
            </button>
          ))}
        </div>
      </Row>

      <Row label={t('Text size')}>
        <Segmented
          label={t('Text size')}
          value={profile.textSize}
          options={[
            ['small', t('Small')],
            ['normal', t('Normal')],
            ['large', t('Large')],
          ]}
          onChange={(textSize) => set({ textSize })}
        />
      </Row>

      <div className="theme-actions">
        {feature('taskcraft') && !shared && (
          <button
            className="btn btn-sm"
            onClick={() =>
              app.settings.update({
                appearance: { ...appearance, [other]: { ...appearance[editing] } },
              })
            }
          >
            <Copy size={14} /> {t('Use this scheme for {app} too', { app: appName(other) })}
          </button>
        )}
        <button
          className="btn btn-sm btn-ghost"
          onClick={() =>
            app.settings.update({ appearance: { ...appearance, [editing]: undefined } })
          }
        >
          <RotateCcw size={14} /> {t('Reset to default')}
        </button>
      </div>
    </div>
  );
}
