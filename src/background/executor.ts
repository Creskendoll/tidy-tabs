import type { BackgroundResponse, GroupNowResult, WindowGroupSnapshot } from '../shared/messages';
import {
  formatDomainLabel,
  getDomainGroupKey,
  planDomainGroups,
} from '../shared/strategies/domain';
import type {
  ChromeGroupColor,
  ExtensionSettings,
  GroupPlan,
  ManagedGroupRecord,
  StrategyTab,
} from '../shared/types';
import { isEligibleUrl, parseTabUrl } from '../shared/url';
import {
  clearManagedGroupsForWindow,
  getManagedGroups,
  reconcileManagedGroups,
  registerManagedGroup,
  removeManagedGroup,
} from './managedGroups';
import { getSettings } from './storage';

const TAB_GROUP_ID_NONE = -1;
const windowLocks = new Map<number, Promise<unknown>>();

export function withWindowLock<T>(windowId: number, task: () => Promise<T>): Promise<T> {
  const previous = windowLocks.get(windowId) ?? Promise.resolve();
  const next = previous.then(task, task);
  windowLocks.set(windowId, next);
  const cleanup = () => {
    if (windowLocks.get(windowId) === next) windowLocks.delete(windowId);
  };
  next.then(cleanup, cleanup);
  return next;
}

function asTabIds(ids: number[]): number | [number, ...number[]] {
  return ids.length === 1 ? ids[0]! : (ids as [number, ...number[]]);
}

function liveGroupIds(groups: chrome.tabGroups.TabGroup[]): number[] {
  return groups.map((group) => group.id);
}

function computePlan(tabs: StrategyTab[], settings: ExtensionSettings): GroupPlan {
  if (settings.strategy === 'domain') return planDomainGroups(tabs, settings);
  // shortcut: subdirectory and category plans are wired in CP2.3/CP4.3
  return { groups: [], ungroupedTabIds: tabs.map((tab) => tab.tabId) };
}

export async function resolveWindowId(windowId?: number): Promise<number | null> {
  if (typeof windowId === 'number') return windowId;
  try {
    const focused = await chrome.windows.getLastFocused();
    if (typeof focused.id === 'number') return focused.id;
  } catch {
    // Fall back to querying active tabs.
  }
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tabs[0]?.windowId ?? null;
}

