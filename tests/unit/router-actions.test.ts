import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleMessage } from '../../src/background/router';
import { MANAGED_GROUPS_KEY, SETTINGS_KEY } from '../../src/background/storage';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type ManagedGroupRecord,
} from '../../src/shared/types';

interface FakeTab {
  id: number;
  windowId: number;
  url?: string;
  title?: string;
  pinned: boolean;
  groupId: number;
  active: boolean;
}

interface FakeGroup {
  id: number;
  windowId: number;
  title: string;
  color: string;
  collapsed: boolean;
  shared: boolean;
}

function createHarness(
  settingsOverrides: Partial<ExtensionSettings> = {},
  managed: Record<string, ManagedGroupRecord> = {},
) {
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: {
      ...DEFAULT_SETTINGS,
      strategy: 'domain',
      ...settingsOverrides,
      naming: { ...DEFAULT_SETTINGS.naming, ...(settingsOverrides.naming ?? {}) },
      ai: { ...DEFAULT_SETTINGS.ai, ...(settingsOverrides.ai ?? {}) },
    },
    [MANAGED_GROUPS_KEY]: structuredClone(managed),
  };
  let nextTabId = 1;
  let nextGroupId = 100;
  const tabs: FakeTab[] = [];
  const groups: FakeGroup[] = [];

  function addTab(input: {
    id?: number;
    windowId?: number;
    url?: string;
    title?: string;
    pinned?: boolean;
    groupId?: number;
  }): FakeTab {
    const tab: FakeTab = {
      id: input.id ?? nextTabId++,
      windowId: input.windowId ?? 1,
      url: input.url,
      title: input.title ?? input.url ?? '',
      pinned: input.pinned ?? false,
      groupId: input.groupId ?? -1,
      active: false,
    };
    tabs.push(tab);
    if (tab.id >= nextTabId) nextTabId = tab.id + 1;
    return tab;
  }

  function addGroup(
    input: { id?: number; windowId?: number; title?: string; color?: string } = {},
  ) {
    const group: FakeGroup = {
      id: input.id ?? nextGroupId++,
      windowId: input.windowId ?? 1,
      title: input.title ?? '',
      color: input.color ?? 'grey',
      collapsed: false,
      shared: false,
    };
    groups.push(group);
    if (group.id >= nextGroupId) nextGroupId = group.id + 1;
    return group;
  }

  function pruneEmptyGroups() {
    for (let index = groups.length - 1; index >= 0; index -= 1) {
      if (!tabs.some((tab) => tab.groupId === groups[index]!.id)) groups.splice(index, 1);
    }
  }

  const queryTabs = vi.fn<
    (query: { windowId?: number; groupId?: number; active?: boolean }) => Promise<FakeTab[]>
  >(async (query) => {
    return tabs
      .filter((tab) => query.windowId === undefined || tab.windowId === query.windowId)
      .filter((tab) => query.groupId === undefined || tab.groupId === query.groupId)
      .filter((tab) => query.active === undefined || tab.active === query.active)
      .map((tab) => ({ ...tab }));
  });

  const getTabMock = vi.fn<(tabId: number) => Promise<FakeTab>>(async (tabId) => {
    const tab = tabs.find((candidate) => candidate.id === tabId);
    if (!tab) throw new Error(`Tab ${tabId} not found`);
    return { ...tab };
  });

  const updateTab = vi.fn<(tabId: number, props: Partial<FakeTab>) => Promise<FakeTab>>(
    async (tabId, props) => {
      const tab = tabs.find((candidate) => candidate.id === tabId);
      if (!tab) throw new Error(`Tab ${tabId} not found`);
      Object.assign(tab, props);
      return { ...tab };
    },
  );

  const ungroupTabs = vi.fn<(tabIds: number | number[]) => Promise<void>>(async (tabIds) => {
    const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
    for (const id of ids) {
      const tab = tabs.find((candidate) => candidate.id === id);
      if (tab) tab.groupId = -1;
    }
    pruneEmptyGroups();
  });

  const queryGroups = vi.fn<(query: { windowId?: number }) => Promise<FakeGroup[]>>(async (query) =>
    groups
      .filter((group) => query.windowId === undefined || group.windowId === query.windowId)
      .map((group) => ({ ...group })),
  );

  const updateGroup = vi.fn<(groupId: number, props: Partial<FakeGroup>) => Promise<FakeGroup>>(
    async (groupId, props) => {
      const group = groups.find((candidate) => candidate.id === groupId);
      if (!group) throw new Error(`Group ${groupId} not found`);
      Object.assign(group, props);
      return { ...group };
    },
  );

  const updateWindow = vi.fn<(windowId: number, props: { focused?: boolean }) => Promise<object>>(
    async (windowId, props) => ({ id: windowId, ...props }),
  );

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
          for (const [key, value] of Object.entries(values)) {
            store[key] = structuredClone(value);
          }
        }),
      },
    },
    tabs: {
      query: queryTabs,
      get: getTabMock,
      update: updateTab,
      ungroup: ungroupTabs,
    },
    tabGroups: {
      query: queryGroups,
      update: updateGroup,
    },
    windows: {
      update: updateWindow,
    },
  };

  function managedRecords(): Record<string, ManagedGroupRecord> {
    return (store[MANAGED_GROUPS_KEY] as Record<string, ManagedGroupRecord>) ?? {};
  }

  function findTab(tabId: number): FakeTab {
    const tab = tabs.find((candidate) => candidate.id === tabId);
    if (!tab) throw new Error(`Tab ${tabId} not found`);
    return tab;
  }

  return {
    chrome: chromeApi,
    addTab,
    addGroup,
    getTab: findTab,
    getGroup: (groupId: number) => groups.find((group) => group.id === groupId),
    getTabs: () => tabs,
    managedRecords,
    updateTab,
    ungroupTabs,
    updateGroup,
    updateWindow,
  };
}

