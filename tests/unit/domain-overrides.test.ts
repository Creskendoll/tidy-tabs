import { describe, expect, it } from 'vitest';
import {
  BUILTIN_CATEGORIES,
  BUILTIN_CATEGORY_LABELS,
  createCustomCategory,
  createCustomCategoryId,
  deleteCustomCategory,
  getCategoryLabel,
  getDefaultCategoryLabel,
} from '../../src/shared/categories';
import { planGroups } from '../../src/shared/strategies';
import {
  DEFAULT_SETTINGS,
  type AiCacheEntry,
  type CategoryDefinition,
  type ExtensionSettings,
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

describe('CP3.1 categories', () => {
  it('exports the canonical 12 built-in categories in order with labels and colors', () => {
    expect(BUILTIN_CATEGORIES.map(({ id, color, builtIn }) => ({ id, color, builtIn }))).toEqual([
      { id: 'productivity', color: 'blue', builtIn: true },
      { id: 'development', color: 'purple', builtIn: true },
      { id: 'social-media', color: 'pink', builtIn: true },
      { id: 'news', color: 'red', builtIn: true },
      { id: 'entertainment', color: 'orange', builtIn: true },
      { id: 'shopping', color: 'yellow', builtIn: true },
      { id: 'finance', color: 'green', builtIn: true },
      { id: 'education', color: 'cyan', builtIn: true },
      { id: 'communication', color: 'blue', builtIn: true },
      { id: 'travel', color: 'green', builtIn: true },
      { id: 'reference', color: 'grey', builtIn: true },
      { id: 'ai-tools', color: 'purple', builtIn: true },
    ]);
    expect(Object.keys(BUILTIN_CATEGORY_LABELS)).toHaveLength(12);
    expect(getDefaultCategoryLabel('social-media')).toBe('Social Media');
    expect(getDefaultCategoryLabel('ai-tools')).toBe('AI & Tools');
    expect(getCategoryLabel(BUILTIN_CATEGORIES[0]!)).toBe('Productivity');
    expect(getCategoryLabel({ id: 'custom-oss', builtIn: false, customLabel: 'Open Source' })).toBe(
      'Open Source',
    );
  });

  it('slugifies and deduplicates custom category IDs', () => {
    expect(createCustomCategoryId('Gaming & Esports')).toBe('custom-gaming-esports');
    expect(createCustomCategoryId('  AI   Research  ')).toBe('custom-ai-research');
    expect(createCustomCategoryId('!!!')).toBe('custom-category');
    expect(createCustomCategoryId('Gaming', ['custom-gaming'])).toBe('custom-gaming-2');
    expect(createCustomCategoryId('Gaming', ['custom-gaming', 'custom-gaming-2'])).toBe(
      'custom-gaming-3',
    );

    const created = createCustomCategory('Gaming', BUILTIN_CATEGORIES, 'orange');
    expect(created).toEqual({
      id: 'custom-gaming',
      builtIn: false,
      customLabel: 'Gaming',
      color: 'orange',
    });
  });

  it('cascade-deletes custom categories, referencing rules, and AI cache entries', () => {
    const categories: CategoryDefinition[] = [
      ...BUILTIN_CATEGORIES.map((category) => ({ ...category })),
      { id: 'custom-gaming', builtIn: false, customLabel: 'Gaming', color: 'orange' },
      { id: 'custom-work', builtIn: false, customLabel: 'Work' },
    ];
    const domainRules = [
      { domain: 'store.steampowered.com', categoryId: 'custom-gaming', includeSubdomains: true },
      { domain: 'docs.example.com', categoryId: 'development', includeSubdomains: true },
      { domain: 'twitch.tv', categoryId: 'custom-gaming', includeSubdomains: false },
    ];
    const aiCache: Record<string, AiCacheEntry> = {
      'steampowered.com': {
        domain: 'steampowered.com',
        categoryId: 'custom-gaming',
        source: 'ai',
        updatedAt: 1,
      },
      'docs.example.com': {
        domain: 'docs.example.com',
        categoryId: 'development',
        source: 'user-override',
        updatedAt: 2,
      },
    };

    const result = deleteCustomCategory(categories, domainRules, 'custom-gaming', aiCache);
    expect(result).not.toBeNull();
    expect(result?.categories.map((category) => category.id)).not.toContain('custom-gaming');
    expect(result?.categories.map((category) => category.id)).toContain('custom-work');
    expect(result?.domainRules).toEqual([
      { domain: 'docs.example.com', categoryId: 'development', includeSubdomains: true },
    ]);
    expect(result?.aiCache?.['steampowered.com']?.categoryId).toBeNull();
    expect(result?.aiCache?.['docs.example.com']?.categoryId).toBe('development');
    expect(deleteCustomCategory(categories, domainRules, 'development')).toBeNull();
  });
});

describe('CP3.1 global domain overrides', () => {
  it('groups domain-rule matches by category under the Base Domain strategy', () => {
    const settings = makeSettings({
      strategy: 'domain',
      domainOverridesEnabled: true,
      minTabsPerGroup: 2,
      domainRules: [
        { domain: 'github.com', categoryId: 'development', includeSubdomains: true },
        { domain: 'gitlab.com', categoryId: 'development', includeSubdomains: true },
      ],
    });
    const plan = planGroups(
      [
        { tabId: 1, url: 'https://github.com/a' },
        { tabId: 2, url: 'https://gitlab.com/b' },
      ],
      settings,
    );
    expect(plan.groups).toEqual([
      {
        groupKey: 'cat:development',
        title: 'Development',
        tabIds: [1, 2],
        categoryId: 'development',
        strategy: 'override',
      },
    ]);
    expect(plan.ungroupedTabIds).toEqual([]);
  });

  it('ignores domain rules when the global override toggle is off', () => {
    const baseRules = [
      { domain: 'example.com', categoryId: 'development', includeSubdomains: false },
    ];
    const tabs = [
      { tabId: 1, url: 'https://example.com/a' },
      { tabId: 2, url: 'https://example.com/b' },
    ];

    const disabled = planGroups(
      tabs,
      makeSettings({
        strategy: 'domain',
        domainOverridesEnabled: false,
        domainRules: baseRules,
      }),
    );
    expect(disabled.groups).toHaveLength(1);
    expect(disabled.groups[0]).toMatchObject({
      groupKey: 'domain:example.com',
      title: 'Example',
    });

    const enabled = planGroups(
      tabs,
      makeSettings({
        strategy: 'domain',
        domainOverridesEnabled: true,
        domainRules: baseRules,
      }),
    );
    expect(enabled.groups).toHaveLength(1);
    expect(enabled.groups[0]).toMatchObject({
      groupKey: 'cat:development',
      title: 'Development',
      strategy: 'override',
    });
  });

  it('prefers exact hostname rules, then the longest includeSubdomains suffix', () => {
    const settings = makeSettings({
      strategy: 'domain',
      minTabsPerGroup: 2,
      domainRules: [
        { domain: 'example.com', categoryId: 'news', includeSubdomains: true },
        { domain: 'docs.example.com', categoryId: 'education', includeSubdomains: true },
        { domain: 'api.docs.example.com', categoryId: 'reference', includeSubdomains: false },
      ],
    });
    const plan = planGroups(
      [
        { tabId: 1, url: 'https://www.example.com/a' },
        { tabId: 2, url: 'https://shop.example.com/b' },
        { tabId: 3, url: 'https://sub.docs.example.com/a' },
        { tabId: 4, url: 'https://docs.example.com/b' },
        { tabId: 5, url: 'https://api.docs.example.com/a' },
        { tabId: 6, url: 'https://api.docs.example.com/b' },
      ],
      settings,
    );
    const byCategory = Object.fromEntries(
      plan.groups.map((group) => [group.categoryId, group.tabIds]),
    );
    expect(byCategory.news).toEqual([1, 2]);
    expect(byCategory.education).toEqual([3, 4]);
    expect(byCategory.reference).toEqual([5, 6]);
  });

  it('keeps small override buckets ungrouped and passes unmatched tabs to the active strategy', () => {
    const settings = makeSettings({
      strategy: 'domain',
      minTabsPerGroup: 2,
      domainRules: [
        { domain: 'mail.example.com', categoryId: 'communication', includeSubdomains: false },
      ],
    });
    const plan = planGroups(
      [
        { tabId: 1, url: 'https://mail.example.com/a' },
        { tabId: 2, url: 'https://www.example.com/a' },
        { tabId: 3, url: 'https://www.example.com/b' },
      ],
      settings,
    );
    expect(plan.groups).toEqual([
      {
        groupKey: 'domain:example.com',
        title: 'Example',
        tabIds: [2, 3],
        domain: 'Example',
        tld: 'com',
        subdomain: 'www',
        pathSegment: '',
      },
    ]);
    expect(plan.ungroupedTabIds).toEqual([1]);
  });

  it('uses the category template and custom labels for override group titles', () => {
    const settings = makeSettings({
      strategy: 'domain',
      minTabsPerGroup: 2,
      categories: [
        ...BUILTIN_CATEGORIES.map((category) => ({ ...category })),
        { id: 'custom-oss', builtIn: false, customLabel: 'Open Source', color: 'green' },
      ],
      naming: { ...DEFAULT_SETTINGS.naming, category: '{category} ({count})' },
      domainRules: [{ domain: 'github.com', categoryId: 'custom-oss', includeSubdomains: true }],
    });
    const plan = planGroups(
      [
        { tabId: 1, url: 'https://github.com/a' },
        { tabId: 2, url: 'https://github.com/b' },
      ],
      settings,
    );
    expect(plan.groups[0]?.title).toBe('Open Source (2)');
    expect(plan.groups[0]?.categoryId).toBe('custom-oss');
  });
});
