import { useEffect, useState } from 'react';
import { LOCALE_NATIVE_NAMES, SUPPORTED_LOCALES } from '../../shared/i18n';
import type { ShortcutInfo } from '../../shared/messages';
import type { LocalePreference, ThemePreference } from '../../shared/types';
import { useI18n } from '../../ui/useI18n';
import { sendBackgroundRequest, useSettings } from '../../ui/useSettings';

const THEMES: ThemePreference[] = ['system', 'light', 'dark', 'playful'];

export default function PreferencesSection() {
  const { settings, error: settingsError, updateSettings } = useSettings();
  const { t } = useI18n();
  const [shortcuts, setShortcuts] = useState<ShortcutInfo[]>([]);
  const [shortcutsLoading, setShortcutsLoading] = useState(true);
  const [shortcutsError, setShortcutsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void sendBackgroundRequest<ShortcutInfo[]>({ type: 'GET_SHORTCUTS' }).then((response) => {
      if (!active) return;
      if (response.ok) {
        setShortcuts(response.data);
        setShortcutsError(null);
      } else {
        setShortcutsError(response.error.message);
      }
      setShortcutsLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  function configureShortcuts() {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
    }
  }

  function shortcutLabel(shortcut: ShortcutInfo): string {
    const key = `shortcuts.${shortcut.name}`;
    const translated = t(key);
    return translated === key ? shortcut.description || shortcut.name : translated;
  }

  const error = settingsError ?? shortcutsError;
  const visibleShortcuts = shortcuts.filter((shortcut) => !shortcut.name.startsWith('_'));

  return (
    <section id="preferences" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">{t('preferences.title')}</h2>
          <p className="text-sm opacity-70">{t('preferences.subtitle')}</p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('preferences.theme')}</span>
            <select
              id="preference-theme"
              className="select select-bordered w-full"
              aria-label={t('preferences.theme')}
              value={settings.theme}
              onChange={(event) =>
                void updateSettings({ theme: event.target.value as ThemePreference })
              }
            >
              {THEMES.map((theme) => (
                <option key={theme} value={theme}>
                  {t(`theme.${theme}`)}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('preferences.language')}</span>
            <select
              id="preference-locale"
              className="select select-bordered w-full"
              aria-label={t('preferences.language')}
              value={settings.locale}
              onChange={(event) =>
                void updateSettings({ locale: event.target.value as LocalePreference })
              }
            >
              <option value="auto">{t('preferences.languageAuto')}</option>
              {SUPPORTED_LOCALES.map((locale) => (
                <option key={locale} value={locale}>
                  {LOCALE_NATIVE_NAMES[locale]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-3 rounded-box border border-base-300 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-medium">{t('preferences.shortcuts')}</h3>
              <p className="text-xs opacity-60">{t('preferences.shortcutsDescription')}</p>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={configureShortcuts}>
              {t('preferences.configureInChrome')}
            </button>
          </div>

          {shortcutsLoading ? (
            <p className="text-sm opacity-70">{t('preferences.shortcutsLoading')}</p>
          ) : visibleShortcuts.length === 0 ? (
            <p className="text-sm opacity-70">{t('preferences.notAssigned')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <tbody>
                  {visibleShortcuts.map((shortcut) => (
                    <tr key={shortcut.name}>
                      <td>{shortcutLabel(shortcut)}</td>
                      <td className="text-right">
                        <kbd className="kbd kbd-sm">
                          {shortcut.shortcut || t('preferences.notAssigned')}
                        </kbd>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