function setup(
  settingsOverrides: Partial<ExtensionSettings> = {},
  managed: Record<string, ManagedGroupRecord> = {},
) {
  const harness = createHarness(settingsOverrides, managed);
  vi.stubGlobal('chrome', harness.chrome);
  return harness;
}

function managedRecord(groupId: number, windowId = 1): ManagedGroupRecord {
  return {
    groupId,
    windowId,
    groupKey: 'domain:example.com',
    strategy: 'domain',
    createdAt: 1,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CP3.2 managed group router actions', () => {
  it('renames and recolors a managed group', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Old', color: 'grey' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });

    const rename = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 200,
      title: 'Renamed',
    });
    expect(rename.ok).toBe(true);
    expect(h.updateGroup).toHaveBeenCalledWith(200, { title: 'Renamed' });
    expect(h.getGroup(200)?.title).toBe('Renamed');

    const recolor = await handleMessage({
      type: 'RECOLOR_MANAGED_GROUP',
      groupId: 200,
      color: 'orange',
    });
    expect(recolor.ok).toBe(true);
    expect(h.updateGroup).toHaveBeenCalledWith(200, { color: 'orange' });
    expect(h.getGroup(200)?.color).toBe('orange');
  });

  it('rejects rename, recolor, dissolve, and ungroup on user-created groups', async () => {
    const h = setup({ minTabsPerGroup: 2 });
    h.addGroup({ id: 500, title: 'Manual', color: 'grey' });
    const userTab = h.addTab({ url: 'https://example.com/a', groupId: 500 });

    const rename = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 500,
      title: 'Nope',
    });
    expect(rename).toMatchObject({
      ok: false,
      error: { code: 'GROUP_NOT_MANAGED' },
    });

    const recolor = await handleMessage({
      type: 'RECOLOR_MANAGED_GROUP',
      groupId: 500,
      color: 'red',
    });
    expect(recolor).toMatchObject({
      ok: false,
      error: { code: 'GROUP_NOT_MANAGED' },
    });

    const dissolve = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 500 });
    expect(dissolve).toMatchObject({
      ok: false,
      error: { code: 'GROUP_NOT_MANAGED' },
    });

    const ungroup = await handleMessage({ type: 'UNGROUP_TAB', tabId: userTab.id });
    expect(ungroup).toMatchObject({
      ok: false,
      error: { code: 'GROUP_NOT_MANAGED' },
    });

    expect(h.updateGroup).not.toHaveBeenCalled();
    expect(h.ungroupTabs).not.toHaveBeenCalled();
    expect(h.getGroup(500)?.title).toBe('Manual');
    expect(h.getTab(userTab.id).groupId).toBe(500);
    expect(h.managedRecords()).toEqual({});
  });

  it('dissolves a managed group and ungroups all of its tabs', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Example' });
    const a = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const b = h.addTab({ url: 'https://example.com/b', groupId: 200 });
    const outside = h.addTab({ url: 'https://other.org/x' });

    const result = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 200 });
    expect(result.ok).toBe(true);
    expect(h.getTab(a.id).groupId).toBe(-1);
    expect(h.getTab(b.id).groupId).toBe(-1);
    expect(h.getTab(outside.id).groupId).toBe(-1);
    expect(h.getGroup(200)).toBeUndefined();
    expect(h.managedRecords()).toEqual({});
  });

  it('ungroups a tab and auto-dissolves when the managed group drops below the minimum', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Example' });
    const a = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const b = h.addTab({ url: 'https://example.com/b', groupId: 200 });

    const result = await handleMessage({ type: 'UNGROUP_TAB', tabId: a.id });
    expect(result.ok).toBe(true);
    expect(h.getTab(a.id).groupId).toBe(-1);
    expect(h.getTab(b.id).groupId).toBe(-1);
    expect(h.getGroup(200)).toBeUndefined();
    expect(h.managedRecords()).toEqual({});
  });

  it('keeps a managed group when ungrouping a tab leaves enough tabs', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Example' });
    const a = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const b = h.addTab({ url: 'https://example.com/b', groupId: 200 });
    const c = h.addTab({ url: 'https://example.com/c', groupId: 200 });

    const result = await handleMessage({ type: 'UNGROUP_TAB', tabId: a.id });
    expect(result.ok).toBe(true);
    expect(h.getTab(a.id).groupId).toBe(-1);
    expect(h.getTab(b.id).groupId).toBe(200);
    expect(h.getTab(c.id).groupId).toBe(200);
    expect(h.getGroup(200)).toBeDefined();
    expect(Object.keys(h.managedRecords())).toEqual(['200']);
  });

  it('focuses a tab and its window for both managed and user-created groups', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Managed' });
    h.addGroup({ id: 500, title: 'Manual' });
    const managedTab = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const userTab = h.addTab({ url: 'https://example.org/b', groupId: 500 });

    const managedFocus = await handleMessage({
      type: 'FOCUS_TAB',
      tabId: managedTab.id,
      windowId: 1,
    });
    expect(managedFocus.ok).toBe(true);
    expect(h.updateTab).toHaveBeenCalledWith(managedTab.id, { active: true });
    expect(h.updateWindow).toHaveBeenCalledWith(1, { focused: true });
    expect(h.managedRecords()).toEqual({ '200': managedRecord(200) });

    const userFocus = await handleMessage({
      type: 'FOCUS_TAB',
      tabId: userTab.id,
      windowId: 1,
    });
    expect(userFocus.ok).toBe(true);
    expect(h.updateTab).toHaveBeenCalledWith(userTab.id, { active: true });
    expect(h.updateWindow).toHaveBeenCalledTimes(2);
  });
});
