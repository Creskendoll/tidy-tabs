import { getCategoryLabel, getDefaultCategoryLabel } from '../categories';
import { formatGroupName } from '../naming';
import type {
  DomainCategoryRule,
  ExtensionSettings,
  GroupPlan,
  PlannedGroup,
  StrategyTab,
} from '../types';
import { parseTabUrl } from '../url';
import { planDomainGroups } from './domain';
import { planSubdirectoryGroups } from './subdirectory';

interface OverridePlan {
  groups: PlannedGroup[];
  matchedTabIds: Set<number>;
}

function normalizeRuleDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/\.$/, '');
}

export function findDomainOverrideRule(
  hostname: string,
  rules: DomainCategoryRule[],
): DomainCategoryRule | undefined {
  const host = hostname.trim().toLowerCase();
  let exact: DomainCategoryRule | undefined;
  let suffix: DomainCategoryRule | undefined;
  let suffixLength = -1;

  for (const rule of rules) {
    const domain = normalizeRuleDomain(rule.domain);
    if (!domain) continue;
    if (host === domain) {
      if (!exact) exact = rule;
      continue;
    }
    if (rule.includeSubdomains && host.endsWith(`.${domain}`) && domain.length > suffixLength) {
      suffix = rule;
      suffixLength = domain.length;
    }
  }

  return exact ?? suffix;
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

  const groups: PlannedGroup[] = [];
  for (const [categoryId, tabIds] of buckets) {
    if (tabIds.length < minTabs) continue;
    const category = (settings.categories ?? []).find((candidate) => candidate.id === categoryId);
    const label = category ? getCategoryLabel(category) : getDefaultCategoryLabel(categoryId);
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

function planWithActiveStrategy(tabs: StrategyTab[], settings: ExtensionSettings): GroupPlan {
  switch (settings.strategy) {
    case 'domain':
      return planDomainGroups(tabs, settings);
    case 'subdirectory':
      return planSubdirectoryGroups(tabs, settings);
    case 'category':
      // shortcut: category strategy is wired in CP4.3
      return { groups: [], ungroupedTabIds: tabs.map((tab) => tab.tabId) };
  }
}

export function planGroups(tabs: StrategyTab[], settings: ExtensionSettings): GroupPlan {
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
