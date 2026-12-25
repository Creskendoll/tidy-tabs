import { describe, expect, it, vi } from 'vitest';
import {
  BUILTIN_CATEGORIES,
  buildTabSignals,
  classifyTabCategory,
} from '../../src/shared/categories';
import { planGroups, planGroupsAsync } from '../../src/shared/strategies';
import {
  DEFAULT_SETTINGS,
  type CategoryDefinition,
  type ExtensionSettings,
  type StrategyTab,
} from '../../src/shared/types';

function makeSettings(overrides: Partial<ExtensionSettings> = {}): ExtensionSettings {
  return {
    ...DEFAULT_SETTINGS,
    categories: BUILTIN_CATEGORIES.map((category) => ({ ...category })),
    naming: { ...DEFAULT_SETTINGS.naming },
    ai: { ...DEFAULT_SETTINGS.ai },
    ...overrides,
  };
}

function classify(url: string, title = ''): string | null {
  const signals = buildTabSignals(url, title);
  if (!signals) throw new Error(`Expected eligible URL: ${url}`);
  return classifyTabCategory(signals);
}

describe('CP4.2 deterministic URL/title keyword classifier', () => {
  it('covers all 12 built-in categories using domain and title keywords', () => {
    const samples: Array<[string, string]> = [
      ['https://www.notion.so/workspace', 'Project Board'],
      ['https://github.com/org/repo', 'Repository'],
      ['https://www.reddit.com/r/all', 'Social feed'],
      ['https://www.bbc.com/news/world', 'Breaking headlines'],
      ['https://www.youtube.com/watch?v=1', 'Music video'],
      ['https://www.amazon.com/dp/123', 'Shopping cart'],
      ['https://www.paypal.com/activity', 'Payment history'],
      ['https://www.coursera.org/learn', 'Online course'],
      ['https://mail.google.com/mail/u/0', 'Inbox'],
      ['https://www.booking.com/hotel', 'Hotel reservation'],
      ['https://en.wikipedia.org/wiki/Tab', 'Encyclopedia reference'],
      ['https://chat.openai.com/c/1', 'ChatGPT prompt'],
    ];
    for (const [url, title] of samples) {
      const signals = buildTabSignals(url, title)!;
      expect(classifyTabCategory(signals)).toBe(
        BUILTIN_CATEGORIES.find((category) => category.id === classifyTabCategory(signals))?.id,
      );
      expect(classifyTabCategory(signals)).not.toBeNull();
    }
    expect(classify('https://www.notion.so/workspace', 'Project Board')).toBe('productivity');
    expect(classify('https://github.com/org/repo', 'Repository')).toBe('development');
    expect(classify('https://www.reddit.com/r/all', 'Social feed')).toBe('social-media');
    expect(classify('https://www.bbc.com/news/world', 'Breaking headlines')).toBe('news');
    expect(classify('https://www.youtube.com/watch?v=1', 'Music video')).toBe('entertainment');
    expect(classify('https://www.amazon.com/dp/123', 'Shopping cart')).toBe('shopping');
    expect(classify('https://www.paypal.com/activity', 'Payment history')).toBe('finance');
    expect(classify('https://www.coursera.org/learn', 'Online course')).toBe('education');
    expect(classify('https://mail.google.com/mail/u/0', 'Inbox')).toBe('communication');
    expect(classify('https://www.booking.com/hotel', 'Hotel reservation')).toBe('travel');
    expect(classify('https://en.wikipedia.org/wiki/Tab', 'Encyclopedia reference')).toBe(
      'reference',
    );
    expect(classify('https://chat.openai.com/c/1', 'ChatGPT prompt')).toBe('ai-tools');
  });

  it('classifies from path and title keywords without domain matches', () => {
    expect(classify('https://example.org/latest-news/story', 'Breaking News')).toBe('news');
    expect(classify('https://example.org/blog/programming', 'TypeScript tutorial')).toBe(
      'development',
    );
    expect(classify('https://example.org/deals/cart', 'Shopping deals')).toBe('shopping');
  });

  it('uses token-aware matching to avoid false substring matches', () => {
    expect(
      classify(
        'https://example.org/newsletter',
        'A newsletter about redevelopment and shoppinglist weatherproofing',
      ),
    ).toBeNull();
    expect(classify('https://example.org/page', 'Random Page')).toBeNull();
  });
});

