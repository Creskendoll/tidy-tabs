import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerLifecycleListeners } from '../../src/background/lifecycle';
import type { GroupNowResult, WindowGroupSnapshot } from '../../src/shared/messages';
import { handleMessage, registerRouter } from '../../src/background/router';
import { SETTINGS_KEY } from '../../src/background/storage';
import {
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
  favIconUrl?: string;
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
      strategy: 'domain',
      ...settingsOverrides,
      naming: { ...DEFAULT_SETTINGS.naming, ...(settingsOverrides.naming ?? {}) },
      ai: { ...DEFAULT_SETTINGS.ai, ...(settingsOverrides.ai ?? {}) },
    },
  };
  let nextTabId = 1;
  let nextGroupId = 100;
  const tabs: FakeTab[] = [];
  const groups: FakeGroup[] = [];
  const listeners = {
    tabUpdated: [] as Listener[],
    tabRemoved: [] as Listener[],
    tabDetached: [] as Listener[],
    groupRemoved: [] as Listener[],
    command: [] as Listener[],
    message: [] as Listener[],
  };

  function addTab(input: {
    id?: number;
    windowId?: number;
    url?: string;
    title?: string;
    pinned?: boolean;
    groupId?: number;
    active?: boolean;
    favIconUrl?: string;
  }): FakeTab {
    const tab: FakeTab = {
      id: input.id ?? nextTabId++,
      windowId: input.windowId ?? 1,
      url: input.url,
      title: input.title ?? input.url ?? '',
      pinned: input.pinned ?? false,
      groupId: input.groupId ?? -1,
      active: input.active ?? false,
      index: tabs.length,
      favIconUrl: input.favIconUrl,
    };
    tabs.push(tab);
    if (tab.id >= nextTabId) nextTabId = tab.id + 1;
    return tab;
  }

  function addGroup(
    input: {
      id?: number;
      windowId?: number;
      title?: string;
      color?: string;
    } = {},
  ): FakeGroup {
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
      if (!tabs.some((tab) => tab.groupId === groups[index].id)) {
        groups.splice(index, 1);
      }
    }
  }

  const groupTabs = vi.fn<
    (options: {
      tabIds: number | number[];
      groupId?: number;
      createProperties?: { windowId?: number };
    }) => Promise<number>
  >(async (options) => {
    const ids = Array.isArray(options.tabIds) ? options.tabIds : [options.tabIds];
    let groupId = options.groupId;
    if (groupId === undefined) {
      const first = tabs.find((tab) => tab.id === ids[0]);
      groupId = nextGroupId++;
      groups.push({
        id: groupId,
        windowId: options.createProperties?.windowId ?? first?.windowId ?? 1,
        title: '',
        color: 'grey',
        collapsed: false,
        shared: false,
      });
    }
    if (!groups.some((group) => group.id === groupId)) {
      throw new Error(`Group ${groupId} not found`);
    }
    for (const id of ids) {
      const tab = tabs.find((candidate) => candidate.id === id);
      if (!tab) throw new Error(`Tab ${id} not found`);
      tab.groupId = groupId;
    }
    pruneEmptyGroups();
    return groupId;
  });

  const ungroupTabs = vi.fn<(tabIds: number | number[]) => Promise<void>>(async (tabIds) => {
    const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
    for (const id of ids) {
      const tab = tabs.find((candidate) => candidate.id === id);
      if (tab) tab.groupId = -1;
    }
    pruneEmptyGroups();
  });

  const queryTabs = vi.fn<
    (query: { windowId?: number; groupId?: number; active?: boolean }) => Promise<FakeTab[]>
  >(async (query) => {
    return tabs
      .filter((tab) => query.windowId === undefined || tab.windowId === query.windowId)
      .filter((tab) => query.groupId === undefined || tab.groupId === query.groupId)
      .filter((tab) => query.active === undefined || tab.active === query.active)
      .map((tab) => ({ ...tab }));
  });

  const queryGroups = vi.fn<(query: { windowId?: number }) => Promise<FakeGroup[]>>(
    async (query) => {
      return groups
        .filter((group) => query.windowId === undefined || group.windowId === query.windowId)
        .map((group) => ({ ...group }));
    },
  );

  const updateGroup = vi.fn<(groupId: number, props: Partial<FakeGroup>) => Promise<FakeGroup>>(
    async (groupId, props) => {
      const group = groups.find((candidate) => candidate.id === groupId);
      if (!group) throw new Error(`Group ${groupId} not found`);
      Object.assign(group, props);
      return { ...group };
    },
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
      get: vi.fn<(tabId: number) => Promise<FakeTab>>(async (tabId) => {
        const tab = tabs.find((candidate) => candidate.id === tabId);
        if (!tab) throw new Error(`Tab ${tabId} not found`);
        return { ...tab };
      }),
      group: groupTabs,
      ungroup: ungroupTabs,
      onUpdated: { addListener: (fn: Listener) => listeners.tabUpdated.push(fn) },
      onRemoved: { addListener: (fn: Listener) => listeners.tabRemoved.push(fn) },
      onDetached: { addListener: (fn: Listener) => listeners.tabDetached.push(fn) },
    },
    tabGroups: {
      query: queryGroups,
      update: updateGroup,
      onRemoved: { addListener: (fn: Listener) => listeners.groupRemoved.push(fn) },
    },
    commands: {
      getAll: vi.fn<() => Promise<Array<{ name: string; description: string; shortcut: string }>>>(
        async () => [
          {
            name: 'group-tabs-now',
            description: 'Group tabs in the current window now',
            shortcut: 'Alt+Shift+G',
          },
          {
            name: 'toggle-auto-grouping',
            description: 'Toggle automatic tab grouping',
            shortcut: 'Alt+Shift+A',
          },
        ],
      ),
      onCommand: { addListener: (fn: Listener) => listeners.command.push(fn) },
    },
    runtime: { onMessage: { addListener: (fn: Listener) => listeners.message.push(fn) } },
    windows: { getLastFocused: vi.fn<() => Promise<{ id: number }>>(async () => ({ id: 1 })) },
  };

  async function flush() {
    for (let index = 0; index < 3; index += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  function getTab(tabId: number): FakeTab {
    const tab = tabs.find((candidate) => candidate.id === tabId);
    if (!tab) throw new Error(`Tab ${tabId} not found`);
    return tab;
  }

  function setTabUrl(tabId: number, url: string) {
    getTab(tabId).url = url;
  }

  function managedRecords(): Record<string, ManagedGroupRecord> {
    return (store.tt_managed_groups as Record<string, ManagedGroupRecord>) ?? {};
  }

  function emitTabUpdatedSync(tabId: number, changeInfo: { url?: string; status?: string }) {
    const tab = { ...getTab(tabId) };
    for (const listener of listeners.tabUpdated) listener(tabId, changeInfo, tab);
  }

  async function emitTabUpdated(tabId: number, changeInfo: { url?: string; status?: string }) {
    emitTabUpdatedSync(tabId, changeInfo);
    await flush();
  }

  async function emitTabRemoved(tabId: number, isWindowClosing = false) {
    const tab = getTab(tabId);
    const index = tabs.findIndex((candidate) => candidate.id === tabId);
    if (index >= 0) tabs.splice(index, 1);
    for (const listener of listeners.tabRemoved) {
      listener(tabId, { windowId: tab.windowId, isWindowClosing });
    }
    await flush();
  }

  async function emitTabDetached(tabId: number, newWindowId: number) {
    const tab = getTab(tabId);
    const oldWindowId = tab.windowId;
    tab.windowId = newWindowId;
    tab.groupId = -1;
    for (const listener of listeners.tabDetached) {
      listener(tabId, { oldWindowId, oldPosition: 0, newWindowId, newPosition: 0 });
    }
    await flush();
  }

  async function emitGroupRemoved(groupId: number) {
    const index = groups.findIndex((group) => group.id === groupId);
    if (index < 0) throw new Error(`Group ${groupId} not found`);
    const [group] = groups.splice(index, 1);
    for (const tab of tabs) {
      if (tab.groupId === groupId) tab.groupId = -1;
    }
    for (const listener of listeners.groupRemoved) listener({ ...group });
    await flush();
  }

  async function emitCommand(command: string) {
    for (const listener of listeners.command) listener(command);
    await flush();
  }

  function sendMessage(request: unknown): Promise<any> {
    return new Promise((resolve) => {
      for (const listener of listeners.message) listener(request, {}, resolve);
    });
  }

  function listenerCounts() {
    return {
      tabUpdated: listeners.tabUpdated.length,
      tabRemoved: listeners.tabRemoved.length,
      tabDetached: listeners.tabDetached.length,
      groupRemoved: listeners.groupRemoved.length,
      command: listeners.command.length,
      message: listeners.message.length,
    };
  }

  return {
    chrome: chromeApi,
    addTab,
    addGroup,
    getTab,
    setTabUrl,
    getTabs: () => tabs,
    getGroups: () => groups,
    managedRecords,
    emitTabUpdated,
    emitTabUpdatedSync,
    emitTabRemoved,
    emitTabDetached,
    emitGroupRemoved,
    emitCommand,
    sendMessage,
    flush,
    listenerCounts,
  };
}

function setup(
  settingsOverrides: Partial<ExtensionSettings> = {},
  options: { router?: boolean } = {},
) {
  const harness = createHarness(settingsOverrides);
  vi.stubGlobal('chrome', harness.chrome);
  registerLifecycleListeners();
  if (options.router) registerRouter();
  return harness;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('grouping executor and lifecycle', () => {
  it('manually groups eligible tabs while leaving pinned tabs and user groups untouched', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: false, minTabsPerGroup: 2 });
    const pinned = h.addTab({ url: 'https://example.com/pinned', pinned: true, title: 'Pinned' });
    const a = h.addTab({ url: 'https://example.com/a', title: 'A' });
    const b = h.addTab({ url: 'https://example.com/b?x=1#top', title: 'B' });
    const c = h.addTab({ url: 'https://example.de/a', title: 'C' });
    const d = h.addTab({ url: 'https://example.de/b', title: 'D' });
    h.addGroup({ id: 500, title: 'Manual' });
    const u1 = h.addTab({ url: 'https://example.com/manual1', groupId: 500, title: 'U1' });
    const u2 = h.addTab({ url: 'https://example.com/manual2', groupId: 500, title: 'U2' });
    const internal = h.addTab({ url: 'chrome://extensions', title: 'Extensions' });

    h.setTabUrl(b.id, 'https://example.com/navigated?x=1');
    await h.emitTabUpdated(b.id, { url: 'https://example.com/navigated?x=1' });
    expect(h.getGroups()).toHaveLength(1);

    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected success');
    expect(result.data).toEqual<GroupNowResult>({
      windowId: 1,
      groupCount: 2,
      groupedTabCount: 4,
    });

    const exampleCom = h.getGroups().find((group) => group.title === 'Example.com');
    const exampleDe = h.getGroups().find((group) => group.title === 'Example.de');
    expect(exampleCom).toBeDefined();
    expect(exampleDe).toBeDefined();
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === exampleCom!.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([a.id, b.id].sort());
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === exampleDe!.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([c.id, d.id].sort());

    expect(h.getTab(pinned.id).groupId).toBe(-1);
    expect(h.getTab(internal.id).groupId).toBe(-1);
    expect(h.getGroups().find((group) => group.id === 500)?.title).toBe('Manual');
    expect([h.getTab(u1.id).groupId, h.getTab(u2.id).groupId]).toEqual([500, 500]);

    const records = Object.values(h.managedRecords());
    expect(records).toHaveLength(2);
    expect(records.every((record) => record.strategy === 'domain')).toBe(true);

    const groupCountBefore = h.getGroups().length;
    const secondResult = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(secondResult.ok).toBe(true);
    expect(h.getGroups()).toHaveLength(groupCountBefore);
    expect(h.getGroups().find((group) => group.id === exampleCom!.id)).toBeDefined();
  });

  it('blocks all grouping mutations while the master toggle is disabled', async () => {
    const h = setup({ strategy: 'domain', enabled: false, autoGrouping: true, minTabsPerGroup: 2 });
    const a = h.addTab({ url: 'https://example.com/a' });
    const b = h.addTab({ url: 'https://example.com/b' });

    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'EXTENSION_DISABLED' },
    });

    h.setTabUrl(b.id, 'https://example.com/c');
    await h.emitTabUpdated(b.id, { url: 'https://example.com/c' });
    expect(h.getGroups()).toHaveLength(0);
    expect(h.getTab(a.id).groupId).toBe(-1);

    await h.emitCommand('toggle-auto-grouping');
    const settings = await handleMessage({ type: 'GET_SETTINGS' });
    expect(settings).toMatchObject({ ok: true, data: { autoGrouping: true } });

    await h.emitCommand('group-tabs-now');
    expect(h.getGroups()).toHaveLength(0);
  });

  it('auto-groups on navigation to threshold and joins an existing managed group', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: true, minTabsPerGroup: 2 });
    const first = h.addTab({ url: 'https://asd.com/a', title: 'One' });
    const second = h.addTab({ url: 'https://start.example/page', title: 'Two' });

    h.setTabUrl(second.id, 'https://asd.com/b');
    await h.emitTabUpdated(second.id, { url: 'https://asd.com/b' });

    expect(h.getGroups()).toHaveLength(1);
    const group = h.getGroups()[0];
    expect(group.title).toBe('Asd');
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === group.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([first.id, second.id].sort());
    const records = Object.values(h.managedRecords());
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ groupKey: 'domain:asd.com', strategy: 'domain' });

    const third = h.addTab({ url: 'https://start.example/other', title: 'Three' });
    h.setTabUrl(third.id, 'https://asd.com/pricing');
    await h.emitTabUpdated(third.id, { url: 'https://asd.com/pricing' });

    expect(h.getGroups()).toHaveLength(1);
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === group.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([first.id, second.id, third.id].sort());
  });

  it('ignores tabs inside user-created groups during auto-grouping', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: true, minTabsPerGroup: 2 });
    h.addGroup({ id: 500, title: 'User' });
    const userTab = h.addTab({ url: 'https://example.com/a', groupId: 500 });
    const other = h.addTab({ url: 'https://example.com/other' });

    h.setTabUrl(userTab.id, 'https://example.com/b');
    await h.emitTabUpdated(userTab.id, { url: 'https://example.com/b' });

    expect(h.getTab(userTab.id).groupId).toBe(500);
    expect(h.getGroups().some((group) => group.id === 500)).toBe(true);
    expect(h.getGroups()).toHaveLength(1);
    expect(h.getTab(other.id).groupId).toBe(-1);
  });

  it('serializes same-tick navigation bursts per window', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: true, minTabsPerGroup: 2 });
    const first = h.addTab({ url: 'https://burst.example/a' });
    const second = h.addTab({ url: 'https://burst.example/b' });

    h.emitTabUpdatedSync(first.id, { url: 'https://burst.example/a', status: 'loading' });
    h.emitTabUpdatedSync(second.id, { url: 'https://burst.example/b', status: 'loading' });
    await h.flush();

    expect(h.getGroups()).toHaveLength(1);
    const group = h.getGroups()[0];
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === group.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([first.id, second.id].sort());
    const creations = h.chrome.tabs.group.mock.calls.filter(
      ([options]) => options.groupId === undefined,
    );
    expect(creations).toHaveLength(1);
    expect(Object.keys(h.managedRecords())).toHaveLength(1);
  });

  it('dissolves a managed group when closing a tab drops it below minTabsPerGroup', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: false, minTabsPerGroup: 2 });
    const first = h.addTab({ url: 'https://example.de/1' });
    const second = h.addTab({ url: 'https://example.de/2' });

    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(result.ok).toBe(true);
    expect(h.getGroups()).toHaveLength(1);
    const group = h.getGroups()[0];
    expect(h.getTab(first.id).groupId).toBe(group.id);

    await h.emitTabRemoved(second.id);
    expect(h.getTab(first.id).groupId).toBe(-1);
    expect(h.getGroups()).toHaveLength(0);
    expect(h.managedRecords()).toEqual({});
  });

  it('dissolves a managed group when a tab is detached out of the window', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: false, minTabsPerGroup: 2 });
    const first = h.addTab({ url: 'https://example.de/1' });
    const second = h.addTab({ url: 'https://example.de/2' });

    await handleMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(h.getGroups()).toHaveLength(1);

    await h.emitTabDetached(second.id, 2);
    expect(h.getTab(first.id).groupId).toBe(-1);
    expect(h.getGroups()).toHaveLength(0);
    expect(h.managedRecords()).toEqual({});
  });

  it('disambiguates TLD titles when auto-grouping creates a colliding group', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: true, minTabsPerGroup: 2 });
    const comA = h.addTab({ url: 'https://start.example/1' });
    const comB = h.addTab({ url: 'https://start.example/2' });
    const deA = h.addTab({ url: 'https://start.example/3' });
    const deB = h.addTab({ url: 'https://start.example/4' });

    h.setTabUrl(comA.id, 'https://example.com/a');
    await h.emitTabUpdated(comA.id, { url: 'https://example.com/a' });
    h.setTabUrl(comB.id, 'https://example.com/b');
    await h.emitTabUpdated(comB.id, { url: 'https://example.com/b' });
    expect(h.getGroups().map((group) => group.title)).toEqual(['Example']);

    h.setTabUrl(deA.id, 'https://example.de/a');
    await h.emitTabUpdated(deA.id, { url: 'https://example.de/a' });
    h.setTabUrl(deB.id, 'https://example.de/b');
    await h.emitTabUpdated(deB.id, { url: 'https://example.de/b' });

    expect(
      h
        .getGroups()
        .map((group) => group.title)
        .sort(),
    ).toEqual(['Example.com', 'Example.de']);
  });

  it('removes tracking when a managed group is deleted in Chrome', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: false });
    h.addTab({ url: 'https://example.de/1' });
    h.addTab({ url: 'https://example.de/2' });
    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(result.ok).toBe(true);
    expect(Object.keys(h.managedRecords())).toHaveLength(1);
    const group = h.getGroups()[0];

    await h.emitGroupRemoved(group.id);
    expect(h.managedRecords()).toEqual({});
  });

  it('groups tabs with the subdirectory strategy reference case', async () => {
    const h = setup({
      strategy: 'subdirectory',
      enabled: true,
      autoGrouping: false,
      minTabsPerGroup: 2,
    });
    const urls = [
      'https://example.de',
      'https://example.de/foo',
      'https://example.de/foo/bar',
      'https://example.de/foo/baz',
      'https://example.de/qwe/faz',
      'https://asd.com',
      'https://asd.com',
      'https://asd.com/bar/baz',
      'https://asd.com/bar/baz/123',
    ];
    urls.forEach((url) => h.addTab({ url }));

    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(result).toMatchObject({
      ok: true,
      data: { windowId: 1, groupCount: 3, groupedTabCount: 7 },
    });
    expect(
      h
        .getGroups()
        .map((group) => group.title)
        .sort(),
    ).toEqual(['Asd', 'Asd • Baz', 'Example • Foo']);
    expect(h.getTabs().filter((tab) => tab.groupId === -1)).toHaveLength(2);
  });

  it('auto-groups on navigation for the subdirectory strategy and joins existing groups', async () => {
    const h = setup({
      strategy: 'subdirectory',
      enabled: true,
      autoGrouping: true,
      minTabsPerGroup: 2,
    });
    const first = h.addTab({ url: 'https://example.de/foo/bar' });
    const second = h.addTab({ url: 'https://start.example/page' });
    h.setTabUrl(second.id, 'https://example.de/foo/baz');
    await h.emitTabUpdated(second.id, { url: 'https://example.de/foo/baz' });

    expect(h.getGroups()).toHaveLength(1);
    const group = h.getGroups()[0];
    expect(group.title).toBe('Example • Foo');
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === group.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([first.id, second.id].sort());
    expect(Object.values(h.managedRecords())[0]).toMatchObject({
      groupKey: 'subdir:example.de/foo',
      strategy: 'subdirectory',
    });

    const third = h.addTab({ url: 'https://start.example/other' });
    h.setTabUrl(third.id, 'https://example.de/foo/qux');
    await h.emitTabUpdated(third.id, { url: 'https://example.de/foo/qux' });

    expect(h.getGroups()).toHaveLength(1);
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === group.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([first.id, second.id, third.id].sort());
  });

  it('handles shortcut commands without reorganizing existing tabs', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: false, minTabsPerGroup: 2 });
    h.addTab({ url: 'https://example.com/a' });
    h.addTab({ url: 'https://example.com/b' });

    await h.emitCommand('toggle-auto-grouping');
    let settings = await handleMessage({ type: 'GET_SETTINGS' });
    expect(settings).toMatchObject({ ok: true, data: { autoGrouping: true } });
    expect(h.getGroups()).toHaveLength(0);

    await h.emitCommand('group-tabs-now');
    expect(h.getGroups()).toHaveLength(1);

    await h.emitCommand('toggle-auto-grouping');
    settings = await handleMessage({ type: 'GET_SETTINGS' });
    expect(settings).toMatchObject({ ok: true, data: { autoGrouping: false } });
    expect(h.getGroups()).toHaveLength(1);
  });
});

