import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerLifecycleListeners } from '../../src/background/lifecycle';
import { handleMessage } from '../../src/background/router';
import { SETTINGS_KEY } from '../../src/background/storage';
import {
  BUILTIN_CATEGORIES,
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type ManagedGroupRecord,
} from '../../src/shared/types';

type Listener = (...args: any[]) => unknown;

interface FakeTab {
  id: number;
  windowId: number;
  url?: string;
  title?: string;
  pinned: boolean;
  groupId: number;
  active: boolean;
  index: number;
}

interface FakeGroup {
  id: number;
  windowId: number;
  title: string;
  color: string;
  collapsed: boolean;
  shared: boolean;
}

function createHarness(settingsOverrides: Partial<ExtensionSettings> = {}) {
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: {
      ...DEFAULT_SETTINGS,
      strategy: 'category',
      ...settingsOverrides,
      naming: { ...DEFAULT_SETTINGS.naming, ...(settingsOverrides.naming ?? {}) },
      categories: (settingsOverrides.categories ?? BUILTIN_CATEGORIES).map((category) => ({
        ...category,
      })),
      ai: { ...DEFAULT_SETTINGS.ai, ...(settingsOverrides.ai ?? {}) },
    },
  };
  let nextTabId = 1;
  let nextGroupId = 100;
  const tabs: FakeTab[] = [];
  const groups: FakeGroup[] = [];
  const tabUpdatedListeners: Listener[] = [];

  function addTab(input: {
    url?: string;
    title?: string;
    pinned?: boolean;
    groupId?: number;
  }): FakeTab {
    const tab: FakeTab = {
      id: nextTabId++,
      windowId: 1,
      url: input.url,
      title: input.title ?? input.url ?? '',
      pinned: input.pinned ?? false,
      groupId: input.groupId ?? -1,
      active: false,
      index: tabs.length,
    };
    tabs.push(tab);
    return tab;
  }

  function pruneEmptyGroups() {
    for (let index = groups.length - 1; index >= 0; index -= 1) {
      if (!tabs.some((tab) => tab.groupId === groups[index].id)) groups.splice(index, 1);
    }
  }

  const chromeApi = {
    storage: {
      local: {
        get: vi.fn<(key: string | string[]) => Promise<Record<string, unknown>>>(async (key) => {
          const keys = Array.isArray(key) ? key : [key];
          const result: Record<string, unknown> = {};
          for (const item of keys) {
            if (item in store) result[item] = structuredClone(store[item]);
          }
          return result;
        }),
        set: vi.fn<(values: Record<string, unknown>) => Promise<void>>(async (values) => {
          for (const [key, value] of Object.entries(values)) store[key] = structuredClone(value);
        }),
      },
    },
    tabs: {
      query: vi.fn<(query: { windowId?: number }) => Promise<FakeTab[]>>(async (query) =>
        tabs
          .filter((tab) => query.windowId === undefined || tab.windowId === query.windowId)
          .map((tab) => ({ ...tab })),
      ),
      get: vi.fn<(tabId: number) => Promise<FakeTab>>(async (tabId) => {
        const tab = tabs.find((candidate) => candidate.id === tabId);
        if (!tab) throw new Error(`Tab ${tabId} not found`);
        return { ...tab };
      }),
      group: vi.fn<
        (options: {
          tabIds: number | number[];
          groupId?: number;
          createProperties?: { windowId?: number };
        }) => Promise<number>
      >(async (options) => {
        const ids = Array.isArray(options.tabIds) ? options.tabIds : [options.tabIds];
        let groupId = options.groupId;
        if (groupId === undefined) {
          groupId = nextGroupId++;
          groups.push({
            id: groupId,
            windowId: options.createProperties?.windowId ?? 1,
            title: '',
            color: 'grey',
            collapsed: false,
            shared: false,
          });
        }
        for (const id of ids) {
          const tab = tabs.find((candidate) => candidate.id === id);
          if (!tab) throw new Error(`Tab ${id} not found`);
          tab.groupId = groupId;
        }
        pruneEmptyGroups();
        return groupId;
      }),
      ungroup: vi.fn<(tabIds: number | number[]) => Promise<void>>(async (tabIds) => {
        const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
        for (const id of ids) {
          const tab = tabs.find((candidate) => candidate.id === id);
          if (tab) tab.groupId = -1;
        }
        pruneEmptyGroups();
      }),
      onUpdated: { addListener: (fn: Listener) => tabUpdatedListeners.push(fn) },
      onRemoved: { addListener: () => undefined },
      onDetached: { addListener: () => undefined },
    },
    tabGroups: {
      query: vi.fn<(query: { windowId?: number }) => Promise<FakeGroup[]>>(async (query) =>
        groups
          .filter((group) => query.windowId === undefined || group.windowId === query.windowId)
          .map((group) => ({ ...group })),
      ),
      update: vi.fn<(groupId: number, props: Partial<FakeGroup>) => Promise<FakeGroup>>(
        async (groupId, props) => {
          const group = groups.find((candidate) => candidate.id === groupId);
          if (!group) throw new Error(`Group ${groupId} not found`);
          Object.assign(group, props);
          return { ...group };
        },
      ),
      onRemoved: { addListener: () => undefined },
    },
    commands: {
      getAll: vi.fn<() => Promise<unknown[]>>(async () => []),
      onCommand: { addListener: () => undefined },
    },
    runtime: { onMessage: { addListener: () => undefined } },
    windows: { getLastFocused: vi.fn<() => Promise<{ id: number }>>(async () => ({ id: 1 })) },
  };

  async function navigate(tab: FakeTab, url: string, title: string) {
    tab.url = url;
    tab.title = title;
    for (const listener of tabUpdatedListeners) {
      listener(tab.id, { url, status: 'complete' }, { ...tab });
    }
    for (let index = 0; index < 3; index += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  function managedRecords(): Record<string, ManagedGroupRecord> {
    return (store.tt_managed_groups as Record<string, ManagedGroupRecord>) ?? {};
  }

  return {
    chrome: chromeApi,
    addTab,
    navigate,
    managedRecords,
    getTabs: () => tabs,
    getGroups: () => groups,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CP4.3 category executor wiring', () => {
  it('groups manual category matches, skips restricted tabs, and leaves unmatched tabs alone', async () => {
    const h = createHarness({ strategy: 'category', minTabsPerGroup: 2 });
    vi.stubGlobal('chrome', h.chrome);
    registerLifecycleListeners();

    const newsA = h.addTab({ url: 'https://www.bbc.com/news/world', title: 'Breaking headlines' });
    const newsB = h.addTab({ url: 'https://www.cnn.com/story', title: 'World news' });
    const devA = h.addTab({ url: 'https://github.com/org/repo', title: 'Repository' });
    const devB = h.addTab({ url: 'https://gitlab.com/org/repo', title: 'Repository' });
    h.addTab({ url: 'https://example.org/random', title: 'Random page' });
    h.addTab({ url: undefined, title: 'Restricted host' });
    h.addTab({ url: 'chrome://extensions', title: 'Extensions' });
    h.addTab({ url: 'https://news.ycombinator.com/item', title: 'News', pinned: true });

    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(result).toMatchObject({ ok: true, data: { groupCount: 2, groupedTabCount: 4 } });

    const byTitle = Object.fromEntries(h.getGroups().map((group) => [group.title, group]));
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === byTitle.News!.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([newsA.id, newsB.id].sort());
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === byTitle.Development!.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([devA.id, devB.id].sort());
    expect(h.getTabs().filter((tab) => tab.groupId === -1)).toHaveLength(4);
    expect(
      Object.values(h.managedRecords())
        .map((record) => record.groupKey)
        .sort(),
    ).toEqual(['cat:development', 'cat:news']);
  });

  it('auto-groups category tabs on navigation once minTabsPerGroup is reached', async () => {
    const h = createHarness({ strategy: 'category', autoGrouping: true, minTabsPerGroup: 2 });
    vi.stubGlobal('chrome', h.chrome);
    registerLifecycleListeners();

    const newsA = h.addTab({ url: 'https://www.bbc.com/news/world', title: 'Breaking headlines' });
    const newsB = h.addTab({ url: 'https://start.example/page', title: 'Start' });
    await h.navigate(newsB, 'https://www.cnn.com/story', 'World news');

    expect(h.getGroups()).toHaveLength(1);
    const newsGroup = h.getGroups()[0]!;
    expect(newsGroup.title).toBe('News');
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === newsGroup.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([newsA.id, newsB.id].sort());
    expect(Object.values(h.managedRecords())[0]).toMatchObject({
      groupKey: 'cat:news',
      strategy: 'category',
    });

    const devA = h.addTab({ url: 'https://start.example/other', title: 'Other' });
    await h.navigate(devA, 'https://github.com/org/repo', 'Repository');
    expect(h.getGroups()).toHaveLength(1);

    const devB = h.addTab({ url: 'https://start.example/other2', title: 'Other' });
    await h.navigate(devB, 'https://gitlab.com/org/repo', 'Repository');
    expect(h.getGroups()).toHaveLength(2);
    expect(
      h
        .getGroups()
        .map((group) => group.title)
        .sort(),
    ).toEqual(['Development', 'News']);
  });

  it('combines rule-matched and keyword-matched tabs into one category group', async () => {
    const h = createHarness({
      strategy: 'category',
      minTabsPerGroup: 2,
      domainOverridesEnabled: true,
      domainRules: [{ domain: 'gitlab.com', categoryId: 'development', includeSubdomains: true }],
    });
    vi.stubGlobal('chrome', h.chrome);
    registerLifecycleListeners();

    h.addTab({ url: 'https://github.com/org/repo', title: 'Repository' });
    h.addTab({ url: 'https://gitlab.com/org/repo', title: 'Repository' });
    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(result).toMatchObject({ ok: true, data: { groupCount: 1, groupedTabCount: 2 } });
    expect(h.getGroups().map((group) => group.title)).toEqual(['Development']);
  });
});
