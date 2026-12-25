import { describe, expect, it } from 'vitest';
import { planDomainGroups } from '../../src/shared/strategies/domain';
import { DEFAULT_SETTINGS } from '../../src/shared/types';

function makeTabs(urls: Array<string | undefined>, overrides: Record<number, boolean> = {}) {
  return urls.map((url, index) => ({
    tabId: index + 1,
    url,
    pinned: overrides[index + 1] ?? false,
  }));
}

describe('Base Domain grouping strategy', () => {
  it('passes the reference test case with subdomains ignored', () => {
    const tabs = makeTabs([
      'https://foo.example.de',
      'https://qwe.example.de/foo/bar',
      'https://example.de/foo/baz',
      'https://asd.com',
      'https://asd.com/baz',
      'https://single.org/page',
    ]);
    const plan = planDomainGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
      naming: DEFAULT_SETTINGS.naming,
    });

    expect(plan.groups).toHaveLength(2);
    const example = plan.groups.find((group) => group.groupKey === 'domain:example.de');
    expect(example).toMatchObject({
      tabIds: [1, 2, 3],
      title: 'Example',
      domain: 'Example',
      tld: 'de',
    });
    const asd = plan.groups.find((group) => group.groupKey === 'domain:asd.com');
    expect(asd).toMatchObject({ tabIds: [4, 5], title: 'Asd' });
    expect(plan.ungroupedTabIds).toEqual([6]);
  });

  it('separates subdomains when respectSubdomains is true', () => {
    const tabs = makeTabs([
      'https://foo.example.de/1',
      'https://foo.example.de/2',
      'https://bar.example.de/1',
    ]);
    const plan = planDomainGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: true,
    });

    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]).toMatchObject({
      groupKey: 'domain:foo.example.de',
      tabIds: [1, 2],
    });
    expect(plan.ungroupedTabIds).toEqual([3]);
  });

  it('keeps example.com and example.de separate and disambiguates same-window TLD collisions', () => {
    const tabs = makeTabs([
      'https://example.com/a',
      'https://example.com/b',
      'https://example.de/a',
      'https://example.de/b',
    ]);
    const plan = planDomainGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });

    expect(plan.groups).toHaveLength(2);
    expect(plan.groups.find((group) => group.groupKey === 'domain:example.com')?.title).toBe(
      'Example.com',
    );
    expect(plan.groups.find((group) => group.groupKey === 'domain:example.de')?.title).toBe(
      'Example.de',
    );
  });

  it('omits the TLD suffix when only one TLD exists in the window', () => {
    const tabs = makeTabs(['https://example.de/a', 'https://example.de/b']);
    const plan = planDomainGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });
    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0].title).toBe('Example');
  });

  it('respects minTabsPerGroup and skips pinned or ineligible tabs', () => {
    const tabs = makeTabs(
      [
        'https://example.de/a',
        'https://example.de/b',
        'https://example.de/c',
        'https://example.de/d',
        'https://asd.com/a',
        'https://asd.com/b',
        'chrome://extensions',
      ],
      { 1: true },
    );
    const plan = planDomainGroups(tabs, {
      minTabsPerGroup: 3,
      respectSubdomains: false,
    });

    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]).toMatchObject({
      groupKey: 'domain:example.de',
      tabIds: [2, 3, 4],
      title: 'Example',
    });
    expect(plan.ungroupedTabIds).toContain(1);
    expect(plan.ungroupedTabIds).toContain(5);
    expect(plan.ungroupedTabIds).toContain(6);
    expect(plan.ungroupedTabIds).toContain(7);
  });
});
