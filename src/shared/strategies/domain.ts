import {
  applyTldDisambiguation,
  formatDomainLabel,
  formatGroupName,
  getTldCollidingDomains,
} from '../naming';
import { DEFAULT_SETTINGS, type GroupPlan, type NamingTemplates, type StrategyTab } from '../types';
import { parseTabUrl, type ParsedTabUrl } from '../url';

export { formatDomainLabel };

export interface DomainStrategyOptions {
  minTabsPerGroup: number;
  respectSubdomains: boolean;
  naming?: Partial<Pick<NamingTemplates, 'domain' | 'separator'>>;
}

interface DomainBucket {
  groupKey: string;
  parsed: ParsedTabUrl;
  tabIds: number[];
}

export function getDomainGroupKey(parsed: ParsedTabUrl, respectSubdomains: boolean): string {
  return `domain:${respectSubdomains ? parsed.hostname : parsed.registrableDomain}`;
}

export function planDomainGroups(tabs: StrategyTab[], options: DomainStrategyOptions): GroupPlan {
  const minTabs = Math.max(2, options.minTabsPerGroup);
  const buckets = new Map<string, DomainBucket>();

  for (const tab of tabs) {
    if (tab.pinned) continue;
    const parsed = parseTabUrl(tab.url);
    if (!parsed) continue;
    const groupKey = getDomainGroupKey(parsed, options.respectSubdomains);
    const existing = buckets.get(groupKey);
    if (existing) {
      existing.tabIds.push(tab.tabId);
    } else {
      buckets.set(groupKey, { groupKey, parsed, tabIds: [tab.tabId] });
    }
  }

  const qualifying = [...buckets.values()].filter((bucket) => bucket.tabIds.length >= minTabs);
  const template = options.naming?.domain ?? DEFAULT_SETTINGS.naming.domain;
  const separator = options.naming?.separator ?? DEFAULT_SETTINGS.naming.separator;
  const collidingDomains = getTldCollidingDomains(
    qualifying.map((bucket) => ({
      domain: formatDomainLabel(bucket.parsed),
      tld: bucket.parsed.publicSuffix,
    })),
  );

  const groups = qualifying.map((bucket) => {
    const label = formatDomainLabel(bucket.parsed);
    const tld = bucket.parsed.publicSuffix;
    const domain = applyTldDisambiguation(label, tld, template, collidingDomains);
    const title = formatGroupName(
      template,
      {
        domain,
        tld,
        subdomain: bucket.parsed.subdomain,
        pathSegment: '',
        category: '',
        count: bucket.tabIds.length,
      },
      separator,
    );
    return {
      groupKey: bucket.groupKey,
      title,
      tabIds: bucket.tabIds,
      domain: label,
      tld,
      subdomain: bucket.parsed.subdomain,
      pathSegment: '',
    };
  });

  const groupedIds = new Set(groups.flatMap((group) => group.tabIds));
  const ungroupedTabIds = tabs.filter((tab) => !groupedIds.has(tab.tabId)).map((tab) => tab.tabId);

  return { groups, ungroupedTabIds };
}