describe('CP4.2 Site Category strategy fallback chain', () => {
  it('matches domain rules first and stops before keyword classification or AI', async () => {
    const categories: CategoryDefinition[] = [
      ...BUILTIN_CATEGORIES.map((category) => ({ ...category })),
      { id: 'custom-oss', builtIn: false, customLabel: 'Open Source' },
    ];
    const settings = makeSettings({
      strategy: 'category',
      minTabsPerGroup: 2,
      categories,
      domainOverridesEnabled: true,
      domainRules: [{ domain: 'github.com', categoryId: 'custom-oss', includeSubdomains: true }],
    });
    const ai = vi.fn<() => string>(() => 'development');
    let signalsRead = false;
    const tab: StrategyTab = { tabId: 1, url: 'https://github.com/a', title: 'Code' };
    Object.defineProperty(tab, 'signals', {
      get() {
        signalsRead = true;
        return buildTabSignals(tab.url, tab.title);
      },
    });
    const second: StrategyTab = { tabId: 2, url: 'https://gist.github.com/b', title: 'Code' };

    const plan = await planGroupsAsync([tab, second], settings, { classifyWithAi: ai });
    expect(signalsRead).toBe(false);
    expect(ai).not.toHaveBeenCalled();
    expect(plan.groups).toEqual([
      {
        groupKey: 'cat:custom-oss',
        title: 'Open Source',
        tabIds: [1, 2],
        categoryId: 'custom-oss',
        strategy: 'category',
      },
    ]);
  });

  it('combines rule-matched and keyword-matched tabs in the same category bucket', () => {
    const settings = makeSettings({
      strategy: 'category',
      minTabsPerGroup: 2,
      domainOverridesEnabled: true,
      domainRules: [{ domain: 'gitlab.com', categoryId: 'development', includeSubdomains: true }],
    });
    const plan = planGroups(
      [
        { tabId: 1, url: 'https://github.com/org/repo', title: 'Repository' },
        { tabId: 2, url: 'https://gitlab.com/org/repo', title: 'Repository' },
      ],
      settings,
    );
    expect(plan.groups).toEqual([
      {
        groupKey: 'cat:development',
        title: 'Development',
        tabIds: [1, 2],
        categoryId: 'development',
        strategy: 'category',
      },
    ]);
    expect(plan.ungroupedTabIds).toEqual([]);
  });

  it('ignores domain rules when the override toggle is off and falls through to keywords', () => {
    const settings = makeSettings({
      strategy: 'category',
      minTabsPerGroup: 2,
      domainOverridesEnabled: false,
      domainRules: [{ domain: 'github.com', categoryId: 'news', includeSubdomains: true }],
    });
    const plan = planGroups(
      [
        { tabId: 1, url: 'https://github.com/a', title: 'Code repository' },
        { tabId: 2, url: 'https://stackoverflow.com/q/1', title: 'Programming question' },
      ],
      settings,
    );
    expect(plan.groups.map((group) => group.categoryId)).toEqual(['development']);
  });

  it('applies minTabsPerGroup per category and leaves unmatched or small buckets ungrouped', () => {
    const settings = makeSettings({ strategy: 'category', minTabsPerGroup: 2 });
    const plan = planGroups(
      [
        { tabId: 1, url: 'https://github.com/a', title: 'Repository' },
        { tabId: 2, url: 'https://example.org/page', title: 'Random' },
        { tabId: 3, url: 'https://www.bbc.com/news/world', title: 'Headlines' },
        { tabId: 4, url: 'https://www.cnn.com/story', title: 'Breaking news' },
        { tabId: 5, url: 'chrome://extensions', title: 'Extensions' },
        { tabId: 6, url: 'https://www.bbc.co.uk/news/world', title: 'Headlines', pinned: true },
      ],
      settings,
    );
    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]).toMatchObject({
      groupKey: 'cat:news',
      tabIds: [3, 4],
      title: 'News',
    });
    expect(plan.ungroupedTabIds).toEqual([1, 2, 5, 6]);
  });

  it('calls the AI callback only for unmatched tabs and validates returned category IDs', async () => {
    const categories: CategoryDefinition[] = [
      ...BUILTIN_CATEGORIES.map((category) => ({ ...category })),
      { id: 'custom-oss', builtIn: false, customLabel: 'Open Source' },
    ];
    const settings = makeSettings({
      strategy: 'category',
      minTabsPerGroup: 2,
      categories,
    });
    const allowedCalls: string[][] = [];
    const ai = vi.fn<
      (tab: StrategyTab, signals: unknown, allowed: string[]) => Promise<string | null>
    >(async (_tab, _signals, allowed) => {
      allowedCalls.push(allowed);
      return 'custom-oss';
    });
    const tabs: StrategyTab[] = [
      { tabId: 1, url: 'https://github.com/a', title: 'Repository' },
      { tabId: 2, url: 'https://unknown.example/a', title: 'Random page' },
      { tabId: 3, url: 'https://unknown.example/b', title: 'Random page' },
    ];

    const plan = await planGroupsAsync(tabs, settings, { classifyWithAi: ai });
    expect(ai).toHaveBeenCalledTimes(2);
    expect(allowedCalls[0]).toEqual(categories.map((category) => category.id));
    expect(plan.groups).toEqual([
      {
        groupKey: 'cat:custom-oss',
        title: 'Open Source',
        tabIds: [2, 3],
        categoryId: 'custom-oss',
        strategy: 'category',
      },
    ]);
    expect(plan.ungroupedTabIds).toContain(1);

    const hallucinating = vi.fn<() => Promise<string>>(async () => 'nonexistent-category');
    const hallucinatedPlan = await planGroupsAsync(
      [
        { tabId: 1, url: 'https://unknown.example/a', title: 'Random page' },
        { tabId: 2, url: 'https://unknown.example/b', title: 'Random page' },
      ],
      settings,
      { classifyWithAi: hallucinating },
    );
    expect(hallucinatedPlan.groups).toEqual([]);
    expect(hallucinatedPlan.ungroupedTabIds).toEqual([1, 2]);
  });

  it('supports a category label resolver and custom category template', async () => {
    const settings = makeSettings({
      strategy: 'category',
      minTabsPerGroup: 2,
      naming: { ...DEFAULT_SETTINGS.naming, category: '{category} ({count})' },
    });
    const plan = await planGroupsAsync(
      [
        { tabId: 1, url: 'https://github.com/a', title: 'Repository' },
        { tabId: 2, url: 'https://gitlab.com/b', title: 'Repository' },
      ],
      settings,
      {
        resolveCategoryLabel: (category) =>
          category.id === 'development' ? 'Entwicklung' : getLabel(category.id),
      },
    );
    expect(plan.groups[0]?.title).toBe('Entwicklung (2)');
  });
});

function getLabel(id: string): string {
  return BUILTIN_CATEGORIES.find((category) => category.id === id)?.id ?? id;
}
