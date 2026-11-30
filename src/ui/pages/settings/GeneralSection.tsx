/**
 * General settings: language.
 */
import type { ReactNode } from 'react';
import { lang, t as tr } from '@core/i18n';
import type { Lang } from '@core/i18n';
import { useApp } from '../../app/context';
import { Field } from '../../components/Controls';
import { switchLanguage } from '../../app/LanguageSync';


/** Languages, each named in itself. */
const LANGUAGES: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'de', label: 'Deutsch' },
];

/** Language and theme. */
export function GeneralSection(): ReactNode {
  const app = useApp();
  return (
    <div className="card col" style={{ gap: 16 }}>
      <h2 className="card-title">{tr('Language')}</h2>
      <Field group label={tr('Language')}>
        <div
          className="segmented"
          style={{ maxWidth: 360 }}
          role="radiogroup"
          aria-label="Language / Sprache"
        >
          {LANGUAGES.map((l) => (
            <button
              key={l.id}
              role="radio"
              aria-checked={lang() === l.id}
              className={lang() === l.id ? 'active' : ''}
              onClick={() => switchLanguage(app, l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <p className="faint" style={{ margin: '6px 0 0', fontSize: 12.5 }}>
          {tr('Applies to all your devices; the app reloads once.')}
        </p>
      </Field>
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>
        {tr('Colours, fonts and the look of the interface: see Theme.')}
      </p>
    </div>
  );
}
