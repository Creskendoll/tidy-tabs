import { useEffect, useState } from 'react';
import type { GroupNowResult, ShortcutInfo } from '../shared/messages';
import type { GroupingStrategy } from '../shared/types';
import { useI18n } from '../ui/useI18n';
import { sendBackgroundRequest, useSettings } from '../ui/useSettings';
import { useTheme } from '../ui/theme';

const STRATEGIES: GroupingStrategy[] = ['subdirectory', 'domain', 'category'];

const STRATEGY_KEYS: Record<GroupingStrategy, string> = {
  subdirectory: 'strategy.subdirectory',
  domain: 'strategy.domain',
  category: 'strategy.category',
};

interface Feedback {
  kind: 'success' | 'error';
  message: string;
}

export default function App() {
  const { settings, loading, error: settingsError, updateSettings } = useSettings();
  const { t } = useI18n();
  useTheme(settings.theme);
  const [shortcuts, setShortcuts] = useState<ShortcutInfo[]>([]);
  const [shortcutsLoading, setShortcutsLoading] = useState(true);
  const [grouping, setGrouping] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  useEffect(() => {
    let active = true;
    void sendBackgroundRequest<ShortcutInfo[]>({ type: 'GET_SHORTCUTS' }).then((response) => {
      if (!active) return;
      if (response.ok) setShortcuts(response.data);
      setShortcutsLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function handleGroupNow() {
    setGrouping(true);
    setFeedback(null);
    const response = await sendBackgroundRequest<GroupNowResult>({ type: 'GROUP_NOW' });
    if (response.ok) {
      const { groupCount, groupedTabCount } = response.data;
      setFeedback({
        kind: 'success',
        message: t('popup.groupedToast', { tabs: groupedTabCount, groups: groupCount }),
      });
    } else {
      setFeedback({ kind: 'error', message: response.error.message });
    }
    setGrouping(false);
  }

  function openOptions() {
    if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    }
  }

  function shortcutLabel(shortcut: ShortcutInfo): string {
    const key = `shortcuts.${shortcut.name}`;
    const translated = t(key);
    return translated === key ? shortcut.description || shortcut.name : translated;
  }

  const displayedError = feedback?.kind === 'error' ? feedback.message : settingsError;
  const visibleShortcuts = shortcuts.filter((shortcut) => !shortcut.name.startsWith('_'));

  if (loading) {
    return (
      <main className="w-[340px] space-y-3 bg-base-100 p-4 text-base-content" aria-busy="true">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-bold">{t('app.name')}</h1>
        </header>
        <p className="text-sm opacity-70" role="status">
          {t('common.loading')}
        </p>
      </main>
    );
  }

  return (
    <main className="w-[340px] space-y-3 bg-base-100 p-4 text-base-content">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t('app.name')}</h1>
      </header>

      <div className="card card-border bg-base-200">
        <div className="card-body gap-2 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{t('popup.extension')}</span>
            <label className="flex items-center gap-2">
              <span className="text-sm font-semibold">
                {settings.enabled ? t('common.enabled') : t('common.disabled')}
              </span>
              <input
                type="checkbox"
                className="toggle toggle-primary toggle-sm"
                aria-label={t('popup.masterEnabledAria')}
                checked={settings.enabled}
                onChange={(event) => void updateSettings({ enabled: event.target.checked })}
              />
            </label>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{t('popup.autoGrouping')}</span>
            <label className="flex items-center gap-2">
              <span className="text-sm font-semibold">
                {settings.autoGrouping ? t('common.on') : t('common.off')}
              </span>
              <input
                type="checkbox"
                className="toggle toggle-sm"
                aria-label={t('popup.autoGroupingAria')}
                checked={settings.autoGrouping}
                disabled={!settings.enabled}
                onChange={(event) => void updateSettings({ autoGrouping: event.target.checked })}
              />
            </label>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-sm mt-1 w-full"
            disabled={!settings.enabled || grouping}
            onClick={() => void handleGroupNow()}
          >
            {grouping ? t('popup.grouping') : t('popup.groupTabsNow')}
          </button>
        </div>
      </div>

      <div className="rounded-box border border-base-300 px-3 py-2 text-sm">
        <span className="text-xs font-medium opacity-70">{t('popup.strategy')}</span>
        <div className="join mt-1 w-full" role="group" aria-label={t('popup.strategy')}>
          {STRATEGIES.map((strategy) => {
            const active = settings.strategy === strategy;
            return (
              <button
                key={strategy}
                type="button"
                className={`btn btn-xs join-item flex-1 cursor-pointer ${
                  active ? 'btn-primary' : 'btn-ghost'
                }`}
                aria-pressed={active}
                onClick={() => void updateSettings({ strategy })}
              >
                {t(STRATEGY_KEYS[strategy])}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-box border border-base-300 px-3 py-2 text-sm">
        <h2 className="text-xs font-medium opacity-70">{t('preferences.shortcuts')}</h2>
        {shortcutsLoading ? (
          <p className="mt-1 text-xs opacity-70">{t('preferences.shortcutsLoading')}</p>
        ) : visibleShortcuts.length === 0 ? (
          <p className="mt-1 text-xs opacity-70">{t('preferences.notAssigned')}</p>
        ) : (
          <ul className="mt-1 space-y-1 text-xs">
            {visibleShortcuts.map((shortcut) => (
              <li key={shortcut.name} className="flex items-center justify-between gap-2">
                <span>{shortcutLabel(shortcut)}</span>
                <kbd className="kbd kbd-xs shrink-0">
                  {shortcut.shortcut || t('preferences.notAssigned')}
                </kbd>
              </li>
            ))}
          </ul>
        )}
      </div>

      {displayedError ? (
        <div className="alert alert-error py-2 text-xs" role="alert">
          {displayedError}
        </div>
      ) : null}

      {feedback?.kind === 'success' ? (
        <div className="alert alert-success py-2 text-xs" role="status">
          {feedback.message}
        </div>
      ) : null}

      <button type="button" className="btn btn-ghost btn-sm w-full" onClick={openOptions}>
        {t('popup.advancedSettings')}
      </button>
    </main>
  );
}
