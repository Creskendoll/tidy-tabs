import { useCallback, useEffect, useRef, useState } from 'react';
import type { BackgroundRequest, WindowGroupSnapshot } from '../../shared/messages';
import { CHROME_COLOR_HEX, ColorPicker } from '../../ui/ColorPicker';
import { useI18n } from '../../ui/useI18n';
import { sendBackgroundRequest } from '../../ui/useSettings';

export function normalizeGroupTitle(value: string): string | null {
  const title = value.trim();
  return title.length > 0 ? title : null;
}

export function shouldShowReset(displayedTitle: string, defaultTitle: string | undefined): boolean {
  return Boolean(defaultTitle) && displayedTitle !== defaultTitle;
}

export default function GroupedTabsSection({
  initialSnapshot,
}: {
  initialSnapshot?: WindowGroupSnapshot;
}) {
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<WindowGroupSnapshot | null>(initialSnapshot ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [titles, setTitles] = useState<Record<number, string>>({});
  const renameTimers = useRef<Partial<Record<number, ReturnType<typeof setTimeout>>>>({});

  const refresh = useCallback(async () => {
    setLoading(true);
    const response = await sendBackgroundRequest<WindowGroupSnapshot>({
      type: 'GET_WINDOW_SNAPSHOT',
    });
    if (response.ok) {
      setSnapshot(response.data);
      setError(null);
    } else {
      setError(response.error.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void sendBackgroundRequest<WindowGroupSnapshot>({ type: 'GET_WINDOW_SNAPSHOT' }).then(
      (response) => {
        if (!active) return;
        if (response.ok) {
          setSnapshot(response.data);
          setError(null);
        } else {
          setError(response.error.message);
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof chrome === 'undefined') return;
    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if ('tt_managed_groups' in changes || 'tt_settings' in changes) void refresh();
    };
    const onTabsChanged = () => void refresh();
    const onGroupsChanged = () => void refresh();

    chrome.storage?.onChanged?.addListener(onStorageChanged);
    chrome.tabs?.onUpdated?.addListener(onTabsChanged);
    chrome.tabs?.onRemoved?.addListener(onTabsChanged);
    chrome.tabGroups?.onUpdated?.addListener(onGroupsChanged);
    chrome.tabGroups?.onRemoved?.addListener(onGroupsChanged);
    chrome.tabGroups?.onCreated?.addListener(onGroupsChanged);

    return () => {
      chrome.storage?.onChanged?.removeListener(onStorageChanged);
      chrome.tabs?.onUpdated?.removeListener(onTabsChanged);
      chrome.tabs?.onRemoved?.removeListener(onTabsChanged);
      chrome.tabGroups?.onUpdated?.removeListener(onGroupsChanged);
      chrome.tabGroups?.onRemoved?.removeListener(onGroupsChanged);
      chrome.tabGroups?.onCreated?.removeListener(onGroupsChanged);
    };
  }, [refresh]);

  useEffect(
    () => () => {
      for (const timer of Object.values(renameTimers.current)) {
        if (timer !== undefined) clearTimeout(timer);
      }
    },
    [],
  );

  async function runAction(request: BackgroundRequest): Promise<boolean> {
    const response = await sendBackgroundRequest<unknown>(request);
    if (!response.ok) {
      setError(response.error.message);
      return false;
    }
    setError(null);
    await refresh();
    return true;
  }

  async function renameGroup(groupId: number, rawTitle: string): Promise<boolean> {
    const title = normalizeGroupTitle(rawTitle);
    if (!title) return false;
    const response = await sendBackgroundRequest<unknown>({
      type: 'RENAME_MANAGED_GROUP',
      groupId,
      title,
    });
    if (!response.ok) {
      setError(response.error.message);
      return false;
    }
    setError(null);
    await refresh();
    setTitles((previous) => {
      if (normalizeGroupTitle(previous[groupId] ?? '') !== title) return previous;
      const next = { ...previous };
      delete next[groupId];
      return next;
    });
    return true;
  }

  function handleTitleChange(groupId: number, value: string) {
    setTitles((previous) => ({ ...previous, [groupId]: value }));
    const existingTimer = renameTimers.current[groupId];
    if (existingTimer !== undefined) clearTimeout(existingTimer);
    if (!normalizeGroupTitle(value)) {
      delete renameTimers.current[groupId];
      return;
    }
    renameTimers.current[groupId] = setTimeout(() => {
      delete renameTimers.current[groupId];
      void renameGroup(groupId, value);
    }, 150);
  }

  function resetGroupTitle(groupId: number, defaultTitle: string | undefined) {
    if (!defaultTitle) return;
    const existingTimer = renameTimers.current[groupId];
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      delete renameTimers.current[groupId];
    }
    setTitles((previous) => {
      if (!(groupId in previous)) return previous;
      const next = { ...previous };
      delete next[groupId];
      return next;
    });
    void renameGroup(groupId, defaultTitle);
  }

  return (
    <section id="grouped-tabs" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="card-title text-xl">{t('grouped.title')}</h2>
            <p className="text-sm opacity-70">{t('grouped.subtitle')}</p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={loading}
            onClick={() => void refresh()}
          >
            {loading ? t('grouped.refreshing') : t('grouped.refresh')}
          </button>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        {snapshot === null ? (
          <p className="text-sm opacity-70">
            {loading ? t('grouped.loading') : t('grouped.noSnapshot')}
          </p>
        ) : (
          <>
            <p className="text-xs opacity-60">
              {t('grouped.windowSummary', {
                windowId: snapshot.windowId,
                groupCount: snapshot.groups.length,
                ungroupedCount: snapshot.ungroupedEligibleCount,
              })}
            </p>

            {snapshot.groups.length === 0 ? (
              <p className="text-sm opacity-70">{t('grouped.noGroups')}</p>
            ) : (
              <div className="space-y-3">
                {snapshot.groups.map((group) => {
                  const managed = group.managedByTidyTabs;
                  const displayedTitle = titles[group.groupId] ?? group.title;
                  const showReset = managed && shouldShowReset(displayedTitle, group.defaultTitle);
                  return (
                    <article key={group.groupId} className="rounded-box border border-base-300 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="inline-block h-3 w-3 rounded-full"
                            aria-hidden="true"
                            style={{
                              backgroundColor: CHROME_COLOR_HEX[group.color] ?? '#5f6368',
                            }}
                          />
                          {managed ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                className="input input-bordered input-xs w-48"
                                aria-label={t('grouped.groupTitleAria')}
                                value={displayedTitle}
                                onChange={(event) =>
                                  handleTitleChange(group.groupId, event.target.value)
                                }
                              />
                              {showReset ? (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-xs"
                                  onClick={() => resetGroupTitle(group.groupId, group.defaultTitle)}
                                >
                                  {t('grouped.reset')}
                                </button>
                              ) : null}
                            </div>
                          ) : (
                            <h3 className="font-semibold">
                              {group.title || t('grouped.untitledGroup')}
                            </h3>
                          )}
                          {managed ? (
                            <span className="badge badge-primary badge-sm">
                              {t('grouped.tidyTabsBadge')}
                            </span>
                          ) : (
                            <span className="badge badge-ghost badge-sm">
                              {t('grouped.userGroup')}
                            </span>
                          )}
                          {group.groupKey ? (
                            <span className="text-xs opacity-50">{group.groupKey}</span>
                          ) : null}
                        </div>

                        {managed ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <ColorPicker
                              value={group.color}
                              onChange={(color) =>
                                void runAction({
                                  type: 'RECOLOR_MANAGED_GROUP',
                                  groupId: group.groupId,
                                  color,
                                })
                              }
                              ariaLabel={t('grouped.groupColorAria', {
                                title: group.title || t('grouped.untitledGroup'),
                              })}
                            />
                            <button
                              type="button"
                              className="btn btn-outline btn-error btn-xs"
                              onClick={() =>
                                void runAction({
                                  type: 'DISSOLVE_MANAGED_GROUP',
                                  groupId: group.groupId,
                                })
                              }
                            >
                              {t('grouped.dissolve')}
                            </button>
                          </div>
                        ) : null}
                      </div>

                      <ul className="mt-3 space-y-1">
                        {group.tabs.map((tab) => (
                          <li
                            key={tab.tabId}
                            className="flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-base-200"
                          >
                            <button
                              type="button"
                              className="min-w-0 flex-1 truncate text-left text-sm"
                              title={tab.url}
                              onClick={() =>
                                void runAction({
                                  type: 'FOCUS_TAB',
                                  tabId: tab.tabId,
                                  windowId: snapshot.windowId,
                                })
                              }
                            >
                              <span className="font-medium">
                                {tab.title ||
                                  tab.url ||
                                  t('grouped.tabFallback', { id: tab.tabId })}
                              </span>
                              {tab.url ? (
                                <span className="ml-2 text-xs opacity-50">{tab.url}</span>
                              ) : null}
                            </button>
                            {managed ? (
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() =>
                                  void runAction({ type: 'UNGROUP_TAB', tabId: tab.tabId })
                                }
                              >
                                {t('grouped.ungroup')}
                              </button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