async function applyPlanToWindow(
  windowId: number,
  tabs: chrome.tabs.Tab[],
  liveGroups: chrome.tabGroups.TabGroup[],
  managed: Record<string, ManagedGroupRecord>,
  plan: GroupPlan,
  settings: ExtensionSettings,
): Promise<void> {
  const liveIds = new Set(liveGroupIds(liveGroups));
  const liveById = new Map(liveGroups.map((group) => [group.id, group]));
  const managedInWindow = Object.values(managed).filter(
    (record) => record.windowId === windowId && liveIds.has(record.groupId),
  );
  const desiredByKey = new Map(plan.groups.map((group) => [group.groupKey, group]));
  const desiredTabIds = new Set(plan.groups.flatMap((group) => group.tabIds));
  const existingByKey = new Map<string, ManagedGroupRecord>();
  const extraRecords: ManagedGroupRecord[] = [];

  for (const record of managedInWindow) {
    if (desiredByKey.has(record.groupKey) && !existingByKey.has(record.groupKey)) {
      existingByKey.set(record.groupKey, record);
    } else {
      extraRecords.push(record);
    }
  }

  const currentGroupByTab = new Map<number, number>();
  for (const tab of tabs) {
    if (tab.id !== undefined) currentGroupByTab.set(tab.id, tab.groupId ?? TAB_GROUP_ID_NONE);
  }

  for (const group of plan.groups) {
    if (group.tabIds.length === 0) continue;
    const existing = existingByKey.get(group.groupKey);
    if (existing) {
      const toAdd = group.tabIds.filter(
        (tabId) => currentGroupByTab.get(tabId) !== existing.groupId,
      );
      if (toAdd.length > 0) {
        await chrome.tabs.group({ groupId: existing.groupId, tabIds: asTabIds(toAdd) });
      }
      const live = liveById.get(existing.groupId);
      if (!live || (live.title ?? '') !== group.title) {
        await chrome.tabGroups.update(existing.groupId, { title: group.title });
      }
    } else {
      const newGroupId = await chrome.tabs.group({
        tabIds: asTabIds(group.tabIds),
        createProperties: { windowId },
      });
      await chrome.tabGroups.update(newGroupId, { title: group.title });
      await registerManagedGroup({
        groupId: newGroupId,
        windowId,
        groupKey: group.groupKey,
        strategy: settings.strategy,
        createdAt: Date.now(),
      });
    }
  }

  const tabsAfter = await chrome.tabs.query({ windowId });
  const tabIdsByGroupId = new Map<number, number[]>();
  for (const tab of tabsAfter) {
    if (tab.id === undefined) continue;
    const groupId = tab.groupId ?? TAB_GROUP_ID_NONE;
    if (groupId < 0) continue;
    const ids = tabIdsByGroupId.get(groupId) ?? [];
    ids.push(tab.id);
    tabIdsByGroupId.set(groupId, ids);
  }

  for (const record of existingByKey.values()) {
    const extraTabs = (tabIdsByGroupId.get(record.groupId) ?? []).filter(
      (tabId) => !desiredTabIds.has(tabId),
    );
    if (extraTabs.length > 0) {
      await chrome.tabs.ungroup(asTabIds(extraTabs));
    }
  }

  for (const record of extraRecords) {
    const remaining = tabIdsByGroupId.get(record.groupId) ?? [];
    if (remaining.length > 0) {
      await chrome.tabs.ungroup(asTabIds(remaining));
    }
    await removeManagedGroup(record.groupId);
  }
}

export async function groupWindowNow(
  windowId: number,
): Promise<BackgroundResponse<GroupNowResult>> {
  return withWindowLock(windowId, async () => {
    const settings = await getSettings();
    if (!settings.enabled) {
      return {
        ok: false,
        error: { code: 'EXTENSION_DISABLED', message: 'Tidy Tabs is disabled.' },
      };
    }
    if (settings.strategy !== 'domain') {
      // shortcut: domain is the only strategy implemented in CP1
      return { ok: true, data: { windowId, groupCount: 0, groupedTabCount: 0 } };
    }

    const [liveGroups, allTabs] = await Promise.all([
      chrome.tabGroups.query({ windowId }),
      chrome.tabs.query({ windowId }),
    ]);
    const liveIds = new Set(liveGroupIds(liveGroups));
    const managed = await reconcileManagedGroups(windowId, [...liveIds]);

    const tabsForPlan: StrategyTab[] = [];
    for (const tab of allTabs) {
      if (tab.id === undefined || tab.pinned) continue;
      if (!isEligibleUrl(tab.url)) continue;
      const groupId = tab.groupId ?? TAB_GROUP_ID_NONE;
      if (groupId >= 0) {
        const record = managed[String(groupId)];
        if (!record || record.windowId !== windowId || !liveIds.has(groupId)) continue;
      }
      tabsForPlan.push({
        tabId: tab.id,
        url: tab.url,
        title: tab.title,
        pinned: false,
      });
    }

    const plan = computePlan(tabsForPlan, settings);
    await applyPlanToWindow(windowId, allTabs, liveGroups, managed, plan, settings);
    const groupedTabCount = plan.groups.reduce((sum, group) => sum + group.tabIds.length, 0);
    return {
      ok: true,
      data: { windowId, groupCount: plan.groups.length, groupedTabCount },
    };
  });
}