describe('message router', () => {
  it('persists settings updates and rejects invalid minTabsPerGroup', async () => {
    const h = setup({ strategy: 'domain', enabled: true, autoGrouping: false });

    const updated = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { autoGrouping: true, minTabsPerGroup: 3 },
    });
    expect(updated).toMatchObject({
      ok: true,
      data: { autoGrouping: true, minTabsPerGroup: 3 },
    });

    const invalid = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { minTabsPerGroup: 1 },
    });
    expect(invalid).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SETTINGS' },
    });

    const settings = await handleMessage({ type: 'GET_SETTINGS' });
    expect(settings).toMatchObject({
      ok: true,
      data: { autoGrouping: true, minTabsPerGroup: 3 },
    });
    expect(h.getGroups()).toHaveLength(0);
  });

  it('handles GROUP_NOW, GET_WINDOW_SNAPSHOT, and GET_SHORTCUTS through the runtime listener', async () => {
    const h = setup(
      { strategy: 'domain', enabled: true, autoGrouping: false, minTabsPerGroup: 2 },
      { router: true },
    );
    const a = h.addTab({
      url: 'https://example.com/a',
      title: 'A',
      favIconUrl: 'https://example.com/favicon.ico',
    });
    const b = h.addTab({ url: 'https://example.com/b', title: 'B' });
    h.addTab({ url: 'https://other.org/page', title: 'Other' });
    h.addTab({ url: 'https://pinned.org/x', title: 'Pinned', pinned: true });
    h.addGroup({ id: 500, title: 'Manual' });
    const userTab = h.addTab({ url: 'https://user.org/x', title: 'User', groupId: 500 });
    h.addTab({ url: 'chrome://extensions', title: 'Extensions' });

    const groupResult = await h.sendMessage({ type: 'GROUP_NOW', windowId: 1 });
    expect(groupResult).toMatchObject({
      ok: true,
      data: { windowId: 1, groupCount: 1, groupedTabCount: 2 },
    });

    const snapshotResult = await h.sendMessage({ type: 'GET_WINDOW_SNAPSHOT', windowId: 1 });
    expect(snapshotResult.ok).toBe(true);
    const snapshot = snapshotResult.data as WindowGroupSnapshot;
    expect(snapshot.windowId).toBe(1);
    expect(snapshot.groups).toHaveLength(2);
    const managed = snapshot.groups.find((group) => group.managedByTidyTabs);
    const user = snapshot.groups.find((group) => !group.managedByTidyTabs);
    expect(managed).toMatchObject({
      title: 'Example',
      color: 'blue',
      collapsed: false,
      groupKey: 'domain:example.com',
    });
    expect(managed?.tabs.map((tab) => tab.tabId).sort()).toEqual([a.id, b.id].sort());
    expect(managed?.tabs.find((tab) => tab.tabId === a.id)).toMatchObject({
      title: 'A',
      url: 'https://example.com/a',
      favIconUrl: 'https://example.com/favicon.ico',
      active: false,
      pinned: false,
    });
    expect(user).toMatchObject({ groupId: 500, title: 'Manual' });
    expect(user?.groupKey).toBeUndefined();
    expect(user?.tabs).toHaveLength(1);
    expect(user?.tabs[0]).toMatchObject({ tabId: userTab.id, url: 'https://user.org/x' });
    expect(snapshot.ungroupedEligibleCount).toBe(1);

    const shortcuts = await h.sendMessage({ type: 'GET_SHORTCUTS' });
    expect(shortcuts).toEqual({
      ok: true,
      data: [
        {
          name: 'group-tabs-now',
          description: 'Group tabs in the current window now',
          shortcut: 'Alt+Shift+G',
        },
        {
          name: 'toggle-auto-grouping',
          description: 'Toggle automatic tab grouping',
          shortcut: 'Alt+Shift+A',
        },
      ],
    });
  });
});

describe('background service worker startup', () => {
  it('registers all Chrome event listeners synchronously at top level', async () => {
    vi.resetModules();
    const h = createHarness();
    vi.stubGlobal('chrome', h.chrome);
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await import('../../src/background/index');

    expect(h.listenerCounts()).toEqual({
      tabUpdated: 1,
      tabRemoved: 1,
      tabDetached: 1,
      groupRemoved: 1,
      command: 1,
      message: 1,
    });
    expect(logSpy).toHaveBeenCalledWith('Tidy Tabs background service worker started.');
  });
});
