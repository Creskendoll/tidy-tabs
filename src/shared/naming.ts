import { DEFAULT_SETTINGS } from './types';

export interface GroupNameContext {
  domain?: string;
  tld?: string;
  subdomain?: string;
  pathSegment?: string;
  category?: string;
  count?: number | string;
}

const TOKEN_REGEX = /\{(domain|tld|subdomain|pathSegment|category|count|sep)\}/g;

type TokenName = 'domain' | 'tld' | 'subdomain' | 'pathSegment' | 'category' | 'count' | 'sep';

interface RenderedPart {
  kind: 'literal' | 'token' | 'sep';
  text: string;
  empty: boolean;
}

export function capitalize(value: string): string {
  return value.length === 0 ? '' : value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatDomainLabel(parsed: {
  domainWithoutSuffix?: string;
  hostname?: string;
}): string {
  return capitalize(parsed.domainWithoutSuffix || parsed.hostname || '');
}

function tokenValue(name: Exclude<TokenName, 'sep'>, context: GroupNameContext): string {
  switch (name) {
    case 'domain':
      return context.domain ?? '';
    case 'tld':
      return context.tld ?? '';
    case 'subdomain':
      return context.subdomain ?? '';
    case 'pathSegment':
      return context.pathSegment ?? '';
    case 'category':
      return context.category ?? '';
    case 'count':
      return context.count === undefined ? '' : String(context.count);
  }
}

export function formatGroupName(
  template: string,
  context: GroupNameContext,
  separator: string = DEFAULT_SETTINGS.naming.separator,
): string {
  const parts: RenderedPart[] = [];
  let lastIndex = 0;

  for (const match of template.matchAll(TOKEN_REGEX)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      const text = template.slice(lastIndex, index);
      parts.push({ kind: 'literal', text, empty: text.trim().length === 0 });
    }
    const name = match[1] as TokenName;
    if (name === 'sep') {
      parts.push({ kind: 'sep', text: separator, empty: separator.length === 0 });
    } else {
      const text = tokenValue(name, context);
      parts.push({ kind: 'token', text, empty: text.length === 0 });
    }
    lastIndex = index + match[0].length;
  }

  if (lastIndex < template.length) {
    const text = template.slice(lastIndex);
    parts.push({ kind: 'literal', text, empty: text.trim().length === 0 });
  }

  const neighbor = (start: number, step: 1 | -1): RenderedPart | undefined => {
    for (let index = start; index >= 0 && index < parts.length; index += step) {
      const part = parts[index]!;
      if (part.kind === 'sep') continue;
      if (part.kind === 'literal' && part.empty) continue;
      return part;
    }
    return undefined;
  };

  const kept: RenderedPart[] = [];
  let previousWasSep = false;

  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]!;
    if (part.kind !== 'sep') {
      kept.push(part);
      if (!(part.kind === 'literal' && part.empty)) previousWasSep = false;
      continue;
    }

    const left = neighbor(index - 1, -1);
    const right = neighbor(index + 1, 1);
    const leftEmpty = left === undefined || (left.kind === 'token' && left.empty);
    const rightEmpty = right === undefined || (right.kind === 'token' && right.empty);
    if (leftEmpty || rightEmpty || previousWasSep) continue;

    kept.push(part);
    previousWasSep = true;
  }

  return kept
    .map((part) => part.text)
    .join('')
    .trim();
}

export function getTldCollidingDomains(
  entries: Array<{ domain?: string; tld?: string }>,
): Set<string> {
  const tldsByDomain = new Map<string, Set<string>>();
  for (const entry of entries) {
    const domain = (entry.domain ?? '').toLowerCase();
    const tld = (entry.tld ?? '').toLowerCase();
    if (!domain || !tld) continue;
    const tlds = tldsByDomain.get(domain) ?? new Set<string>();
    tlds.add(tld);
    tldsByDomain.set(domain, tlds);
  }
  return new Set(
    [...tldsByDomain.entries()].filter(([, tlds]) => tlds.size > 1).map(([domain]) => domain),
  );
}

export function applyTldDisambiguation(
  domain: string,
  tld: string,
  template: string,
  collidingDomains: Set<string>,
): string {
  if (tld.length === 0 || template.includes('{tld}')) return domain;
  if (!collidingDomains.has(domain.toLowerCase())) return domain;
  return `${domain}.${tld}`;
}