async function dissolveSmallManagedGroups(
  windowId: number,
  minTabsPerGroup: number,
  onlyGroupIds?: number[],
): Promise<void> {
  const [liveGroups, tabs] = await Promise.all([
    chrome.tabGroups.query({ windowId }),
    chrome.tabs.query({ windowId }),
  ]);
  const liveIds = new Set(liveGroupIds(liveGroups));
  const managed = await reconcileManagedGroups(windowId, [...liveIds]);
  const only = onlyGroupIds ? new Set(onlyGroupIds) : null;

  for (const record of Object.values(managed)) {
    if (record.windowId !== windowId) continue;
    if (only && !only.has(record.groupId)) continue;
    const memberIds = tabs
      .filter((tab) => tab.id !== undefined && tab.groupId === record.groupId)
      .map((tab) => tab.id!);
    if (memberIds.length === 0) {
      await removeManagedGroup(record.groupId);
      continue;
    }
    if (memberIds.length < minTabsPerGroup) {
      await chrome.tabs.ungroup(asTabIds(memberIds));
      await removeManagedGroup(record.groupId);
    }
  }
}

export function handleTabNavigation(windowId: number, tabId: number): Promise<void> {
  return withWindowLock(windowId, async () => {
    const settings = await getSettings();
    if (!settings.enabled || !settings.autoGrouping || settings.strategy !== 'domain') return;

    const [liveGroups, tabs] = await Promise.all([
      chrome.tabGroups.query({ windowId }),
      chrome.tabs.query({ windowId }),
    ]);
    const liveIds = new Set(liveGroupIds(liveGroups));
    let managed = await reconcileManagedGroups(windowId, [...liveIds]);
    const tab = tabs.find((candidate) => candidate.id === tabId);
    if (!tab || tab.id === undefined || tab.pinned) return;

    const currentGroupId = tab.groupId ?? TAB_GROUP_ID_NONE;
    const currentRecord = currentGroupId >= 0 ? managed[String(currentGroupId)] : undefined;
    const inManagedGroup =
      currentRecord !== undefined &&
      currentRecord.windowId === windowId &&
      liveIds.has(currentGroupId);
    const inUserGroup = currentGroupId >= 0 && !inManagedGroup;
    if (inUserGroup) return;

    const parsed = parseTabUrl(tab.url);
    const newKey = parsed ? getDomainGroupKey(parsed, settings.respectSubdomains) : null;

    if (inManagedGroup) {
      if (newKey === currentRecord.groupKey) return;
      await chrome.tabs.ungroup(asTabIds([tab.id]));
      await dissolveSmallManagedGroups(windowId, settings.minTabsPerGroup, [currentRecord.groupId]);
    }

    if (newKey === null) return;

    managed = await getManagedGroups();
    const existingRecord = Object.values(managed).find(
      (record) =>
        record.windowId === windowId && record.groupKey === newKey && liveIds.has(record.groupId),
    );
    if (existingRecord) {
      await chrome.tabs.group({ groupId: existingRecord.groupId, tabIds: tab.id });
      return;
    }

    const freshTabs = await chrome.tabs.query({ windowId });
    const matchingTabs = freshTabs.filter((candidate) => {
      if (candidate.id === undefined || candidate.pinned) return false;
      if ((candidate.groupId ?? TAB_GROUP_ID_NONE) !== TAB_GROUP_ID_NONE) return false;
      const candidateParsed = parseTabUrl(candidate.url);
      if (!candidateParsed) return false;
      return getDomainGroupKey(candidateParsed, settings.respectSubdomains) === newKey;
    });
    if (matchingTabs.length < settings.minTabsPerGroup) return;

    const managedNow = await getManagedGroups();
    const planTabs: StrategyTab[] = [];
    for (const candidate of freshTabs) {
      if (candidate.id === undefined || candidate.pinned) continue;
      if (!isEligibleUrl(candidate.url)) continue;
      const groupId = candidate.groupId ?? TAB_GROUP_ID_NONE;
      if (groupId >= 0) {
        const record = managedNow[String(groupId)];
        if (!record || record.windowId !== windowId || !liveIds.has(groupId)) continue;
      }
      planTabs.push({
        tabId: candidate.id,
        url: candidate.url,
        title: candidate.title,
        pinned: false,
      });
    }
    const plan = planDomainGroups(planTabs, settings);
    const planned = plan.groups.find((group) => group.groupKey === newKey);
    const title = planned?.title ?? (parsed ? formatDomainLabel(parsed) : newKey);

    const liveById = new Map(liveGroups.map((group) => [group.id, group]));
    for (const plannedGroup of plan.groups) {
      if (plannedGroup.groupKey === newKey) continue;
      const existing = Object.values(managedNow).find(
        (record) =>
          record.windowId === windowId &&
          record.groupKey === plannedGroup.groupKey &&
          liveIds.has(record.groupId),
      );
      if (!existing) continue;
      const live = liveById.get(existing.groupId);
      if (!live || (live.title ?? '') !== plannedGroup.title) {
        await chrome.tabGroups.update(existing.groupId, { title: plannedGroup.title });
      }
    }

    const newGroupId = await chrome.tabs.group({
      tabIds: asTabIds(matchingTabs.map((candidate) => candidate.id!)),
      createProperties: { windowId },
    });
    await chrome.tabGroups.update(newGroupId, { title });
    await registerManagedGroup({
      groupId: newGroupId,
      windowId,
      groupKey: newKey,
      strategy: settings.strategy,
      createdAt: Date.now(),
    });
  });
}

