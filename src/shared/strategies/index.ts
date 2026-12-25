import { getDefaultCategoryLabel } from '../categories';
import { getLocalizedCategoryLabel, resolveLocale } from '../i18n';
import { formatGroupName } from '../naming';
import type {
  CategoryDefinition,
  ExtensionSettings,
  GroupPlan,
  PlannedGroup,
  StrategyTab,
} from '../types';
import { parseTabUrl } from '../url';
import {
  findDomainOverrideRule,
  planCategoryGroups,
  planCategoryGroupsAsync,
  type CategoryStrategyOptions,
} from './category';
import { planDomainGroups } from './domain';
import { planSubdirectoryGroups } from './subdirectory';

export { findDomainOverrideRule, planCategoryGroups, planCategoryGroupsAsync };
export type { CategoryStrategyOptions };

interface OverridePlan {
  groups: PlannedGroup[];
  matchedTabIds: Set<number>;
}

export function planDomainOverrides(
  tabs: StrategyTab[],
  settings: ExtensionSettings,
): OverridePlan {
  const minTabs = Math.max(2, settings.minTabsPerGroup);
  const matchedTabIds = new Set<number>();
  const buckets = new Map<string, number[]>();

  for (const tab of tabs) {
    if (tab.pinned) continue;
    const parsed = parseTabUrl(tab.url);
    if (!parsed) continue;
    const rule = findDomainOverrideRule(parsed.hostname, settings.domainRules ?? []);
    if (!rule) continue;
    matchedTabIds.add(tab.tabId);
    const bucket = buckets.get(rule.categoryId);
    if (bucket) bucket.push(tab.tabId);
    else buckets.set(rule.categoryId, [tab.tabId]);
  }

  const locale = resolveLocale(settings.locale);
  const groups: PlannedGroup[] = [];
  for (const [categoryId, tabIds] of buckets) {
    if (tabIds.length < minTabs) continue;
    const category = (settings.categories ?? []).find((candidate) => candidate.id === categoryId);
    const label = category
      ? getLocalizedCategoryLabel(category, locale)
      : getDefaultCategoryLabel(categoryId);
    const title = formatGroupName(
      settings.naming.category,
      { category: label, count: tabIds.length },
      settings.naming.separator,
    );
    groups.push({
      groupKey: `cat:${categoryId}`,
      title,
      tabIds,
      categoryId,
      strategy: 'override',
    });
  }

  return { groups, matchedTabIds };
}

function localizedCategoryResolver(
  settings: ExtensionSettings,
): (category: CategoryDefinition) => string {
  const locale = resolveLocale(settings.locale);
  return (category) => getLocalizedCategoryLabel(category, locale);
}

function planWithActiveStrategy(tabs: StrategyTab[], settings: ExtensionSettings): GroupPlan {
  switch (settings.strategy) {
    case 'domain':
      return planDomainGroups(tabs, settings);
    case 'subdirectory':
      return planSubdirectoryGroups(tabs, settings);
    case 'category':
      return planCategoryGroups(tabs, settings, {
        resolveCategoryLabel: localizedCategoryResolver(settings),
      });
  }
}

export function planGroups(tabs: StrategyTab[], settings: ExtensionSettings): GroupPlan {
  if (settings.strategy === 'category') {
    return planCategoryGroups(tabs, settings, {
      resolveCategoryLabel: localizedCategoryResolver(settings),
    });
  }

  const overridePlan: OverridePlan = settings.domainOverridesEnabled
    ? planDomainOverrides(tabs, settings)
    : { groups: [], matchedTabIds: new Set<number>() };

  const remainingTabs =
    overridePlan.matchedTabIds.size > 0
      ? tabs.filter((tab) => !overridePlan.matchedTabIds.has(tab.tabId))
      : tabs;
  const strategyPlan = planWithActiveStrategy(remainingTabs, settings);
  const groups = [...overridePlan.groups, ...strategyPlan.groups];
  const groupedIds = new Set(groups.flatMap((group) => group.tabIds));
  const ungroupedTabIds = tabs.filter((tab) => !groupedIds.has(tab.tabId)).map((tab) => tab.tabId);

  return { groups, ungroupedTabIds };
}

export async function planGroupsAsync(
  tabs: StrategyTab[],
  settings: ExtensionSettings,
  options: CategoryStrategyOptions = {},
): Promise<GroupPlan> {
  if (settings.strategy === 'category') {
    return planCategoryGroupsAsync(tabs, settings, {
      ...options,
      resolveCategoryLabel: options.resolveCategoryLabel ?? localizedCategoryResolver(settings),
    });
  }
  return planGroups(tabs, settings);
}
