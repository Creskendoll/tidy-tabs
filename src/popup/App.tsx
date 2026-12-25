import { useCallback, useEffect, useState } from 'react';
import type { GroupNowResult, WindowGroupSnapshot } from '../shared/messages';
import type { GroupingStrategy } from '../shared/types';
import { useI18n } from '../ui/useI18n';
import { sendBackgroundRequest, useSettings } from '../ui/useSettings';
import { useTheme } from '../ui/theme';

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
  const { settings, error: settingsError, updateSettings } = useSettings();
  const { t } = useI18n();
  useTheme(settings.theme);
  const [snapshot, setSnapshot] = useState<WindowGroupSnapshot | null>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [grouping, setGrouping] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const refreshSnapshot = useCallback(async () => {
    const response = await sendBackgroundRequest<WindowGroupSnapshot>({
      type: 'GET_WINDOW_SNAPSHOT',
    });
    if (response.ok) {
      setSnapshot(response.data);
      setSnapshotError(null);
    } else {
      setSnapshotError(response.error.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void sendBackgroundRequest<WindowGroupSnapshot>({ type: 'GET_WINDOW_SNAPSHOT' }).then(
      (response) => {
        if (!active) return;
        if (response.ok) {
          setSnapshot(response.data);
          setSnapshotError(null);
        } else {
          setSnapshotError(response.error.message);
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName !== 'local') return;
      if ('tt_managed_groups' in changes) void refreshSnapshot();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [refreshSnapshot]);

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
      await refreshSnapshot();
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

  const groupedTabCount = snapshot
    ? snapshot.groups.reduce((total, group) => total + group.tabs.length, 0)
    : 0;
  const ungroupedCount = snapshot?.ungroupedEligibleCount ?? 0;
  const displayedError = feedback?.kind === 'error' ? feedback.message : settingsError;
  const strategyLabel = t(STRATEGY_KEYS[settings.strategy]);

  return (
    <main className="w-[340px] space-y-3 bg-base-100 p-4 text-base-content">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t('app.name')}</h1>
        <span className="badge badge-outline badge-sm">{strategyLabel}</span>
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
        <div className="flex items-center justify-between">
          <span className="opacity-70">{t('popup.strategy')}</span>
          <span className="font-semibold">{strategyLabel}</span>
        </div>
        <div className="mt-1 flex items-center justify-between">
          <span className="opacity-70">{t('popup.currentWindow')}</span>
          <span className="font-semibold">
            {snapshot
              ? t('popup.groupedSummary', {
                  grouped: groupedTabCount,
                  ungrouped: ungroupedCount,
                })
              : t('common.loading')}
          </span>
        </div>
        {snapshotError ? <p className="mt-1 text-xs text-error">{snapshotError}</p> : null}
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
