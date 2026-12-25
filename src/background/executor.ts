import type { BackgroundResponse, GroupNowResult, WindowGroupSnapshot } from '../shared/messages';
import { getDefaultCategoryLabel } from '../shared/categories';
import { assignGroupColor } from '../shared/colors';
import { getLocalizedCategoryLabel, resolveLocale } from '../shared/i18n';
import {
  applyTldDisambiguation,
  capitalize,
  formatDomainLabel,
  formatGroupName,
  getTldCollidingDomains,
} from '../shared/naming';
import { findDomainOverrideRule, planGroups, planGroupsAsync } from '../shared/strategies';
import type {
  ChromeGroupColor,
  ExtensionSettings,
  GroupPlan,
  ManagedGroupRecord,
  PlannedGroup,
  StrategyTab,
} from '../shared/types';
import { isEligibleUrl, parseTabUrl, type ParsedTabUrl } from '../shared/url';
import { getAiCacheEntry, setAiCacheEntry } from './ai/cache';
import { ChromeBuiltinAiProvider } from './ai/chromeBuiltin';
import type { CategoryAiProvider } from './ai/provider';
import {
  clearManagedGroupsForWindow,
  getManagedGroups,
  reconcileManagedGroups,
  registerManagedGroup,
  removeManagedGroup,
  updateManagedGroup,
} from './managedGroups';
import { extractTabSignals } from './metadata';
import { getSettings } from './storage';

const TAB_GROUP_ID_NONE = -1;
const windowLocks = new Map<number, Promise<unknown>>();

let aiProvider: CategoryAiProvider = new ChromeBuiltinAiProvider();

export function getAiProvider(): CategoryAiProvider {
  return aiProvider;
}

export function setAiProvider(provider: CategoryAiProvider): void {
  aiProvider = provider;
}

export function resetAiProvider(): void {
  aiProvider = new ChromeBuiltinAiProvider();
}

function buildAiClassifier(
  settings: ExtensionSettings,
):
  | ((tab: StrategyTab, signals: NonNullable<StrategyTab['signals']>) => Promise<string | null>)
  | undefined {
  if (!settings.ai?.enabled) return undefined;
  const locale = resolveLocale(settings.locale);
  const categories = (settings.categories ?? []).map((category) => ({
    id: category.id,
    label: getLocalizedCategoryLabel(category, locale),
  }));
  const allowed = new Set(categories.map((category) => category.id));

  return async (_tab, signals) => {
    try {
      const domain = signals.registrableDomain;
      const cached = await getAiCacheEntry(domain);
      if (cached !== undefined) return cached.categoryId;

      const availability = await aiProvider.getAvailability();
      if (availability.state !== 'available') return null;

      const candidate = await aiProvider.classify({
        domain,
        title: signals.title,
        categories,
      });
      const categoryId = typeof candidate === 'string' && allowed.has(candidate) ? candidate : null;
      await setAiCacheEntry(domain, categoryId, 'ai');
      return categoryId;
    } catch {
      return null;
    }
  };
}

async function buildWindowPlan(
  tabs: StrategyTab[],
  settings: ExtensionSettings,
): Promise<GroupPlan> {
  if (settings.strategy === 'category') {
    return planGroupsAsync(tabs, settings, { classifyWithAi: buildAiClassifier(settings) });
  }
  return planGroups(tabs, settings);
}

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

function pickGroupColor(
  group: Pick<PlannedGroup, 'groupKey' | 'categoryId'>,
  settings: ExtensionSettings,
  existingColors: ChromeGroupColor[],
): ChromeGroupColor {
  const category = group.categoryId
    ? settings.categories.find((candidate) => candidate.id === group.categoryId)
    : undefined;
  return assignGroupColor(group.groupKey, settings.colorMode, {
    fixedColor: settings.fixedColor,
    existingColors,
    categoryColor: category?.color,
  });
}