export function handleTabRemoved(windowId: number, isWindowClosing = false): Promise<void> {
  if (isWindowClosing) {
    return withWindowLock(windowId, () => clearManagedGroupsForWindow(windowId));
  }
  return withWindowLock(windowId, async () => {
    const settings = await getSettings();
    if (!settings.enabled) return;
    await dissolveSmallManagedGroups(windowId, settings.minTabsPerGroup);
  });
}

export function handleTabDetached(oldWindowId: number): Promise<void> {
  return withWindowLock(oldWindowId, async () => {
    const settings = await getSettings();
    if (!settings.enabled) return;
    await dissolveSmallManagedGroups(oldWindowId, settings.minTabsPerGroup);
  });
}

export function handleGroupRemoved(group: chrome.tabGroups.TabGroup): Promise<void> {
  return withWindowLock(group.windowId, () => removeManagedGroup(group.id));
}

export async function getWindowSnapshot(windowId: number): Promise<WindowGroupSnapshot> {
  const [tabs, groups, managed] = await Promise.all([
    chrome.tabs.query({ windowId }),
    chrome.tabGroups.query({ windowId }),
    getManagedGroups(),
  ]);

  const snapshotGroups = groups.map((group) => {
    const candidate = managed[String(group.id)];
    const record = candidate?.windowId === windowId ? candidate : undefined;
    const groupTabs = tabs
      .filter((tab) => tab.id !== undefined && tab.groupId === group.id)
      .map((tab) => ({
        tabId: tab.id!,
        title: tab.title ?? '',
        url: tab.url ?? '',
        ...(tab.favIconUrl !== undefined ? { favIconUrl: tab.favIconUrl } : {}),
        active: tab.active === true,
        pinned: tab.pinned === true,
      }));
    return {
      groupId: group.id,
      title: group.title ?? '',
      color: group.color as ChromeGroupColor,
      collapsed: group.collapsed === true,
      managedByTidyTabs: record !== undefined,
      ...(record !== undefined ? { groupKey: record.groupKey } : {}),
      tabs: groupTabs,
    };
  });

  const ungroupedEligibleCount = tabs.filter((tab) => {
    if (tab.pinned === true) return false;
    if ((tab.groupId ?? TAB_GROUP_ID_NONE) !== TAB_GROUP_ID_NONE) return false;
    return isEligibleUrl(tab.url);
  }).length;

  return { windowId, groups: snapshotGroups, ungroupedEligibleCount };
}
