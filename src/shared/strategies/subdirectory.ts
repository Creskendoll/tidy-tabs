import {
  applyTldDisambiguation,
  capitalize,
  formatDomainLabel,
  formatGroupName,
  getTldCollidingDomains,
} from '../naming';
import {
  DEFAULT_SETTINGS,
  type GroupPlan,
  type NamingTemplates,
  type PlannedGroup,
  type StrategyTab,
} from '../types';
import { parseTabUrl, type ParsedTabUrl } from '../url';

export interface SubdirectoryStrategyOptions {
  minTabsPerGroup: number;
  respectSubdomains: boolean;
  naming?: Partial<Pick<NamingTemplates, 'subdirectory' | 'separator'>>;
}

interface PathTrieNode {
  segment: string;
  depth: number;
  children: Map<string, PathTrieNode>;
  directTabIds: number[];
}

interface DomainBucket {
  domainKey: string;
  parsed: ParsedTabUrl;
  root: PathTrieNode;
}

interface PendingGroup {
  groupKey: string;
  tabIds: number[];
  domainLabel: string;
  tld: string;
  subdomain: string;
  pathSegment: string;
}

function createNode(segment: string, depth: number): PathTrieNode {
  return { segment, depth, children: new Map(), directTabIds: [] };
}

export function extractPathSegments(pathname: string): string[] {
  return pathname
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => segment.toLowerCase());
}

export function planSubdirectoryGroups(
  tabs: StrategyTab[],
  options: SubdirectoryStrategyOptions,
): GroupPlan {
  const minTabs = Math.max(2, options.minTabsPerGroup);
  const buckets = new Map<string, DomainBucket>();

  for (const tab of tabs) {
    if (tab.pinned) continue;
    const parsed = parseTabUrl(tab.url);
    if (!parsed) continue;
    const domainKey = options.respectSubdomains ? parsed.hostname : parsed.registrableDomain;
    let bucket = buckets.get(domainKey);
    if (!bucket) {
      bucket = { domainKey, parsed, root: createNode('', 0) };
      buckets.set(domainKey, bucket);
    }

    const segments = extractPathSegments(parsed.pathname);
    if (segments.length === 0) {
      bucket.root.directTabIds.push(tab.tabId);
      continue;
    }

    let node = bucket.root;
    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index]!;
      let child = node.children.get(segment);
      if (!child) {
        child = createNode(segment, index + 1);
        node.children.set(segment, child);
      }
      node = child;
    }
    node.directTabIds.push(tab.tabId);
  }

  const pending: PendingGroup[] = [];

  for (const bucket of buckets.values()) {
    const domainLabel = formatDomainLabel(bucket.parsed);
    const tld = bucket.parsed.publicSuffix;
    const subdomain = bucket.parsed.subdomain;

    const collect = (node: PathTrieNode, pathSegments: string[]): number[] => {
      const bubbled: number[] = [];
      for (const [segment, child] of node.children) {
        bubbled.push(...collect(child, [...pathSegments, segment]));
      }
      const all = [...node.directTabIds, ...bubbled];
      if (node.depth >= 1 && all.length >= minTabs) {
        pending.push({
          groupKey: `subdir:${bucket.domainKey}/${pathSegments.join('/')}`,
          tabIds: all,
          domainLabel,
          tld,
          subdomain,
          pathSegment: capitalize(node.segment),
        });
        return [];
      }
      return all;
    };

    for (const [segment, child] of bucket.root.children) {
      collect(child, [segment]);
    }

    if (bucket.root.directTabIds.length >= minTabs) {
      pending.push({
        groupKey: `subdir:${bucket.domainKey}`,
        tabIds: [...bucket.root.directTabIds],
        domainLabel,
        tld,
        subdomain,
        pathSegment: '',
      });
    }
  }

  const template = options.naming?.subdirectory ?? DEFAULT_SETTINGS.naming.subdirectory;
  const separator = options.naming?.separator ?? DEFAULT_SETTINGS.naming.separator;
  const collidingDomains = getTldCollidingDomains(
    pending.map((item) => ({ domain: item.domainLabel, tld: item.tld })),
  );

  const groups: PlannedGroup[] = pending.map((item) => {
    const domain = applyTldDisambiguation(item.domainLabel, item.tld, template, collidingDomains);
    const title = formatGroupName(
      template,
      {
        domain,
        tld: item.tld,
        subdomain: item.subdomain,
        pathSegment: item.pathSegment,
        category: '',
        count: item.tabIds.length,
      },
      separator,
    );
    return {
      groupKey: item.groupKey,
      title,
      tabIds: item.tabIds,
      domain: item.domainLabel,
      tld: item.tld,
      subdomain: item.subdomain,
      pathSegment: item.pathSegment,
    };
  });

  const groupedIds = new Set(groups.flatMap((group) => group.tabIds));
  const ungroupedTabIds = tabs.filter((tab) => !groupedIds.has(tab.tabId)).map((tab) => tab.tabId);

  return { groups, ungroupedTabIds };
}