function buildPlanTabs(
  tabs: chrome.tabs.Tab[],
  windowId: number,
  liveIds: Set<number>,
  managed: Record<string, ManagedGroupRecord>,
  settings: ExtensionSettings,
): StrategyTab[] {
  const planTabs: StrategyTab[] = [];
  for (const tab of tabs) {
    if (tab.id === undefined || tab.pinned) continue;
    const url = tab.url;
    if (!isEligibleUrl(url)) continue;
    const groupId = tab.groupId ?? TAB_GROUP_ID_NONE;
    if (groupId >= 0) {
      const record = managed[String(groupId)];
      if (!record || record.windowId !== windowId || !liveIds.has(groupId)) continue;
    }

    if (settings.strategy === 'category') {
      const parsed = parseTabUrl(url);
      if (!parsed) continue;
      const ruleMatched =
        settings.domainOverridesEnabled &&
        findDomainOverrideRule(parsed.hostname, settings.domainRules ?? []) !== undefined;
      if (!ruleMatched) {
        const signals = extractTabSignals(tab);
        if (!signals) continue;
        planTabs.push({ tabId: tab.id, url, title: tab.title, pinned: false, signals });
        continue;
      }
    }

    planTabs.push({ tabId: tab.id, url, title: tab.title, pinned: false });
  }
  return planTabs;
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
  const colorByGroupId = new Map<number, ChromeGroupColor>(
    liveGroups.map((group) => [group.id, group.color as ChromeGroupColor]),
  );
  const colorsExcluding = (groupId?: number): ChromeGroupColor[] =>
    [...colorByGroupId.entries()].filter(([id]) => id !== groupId).map(([, color]) => color);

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
      const color = pickGroupColor(group, settings, colorsExcluding(existing.groupId));
      const updates: { title?: string; color?: ChromeGroupColor } = {};
      if (!existing.customTitle && (!live || (live.title ?? '') !== group.title)) {
        updates.title = group.title;
      }
      if (!live || (live.color ?? '') !== color) updates.color = color;
      if (updates.title !== undefined || updates.color !== undefined) {
        await chrome.tabGroups.update(existing.groupId, updates);
      }
      if (existing.defaultTitle !== group.title) {
        await updateManagedGroup(existing.groupId, { defaultTitle: group.title });
      }
      colorByGroupId.set(existing.groupId, color);
    } else {
      const color = pickGroupColor(group, settings, colorsExcluding());
      const newGroupId = await chrome.tabs.group({
        tabIds: asTabIds(group.tabIds),
        createProperties: { windowId },
      });
      await chrome.tabGroups.update(newGroupId, { title: group.title, color });
      colorByGroupId.set(newGroupId, color);
      await registerManagedGroup({
        groupId: newGroupId,
        windowId,
        groupKey: group.groupKey,
        strategy: group.strategy ?? settings.strategy,
        createdAt: Date.now(),
        defaultTitle: group.title,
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

function recomputeManagedTitles(
  records: ManagedGroupRecord[],
  liveTabs: chrome.tabs.Tab[],
  settings: ExtensionSettings,
): Map<number, string> {
  const membersByGroup = new Map<number, chrome.tabs.Tab[]>();
  for (const record of records) membersByGroup.set(record.groupId, []);
  for (const tab of liveTabs) {
    if (tab.groupId === undefined || tab.groupId === TAB_GROUP_ID_NONE) continue;
    membersByGroup.get(tab.groupId)?.push(tab);
  }

  const prepared = records.map((record) => {
    const members = membersByGroup.get(record.groupId) ?? [];
    let parsed: ParsedTabUrl | null = null;
    for (const tab of members) {
      parsed = parseTabUrl(tab.url);
      if (parsed) break;
    }
    return { record, count: members.length, parsed };
  });

  const collidingByStrategy = new Map<string, Set<string>>();
  for (const strategy of ['domain', 'subdirectory'] as const) {
    const entries = prepared
      .filter((item) => item.record.strategy === strategy && item.parsed)
      .map((item) => ({
        domain: formatDomainLabel(item.parsed!),
        tld: item.parsed!.publicSuffix,
      }));
    collidingByStrategy.set(strategy, getTldCollidingDomains(entries));
  }

  const locale = resolveLocale(settings.locale);
  const titles = new Map<number, string>();
  for (const { record, count, parsed } of prepared) {
    if (record.strategy === 'override' || record.strategy === 'category') {
      const categoryId = record.groupKey.startsWith('cat:')
        ? record.groupKey.slice(4)
        : record.groupKey;
      const category = settings.categories.find((candidate) => candidate.id === categoryId);
      const label = category
        ? getLocalizedCategoryLabel(category, locale)
        : getDefaultCategoryLabel(categoryId);
      titles.set(
        record.groupId,
        formatGroupName(
          settings.naming.category,
          { category: label, count },
          settings.naming.separator,
        ),
      );
      continue;
    }
    if (!parsed) continue;
    const template =
      record.strategy === 'domain' ? settings.naming.domain : settings.naming.subdirectory;
    const colliding = collidingByStrategy.get(record.strategy) ?? new Set<string>();
    const domain = applyTldDisambiguation(
      formatDomainLabel(parsed),
      parsed.publicSuffix,
      template,
      colliding,
    );
    const slash = record.groupKey.indexOf('/');
    const lastSegment =
      slash >= 0
        ? record.groupKey
            .slice(slash + 1)
            .split('/')
            .filter(Boolean)
            .pop()
        : undefined;
    titles.set(
      record.groupId,
      formatGroupName(
        template,
        {
          domain,
          tld: parsed.publicSuffix,
          subdomain: parsed.subdomain,
          pathSegment:
            record.strategy === 'subdirectory' && lastSegment ? capitalize(lastSegment) : '',
          category: '',
          count,
        },
        settings.naming.separator,
      ),
    );
  }
  return titles;
}

export async function refreshManagedGroupTitles(settings: ExtensionSettings): Promise<void> {
  if (!settings.enabled) return;
  const records = await getManagedGroups();
  const windowIds = [...new Set(Object.values(records).map((record) => record.windowId))];
  await Promise.all(
    windowIds.map((windowId) =>
      withWindowLock(windowId, async () => {
        const [liveGroups, liveTabs] = await Promise.all([
          chrome.tabGroups.query({ windowId }),
          chrome.tabs.query({ windowId }),
        ]);
        const liveIds = new Set(liveGroupIds(liveGroups));
        const liveById = new Map(liveGroups.map((group) => [group.id, group]));
        const reconciled = await reconcileManagedGroups(windowId, [...liveIds]);
        const managedInWindow = Object.values(reconciled).filter(
          (record) => record.windowId === windowId && liveIds.has(record.groupId),
        );
        if (managedInWindow.length === 0) return;
        const titles = recomputeManagedTitles(managedInWindow, liveTabs, settings);
        for (const record of managedInWindow) {
          const title = titles.get(record.groupId);
          if (title === undefined) continue;
          if (record.defaultTitle !== title) {
            await updateManagedGroup(record.groupId, { defaultTitle: title });
          }
          if (record.customTitle) continue;
          if (title !== (liveById.get(record.groupId)?.title ?? '')) {
            await chrome.tabGroups.update(record.groupId, { title });
          }
        }
      }),
    ),
  );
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

    const [liveGroups, allTabs] = await Promise.all([
      chrome.tabGroups.query({ windowId }),
      chrome.tabs.query({ windowId }),
    ]);
    const liveIds = new Set(liveGroupIds(liveGroups));
    const managed = await reconcileManagedGroups(windowId, [...liveIds]);
    const tabsForPlan = buildPlanTabs(allTabs, windowId, liveIds, managed, settings);
    const plan = await buildWindowPlan(tabsForPlan, settings);
    await applyPlanToWindow(windowId, allTabs, liveGroups, managed, plan, settings);
    const groupedTabCount = plan.groups.reduce((sum, group) => sum + group.tabIds.length, 0);
    return {
      ok: true,
      data: { windowId, groupCount: plan.groups.length, groupedTabCount },
    };
  });
}

export async function dissolveSmallManagedGroups(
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
    if (!settings.enabled || !settings.autoGrouping) return;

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

    const plan = await buildWindowPlan(
      buildPlanTabs(tabs, windowId, liveIds, managed, settings),
      settings,
    );
    const plannedGroup = plan.groups.find((group) => group.tabIds.includes(tab.id!));
    const newKey = plannedGroup?.groupKey ?? null;

    if (inManagedGroup) {
      if (newKey === currentRecord.groupKey) return;
      await chrome.tabs.ungroup(asTabIds([tab.id]));
      await dissolveSmallManagedGroups(windowId, settings.minTabsPerGroup, [currentRecord.groupId]);
    }

    if (!plannedGroup || newKey === null) return;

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
    const ungroupedById = new Map<number, chrome.tabs.Tab>();
    for (const candidate of freshTabs) {
      if (candidate.id === undefined || candidate.pinned) continue;
      if ((candidate.groupId ?? TAB_GROUP_ID_NONE) !== TAB_GROUP_ID_NONE) continue;
      ungroupedById.set(candidate.id, candidate);
    }
    const groupTabIds = plannedGroup.tabIds.filter((id) => ungroupedById.has(id));
    if (groupTabIds.length < settings.minTabsPerGroup) return;
    if (!groupTabIds.includes(tab.id)) return;

    const liveById = new Map(liveGroups.map((group) => [group.id, group]));
    const colorByGroupId = new Map<number, ChromeGroupColor>(
      liveGroups.map((group) => [group.id, group.color as ChromeGroupColor]),
    );
    const colorsExcluding = (groupId?: number): ChromeGroupColor[] =>
      [...colorByGroupId.entries()].filter(([id]) => id !== groupId).map(([, color]) => color);

    for (const planned of plan.groups) {
      if (planned.groupKey === newKey) continue;
      const existing = Object.values(managed).find(
        (record) =>
          record.windowId === windowId &&
          record.groupKey === planned.groupKey &&
          liveIds.has(record.groupId),
      );
      if (!existing) continue;
      const live = liveById.get(existing.groupId);
      const color = pickGroupColor(planned, settings, colorsExcluding(existing.groupId));
      const updates: { title?: string; color?: ChromeGroupColor } = {};
      if (!existing.customTitle && (!live || (live.title ?? '') !== planned.title)) {
        updates.title = planned.title;
      }
      if (!live || (live.color ?? '') !== color) updates.color = color;
      if (updates.title !== undefined || updates.color !== undefined) {
        await chrome.tabGroups.update(existing.groupId, updates);
      }
      if (existing.defaultTitle !== planned.title) {
        await updateManagedGroup(existing.groupId, { defaultTitle: planned.title });
      }
      colorByGroupId.set(existing.groupId, color);
    }

    const color = pickGroupColor(plannedGroup, settings, colorsExcluding());
    const newGroupId = await chrome.tabs.group({
      tabIds: asTabIds(groupTabIds),
      createProperties: { windowId },
    });
    await chrome.tabGroups.update(newGroupId, { title: plannedGroup.title, color });
    await registerManagedGroup({
      groupId: newGroupId,
      windowId,
      groupKey: newKey,
      strategy: plannedGroup.strategy ?? settings.strategy,
      createdAt: Date.now(),
      defaultTitle: plannedGroup.title,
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
      ...(record?.defaultTitle !== undefined ? { defaultTitle: record.defaultTitle } : {}),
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
