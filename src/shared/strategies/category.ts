import {
  buildTabSignals,
  classifyTabCategory,
  getCategoryLabel,
  getDefaultCategoryLabel,
} from '../categories';
import { formatGroupName } from '../naming';
import type {
  CategoryDefinition,
  DomainCategoryRule,
  ExtensionSettings,
  GroupPlan,
  PlannedGroup,
  StrategyTab,
  TabSignals,
} from '../types';
import { parseTabUrl } from '../url';

export interface CategoryStrategyOptions {
  classifyWithAi?: (
    tab: StrategyTab,
    signals: TabSignals,
    allowedCategoryIds: string[],
  ) => Promise<string | null> | string | null;
  resolveCategoryLabel?: (category: CategoryDefinition) => string;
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

interface ResolvedTab {
  eligible: boolean;
  categoryId: string | null;
  signals: TabSignals | null;
}

function resolveBaseCategory(tab: StrategyTab, settings: ExtensionSettings): ResolvedTab {
  if (tab.pinned) return { eligible: false, categoryId: null, signals: null };
  const parsed = parseTabUrl(tab.url);
  if (!parsed) return { eligible: false, categoryId: null, signals: null };

  if (settings.domainOverridesEnabled) {
    const rule = findDomainOverrideRule(parsed.hostname, settings.domainRules ?? []);
    if (rule) return { eligible: true, categoryId: rule.categoryId, signals: null };
  }

  const signals = tab.signals ?? buildTabSignals(tab.url, tab.title);
  if (!signals) return { eligible: false, categoryId: null, signals: null };
  return { eligible: true, categoryId: classifyTabCategory(signals), signals };
}

function isPromiseLike<T>(value: T | Promise<T>): value is Promise<T> {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

function buildCategoryPlan(
  tabs: StrategyTab[],
  assignments: Map<number, string>,
  settings: ExtensionSettings,
  resolveLabel?: (category: CategoryDefinition) => string,
): GroupPlan {
  const minTabs = Math.max(2, settings.minTabsPerGroup);
  const buckets = new Map<string, number[]>();

  for (const tab of tabs) {
    const categoryId = assignments.get(tab.tabId);
    if (!categoryId) continue;
    const bucket = buckets.get(categoryId);
    if (bucket) bucket.push(tab.tabId);
    else buckets.set(categoryId, [tab.tabId]);
  }

  const groups: PlannedGroup[] = [];
  for (const [categoryId, tabIds] of buckets) {
    if (tabIds.length < minTabs) continue;
    const category = (settings.categories ?? []).find((candidate) => candidate.id === categoryId);
    const label = category
      ? resolveLabel
        ? resolveLabel(category)
        : getCategoryLabel(category)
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
      strategy: 'category',
    });
  }

  const groupedIds = new Set(groups.flatMap((group) => group.tabIds));
  const ungroupedTabIds = tabs.filter((tab) => !groupedIds.has(tab.tabId)).map((tab) => tab.tabId);
  return { groups, ungroupedTabIds };
}

function allowedCategoryIds(settings: ExtensionSettings): string[] {
  return (settings.categories ?? []).map((category) => category.id);
}

export function planCategoryGroups(
  tabs: StrategyTab[],
  settings: ExtensionSettings,
  options: CategoryStrategyOptions = {},
): GroupPlan {
  const assignments = new Map<number, string>();
  const allowed = allowedCategoryIds(settings);
  const allowedSet = new Set(allowed);

  for (const tab of tabs) {
    const resolved = resolveBaseCategory(tab, settings);
    if (!resolved.eligible) continue;
    let categoryId = resolved.categoryId;
    if (categoryId === null && options.classifyWithAi && resolved.signals) {
      const candidate = options.classifyWithAi(tab, resolved.signals, allowed);
      if (isPromiseLike(candidate)) {
        void Promise.resolve(candidate).catch(() => null);
      } else if (typeof candidate === 'string' && allowedSet.has(candidate)) {
        categoryId = candidate;
      }
    }
    if (categoryId !== null) assignments.set(tab.tabId, categoryId);
  }

  return buildCategoryPlan(tabs, assignments, settings, options.resolveCategoryLabel);
}

export async function planCategoryGroupsAsync(
  tabs: StrategyTab[],
  settings: ExtensionSettings,
  options: CategoryStrategyOptions = {},
): Promise<GroupPlan> {
  const assignments = new Map<number, string>();
  const allowed = allowedCategoryIds(settings);
  const allowedSet = new Set(allowed);

  for (const tab of tabs) {
    const resolved = resolveBaseCategory(tab, settings);
    if (!resolved.eligible) continue;
    let categoryId = resolved.categoryId;
    if (categoryId === null && options.classifyWithAi && resolved.signals) {
      const candidate = await options.classifyWithAi(tab, resolved.signals, allowed);
      if (typeof candidate === 'string' && allowedSet.has(candidate)) {
        categoryId = candidate;
      }
    }
    if (categoryId !== null) assignments.set(tab.tabId, categoryId);
  }

  return buildCategoryPlan(tabs, assignments, settings, options.resolveCategoryLabel);
}
