import { useCallback, useEffect, useState } from 'react';
import type { GroupNowResult, WindowGroupSnapshot } from '../shared/messages';
import type { ExtensionSettings } from '../shared/types';
import { sendBackgroundRequest, useSettings } from '../ui/useSettings';

const STRATEGY_LABELS: Record<ExtensionSettings['strategy'], string> = {
  subdirectory: 'Subdirectory',
  domain: 'Base Domain',
  category: 'Site Category',
};

interface Feedback {
  kind: 'success' | 'error';
  message: string;
}

export default function App() {
  const { settings, error: settingsError, updateSettings } = useSettings();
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
        message: `Grouped ${groupedTabCount} tab${groupedTabCount === 1 ? '' : 's'} into ${groupCount} group${groupCount === 1 ? '' : 's'}.`,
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

  return (
    <main className="w-[340px] space-y-3 bg-base-100 p-4 text-base-content">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Tidy Tabs</h1>
        <span className="badge badge-outline badge-sm">{STRATEGY_LABELS[settings.strategy]}</span>
      </header>

      <div className="card card-border bg-base-200">
        <div className="card-body gap-2 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Extension</span>
            <label className="flex items-center gap-2">
              <span className="text-sm font-semibold">
                {settings.enabled ? 'Enabled' : 'Disabled'}
              </span>
              <input
                type="checkbox"
                className="toggle toggle-primary toggle-sm"
                aria-label="Master enabled"
                checked={settings.enabled}
                onChange={(event) => void updateSettings({ enabled: event.target.checked })}
              />
            </label>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Auto-Grouping</span>
            <label className="flex items-center gap-2">
              <span className="text-sm font-semibold">{settings.autoGrouping ? 'ON' : 'OFF'}</span>
              <input
                type="checkbox"
                className="toggle toggle-sm"
                aria-label="Auto-grouping"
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
            {grouping ? 'Grouping…' : 'Group Tabs Now'}
          </button>
        </div>
      </div>

      <div className="rounded-box border border-base-300 px-3 py-2 text-sm">
        <div className="flex items-center justify-between">
          <span className="opacity-70">Strategy</span>
          <span className="font-semibold">{STRATEGY_LABELS[settings.strategy]}</span>
        </div>
        <div className="mt-1 flex items-center justify-between">
          <span className="opacity-70">Current window</span>
          <span className="font-semibold">
            {snapshot ? `${groupedTabCount} grouped · ${ungroupedCount} ungrouped` : 'Loading…'}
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
        Advanced Settings
      </button>
    </main>
  );
}
