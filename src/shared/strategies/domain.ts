import { DEFAULT_SETTINGS, type GroupPlan, type NamingTemplates, type StrategyTab } from '../types';
import { parseTabUrl, type ParsedTabUrl } from '../url';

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

export function formatDomainLabel(parsed: ParsedTabUrl): string {
  const label = parsed.domainWithoutSuffix || parsed.hostname;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatDomainTitle(
  template: string,
  separator: string,
  values: { domain: string; tld: string; subdomain: string; count: number },
): string {
  return template
    .replaceAll('{domain}', values.domain)
    .replaceAll('{tld}', values.tld)
    .replaceAll('{subdomain}', values.subdomain)
    .replaceAll('{count}', String(values.count))
    .replaceAll('{sep}', separator)
    .trim();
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

  const tldsByLabel = new Map<string, Set<string>>();
  for (const bucket of qualifying) {
    const label = formatDomainLabel(bucket.parsed).toLowerCase();
    const tlds = tldsByLabel.get(label) ?? new Set<string>();
    tlds.add(bucket.parsed.publicSuffix);
    tldsByLabel.set(label, tlds);
  }

  const groups = qualifying.map((bucket) => {
    const label = formatDomainLabel(bucket.parsed);
    const tld = bucket.parsed.publicSuffix;
    const collides =
      tld.length > 0 &&
      !template.includes('{tld}') &&
      (tldsByLabel.get(label.toLowerCase())?.size ?? 0) > 1;
    const domain = collides ? `${label}.${tld}` : label;
    const title = formatDomainTitle(template, separator, {
      domain,
      tld,
      subdomain: bucket.parsed.subdomain,
      count: bucket.tabIds.length,
    });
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
