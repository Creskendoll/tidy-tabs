import { describe, expect, it } from 'vitest';
import {
  extractPathSegments,
  planSubdirectoryGroups,
} from '../../src/shared/strategies/subdirectory';
import { DEFAULT_SETTINGS, type PlannedGroup } from '../../src/shared/types';

function makeTabs(urls: Array<string | undefined>, overrides: Record<number, boolean> = {}) {
  return urls.map((url, index) => ({
    tabId: index + 1,
    url,
    pinned: overrides[index + 1] ?? false,
  }));
}

function byKey(groups: PlannedGroup[], key: string): PlannedGroup | undefined {
  return groups.find((group) => group.groupKey === key);
}

describe('Subdirectory grouping strategy', () => {
  it('passes the exact reference test case', () => {
    const tabs = makeTabs([
      'https://example.de',
      'https://example.de/foo',
      'https://example.de/foo/bar',
      'https://example.de/foo/baz',
      'https://example.de/qwe/faz',
      'https://asd.com',
      'https://asd.com',
      'https://asd.com/bar/baz',
      'https://asd.com/bar/baz/123',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
      naming: DEFAULT_SETTINGS.naming,
    });

    expect(plan.groups).toHaveLength(3);
    expect(byKey(plan.groups, 'subdir:example.de/foo')).toMatchObject({
      tabIds: [2, 3, 4],
      title: 'Example • Foo',
      domain: 'Example',
      tld: 'de',
      pathSegment: 'Foo',
    });
    expect(byKey(plan.groups, 'subdir:asd.com')).toMatchObject({
      tabIds: [6, 7],
      title: 'Asd',
      pathSegment: '',
    });
    expect(byKey(plan.groups, 'subdir:asd.com/bar/baz')).toMatchObject({
      tabIds: [8, 9],
      title: 'Asd • Baz',
      pathSegment: 'Baz',
    });
    expect(plan.ungroupedTabIds).toEqual([1, 5]);
  });

  it('splits nested paths deepest-first when both meet threshold', () => {
    const tabs = makeTabs([
      'https://example.de/foo/bar/1',
      'https://example.de/foo/bar/2',
      'https://example.de/foo/a',
      'https://example.de/foo/b',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });

    expect(byKey(plan.groups, 'subdir:example.de/foo/bar')).toMatchObject({
      tabIds: [1, 2],
      title: 'Example • Bar',
    });
    expect(byKey(plan.groups, 'subdir:example.de/foo')).toMatchObject({
      tabIds: [3, 4],
      title: 'Example • Foo',
    });
    expect(plan.groups).toHaveLength(2);
    expect(plan.ungroupedTabIds).toEqual([]);
  });

  it('leaves a single parent tab ungrouped when a deepest split consumes its siblings', () => {
    const tabs = makeTabs([
      'https://example.de/foo/bar/1',
      'https://example.de/foo/bar/2',
      'https://example.de/foo/only-one',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });

    expect(byKey(plan.groups, 'subdir:example.de/foo/bar')).toMatchObject({
      tabIds: [1, 2],
      title: 'Example • Bar',
    });
    expect(plan.groups).toHaveLength(1);
    expect(plan.ungroupedTabIds).toEqual([3]);
  });

  it('normalizes trailing slashes, query strings, and fragments', () => {
    expect(extractPathSegments('/foo/bar/')).toEqual(['foo', 'bar']);

    const tabs = makeTabs([
      'https://example.de/Foo/Bar/?q=1',
      'https://example.de/foo/bar#section',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });

    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]).toMatchObject({
      groupKey: 'subdir:example.de/foo/bar',
      tabIds: [1, 2],
      title: 'Example • Bar',
      pathSegment: 'Bar',
    });
  });

  it('supports respectSubdomains true and false', () => {
    const urls = [
      'https://foo.example.de',
      'https://foo.example.de/',
      'https://bar.example.de',
      'https://bar.example.de/',
    ];

    const separated = planSubdirectoryGroups(makeTabs(urls), {
      minTabsPerGroup: 2,
      respectSubdomains: true,
    });
    expect(separated.groups).toHaveLength(2);
    expect(byKey(separated.groups, 'subdir:foo.example.de')).toMatchObject({ tabIds: [1, 2] });
    expect(byKey(separated.groups, 'subdir:bar.example.de')).toMatchObject({ tabIds: [3, 4] });

    const merged = planSubdirectoryGroups(makeTabs(urls), {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });
    expect(merged.groups).toHaveLength(1);
    expect(byKey(merged.groups, 'subdir:example.de')).toMatchObject({
      tabIds: [1, 2, 3, 4],
      title: 'Example',
    });
  });

  it('respects minTabsPerGroup, pinned tabs, ineligible URLs, and custom templates', () => {
    const tabs = makeTabs(
      [
        'https://example.de/foo',
        'https://example.de/foo/bar',
        'https://example.de/foo/baz',
        'https://asd.com/a',
        'https://asd.com/b',
        'chrome://extensions',
      ],
      { 1: true },
    );
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });
    expect(plan.groups.map((group) => group.groupKey)).toEqual(['subdir:example.de/foo']);
    expect(byKey(plan.groups, 'subdir:example.de/foo')).toMatchObject({ tabIds: [2, 3] });
    expect(plan.ungroupedTabIds).toEqual([1, 4, 5, 6]);

    const custom = planSubdirectoryGroups(
      makeTabs(['https://example.de/foo', 'https://example.de/foo/bar']),
      {
        minTabsPerGroup: 2,
        respectSubdomains: false,
        naming: {
          subdirectory: '{domain}.{tld}{sep}{pathSegment} ({count})',
          separator: ' / ',
        },
      },
    );
    expect(custom.groups[0]?.title).toBe('Example.de / Foo (2)');
  });

  it('disambiguates same-window TLD collisions', () => {
    const tabs = makeTabs([
      'https://example.com/foo',
      'https://example.com/foo/bar',
      'https://example.de/foo',
      'https://example.de/foo/bar',
      'https://asd.com',
      'https://asd.com',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
      naming: { subdirectory: '{domain}{sep}{pathSegment}', separator: ' • ' },
    });
    expect(byKey(plan.groups, 'subdir:example.com/foo')?.title).toBe('Example.com • Foo');
    expect(byKey(plan.groups, 'subdir:example.de/foo')?.title).toBe('Example.de • Foo');
    expect(byKey(plan.groups, 'subdir:asd.com')?.title).toBe('Asd');
  });
});
