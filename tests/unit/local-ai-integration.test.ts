import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AiAvailabilityStatus } from '../../src/shared/messages';
import { getAiCacheEntry } from '../../src/background/ai/cache';
import type { CategoryAiInput, CategoryAiProvider } from '../../src/background/ai/provider';
import { groupWindowNow, handleTabNavigation } from '../../src/background/executor';
import { handleMessage, resetAiProvider, setAiProvider } from '../../src/background/router';
import { SETTINGS_KEY } from '../../src/background/storage';
import {
  BUILTIN_CATEGORIES,
  DEFAULT_SETTINGS,
  type AiCacheEntry,
  type ExtensionSettings,
} from '../../src/shared/types';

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

function createHarness(
  settingsOverrides: Partial<ExtensionSettings> = {},
  aiCache: Record<string, AiCacheEntry> = {},
) {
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
    tt_ai_cache: structuredClone(aiCache),
  };
  let nextTabId = 1;
  let nextGroupId = 100;
  const tabs: FakeTab[] = [];
  const groups: FakeGroup[] = [];

  function addTab(input: { url?: string; title?: string; pinned?: boolean }): FakeTab {
    const tab: FakeTab = {
      id: nextTabId++,
      windowId: 1,
      url: input.url,
      title: input.title ?? input.url ?? '',
      pinned: input.pinned ?? false,
      groupId: -1,
      active: false,
      index: tabs.length,
    };
    tabs.push(tab);
    return tab;
  }

  function pruneEmptyGroups() {
    for (let index = groups.length - 1; index >= 0; index -= 1) {
      if (!tabs.some((tab) => tab.groupId === groups[index]!.id)) groups.splice(index, 1);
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
          if (tab) tab.groupId = groupId;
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
    },
    windows: { getLastFocused: vi.fn<() => Promise<{ id: number }>>(async () => ({ id: 1 })) },
  };

  return {
    chrome: chromeApi,
    store,
    addTab,
    getTabs: () => tabs,
    getGroups: () => groups,
    getSettings: () => store[SETTINGS_KEY] as ExtensionSettings,
  };
}

type AvailabilityMock = () => Promise<AiAvailabilityStatus>;
type EnsureReadyMock = (
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
) => Promise<void>;
type ClassifyMock = (input: CategoryAiInput) => Promise<string | null>;

function createFakeProvider(overrides: Partial<CategoryAiProvider> = {}): CategoryAiProvider {
  return {
    getAvailability: vi.fn<AvailabilityMock>(async () => ({ state: 'available' })),
    ensureModelReady: vi.fn<EnsureReadyMock>(async () => undefined),
    classify: vi.fn<ClassifyMock>(async () => 'development'),
    ...overrides,
  };
}

async function flushAsync() {
  for (let index = 0; index < 4; index += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

afterEach(() => {
  resetAiProvider();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CP5.3 Local AI router messages', () => {
  it('returns availability and enables immediately when available', async () => {
    const h = createHarness({ ai: { enabled: false } });
    vi.stubGlobal('chrome', h.chrome);
    const provider = createFakeProvider();
    setAiProvider(provider);

    await expect(handleMessage({ type: 'GET_AI_STATUS' })).resolves.toEqual({
      ok: true,
      data: { state: 'available' },
    });
    const response = await handleMessage({ type: 'ENABLE_AI_AND_DOWNLOAD' });
    expect(response).toEqual({ ok: true, data: { state: 'available' } });
    expect(h.getSettings().ai.enabled).toBe(true);
    expect(provider.ensureModelReady).not.toHaveBeenCalled();
  });

  it('keeps ai disabled and returns AI_UNAVAILABLE when unavailable', async () => {
    const h = createHarness({ ai: { enabled: true } });
    vi.stubGlobal('chrome', h.chrome);
    const provider = createFakeProvider({
      getAvailability: vi.fn<AvailabilityMock>(async () => ({
        state: 'unavailable',
        reason: 'No compatible GPU.',
      })),
    });
    setAiProvider(provider);

    const response = await handleMessage({ type: 'ENABLE_AI_AND_DOWNLOAD' });
    expect(response).toEqual({
      ok: false,
      error: { code: 'AI_UNAVAILABLE', message: 'No compatible GPU.' },
    });
    expect(h.getSettings().ai.enabled).toBe(false);
  });

  it('downloads a downloadable model, exposes progress, and enables on completion', async () => {
    const h = createHarness({ ai: { enabled: false } });
    vi.stubGlobal('chrome', h.chrome);
    let onProgress: ((progress: number) => void) | undefined;
    let resolveReady: (() => void) | undefined;
    let downloaded = false;
    const provider = createFakeProvider({
      getAvailability: vi.fn<AvailabilityMock>(async () =>
        downloaded ? { state: 'available' } : { state: 'downloadable' },
      ),
      ensureModelReady: vi.fn<EnsureReadyMock>((progress) => {
        onProgress = progress;
        return new Promise<void>((resolve) => {
          resolveReady = () => {
            downloaded = true;
            resolve();
          };
        });
      }),
    });
    setAiProvider(provider);

    const enablePromise = handleMessage({ type: 'ENABLE_AI_AND_DOWNLOAD' });
    await flushAsync();
    expect(onProgress).toBeDefined();
    onProgress?.(0.42);
    await expect(handleMessage({ type: 'GET_AI_STATUS' })).resolves.toEqual({
      ok: true,
      data: { state: 'downloading', downloadProgress: 0.42 },
    });
    resolveReady?.();
    await expect(enablePromise).resolves.toEqual({ ok: true, data: { state: 'available' } });
    expect(h.getSettings().ai.enabled).toBe(true);
    await expect(handleMessage({ type: 'GET_AI_STATUS' })).resolves.toEqual({
      ok: true,
      data: { state: 'available' },
    });
  });

  it('cancels an active download and keeps ai disabled', async () => {
    const h = createHarness({ ai: { enabled: false } });
    vi.stubGlobal('chrome', h.chrome);
    let capturedSignal: AbortSignal | undefined;
    const provider = createFakeProvider({
      getAvailability: vi.fn<AvailabilityMock>(async () => ({ state: 'downloadable' })),
      ensureModelReady: vi.fn<EnsureReadyMock>(
        (_progress, signal) =>
          new Promise<void>((_resolve, reject) => {
            capturedSignal = signal;
            signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      ),
    });
    setAiProvider(provider);

    const enablePromise = handleMessage({ type: 'ENABLE_AI_AND_DOWNLOAD' });
    await flushAsync();
    expect(capturedSignal).toBeDefined();
    const cancelResponse = await handleMessage({ type: 'CANCEL_AI_DOWNLOAD' });
    expect(cancelResponse).toEqual({ ok: true, data: { state: 'downloadable' } });
    expect(capturedSignal?.aborted).toBe(true);
    await expect(enablePromise).resolves.toMatchObject({
      ok: false,
      error: { code: 'AI_DOWNLOAD_FAILED' },
    });
    expect(h.getSettings().ai.enabled).toBe(false);
  });

  it('resets ai.enabled and returns AI_DOWNLOAD_FAILED when download fails', async () => {
    const h = createHarness({ ai: { enabled: true } });
    vi.stubGlobal('chrome', h.chrome);
    const provider = createFakeProvider({
      getAvailability: vi.fn<AvailabilityMock>(async () => ({ state: 'downloading' })),
      ensureModelReady: vi.fn<EnsureReadyMock>(async () => {
        throw new Error('disk full');
      }),
    });
    setAiProvider(provider);

    const response = await handleMessage({ type: 'ENABLE_AI_AND_DOWNLOAD' });
    expect(response).toEqual({
      ok: false,
      error: { code: 'AI_DOWNLOAD_FAILED', message: 'disk full' },
    });
    expect(h.getSettings().ai.enabled).toBe(false);
  });

  it('lists, overrides, deletes, and clears the AI cache', async () => {
    const h = createHarness(
      {},
      {
        'old.example': {
          domain: 'old.example',
          categoryId: 'news',
          source: 'ai',
          updatedAt: 100,
        },
        'new.example': {
          domain: 'new.example',
          categoryId: 'reference',
          source: 'ai',
          updatedAt: 200,
        },
      },
    );
    vi.stubGlobal('chrome', h.chrome);
    setAiProvider(createFakeProvider());

    const listed = await handleMessage({ type: 'GET_AI_CACHE' });
    expect(listed.ok).toBe(true);
    if (!listed.ok) throw new Error('Expected cache list');
    expect((listed.data as AiCacheEntry[]).map((entry) => entry.domain)).toEqual([
      'new.example',
      'old.example',
    ]);

    const updated = await handleMessage({
      type: 'UPDATE_AI_CACHE_ENTRY',
      domain: 'NEW.example',
      categoryId: 'productivity',
    });
    expect(updated).toMatchObject({
      ok: true,
      data: {
        domain: 'new.example',
        categoryId: 'productivity',
        source: 'user-override',
      },
    });

    const invalidCategory = await handleMessage({
      type: 'UPDATE_AI_CACHE_ENTRY',
      domain: 'new.example',
      categoryId: 'not-a-category',
    });
    expect(invalidCategory).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SETTINGS' },
    });

    const invalidDomain = await handleMessage({
      type: 'UPDATE_AI_CACHE_ENTRY',
      domain: '   ',
      categoryId: null,
    });
    expect(invalidDomain).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SETTINGS' },
    });

    const clearedNull = await handleMessage({
      type: 'UPDATE_AI_CACHE_ENTRY',
      domain: 'old.example',
      categoryId: null,
    });
    expect(clearedNull).toMatchObject({
      ok: true,
      data: { categoryId: null, source: 'user-override' },
    });

    await expect(
      handleMessage({ type: 'DELETE_AI_CACHE_ENTRY', domain: 'old.example' }),
    ).resolves.toEqual({ ok: true, data: null });
    const afterDelete = await handleMessage({ type: 'GET_AI_CACHE' });
    expect(
      afterDelete.ok && (afterDelete.data as AiCacheEntry[]).map((entry) => entry.domain),
    ).toEqual(['new.example']);

    await expect(handleMessage({ type: 'CLEAR_AI_CACHE' })).resolves.toEqual({
      ok: true,
      data: null,
    });
    const afterClear = await handleMessage({ type: 'GET_AI_CACHE' });
    expect(afterClear).toEqual({ ok: true, data: [] });
  });
});

describe('CP5.3 executor Local AI cache integration', () => {
  it('classifies unmatched tabs through the provider, caches results, and skips AI on cache hits', async () => {
    const h = createHarness({ ai: { enabled: true } });
    vi.stubGlobal('chrome', h.chrome);
    const provider = createFakeProvider();
    setAiProvider(provider);

    h.addTab({ url: 'https://quiet-one.org/x', title: 'Quiet one' });
    h.addTab({ url: 'https://quiet-one.org/y', title: 'Quiet one' });
    h.addTab({ url: 'https://calm-two.org/x', title: 'Calm two' });
    h.addTab({ url: 'https://calm-two.org/y', title: 'Calm two' });

    const first = await groupWindowNow(1);
    expect(first).toMatchObject({ ok: true, data: { groupCount: 1, groupedTabCount: 4 } });
    expect(provider.classify).toHaveBeenCalledTimes(2);
    expect(h.getGroups().map((group) => group.title)).toEqual(['Development']);
    await expect(getAiCacheEntry('quiet-one.org')).resolves.toMatchObject({
      categoryId: 'development',
      source: 'ai',
    });

    const second = await groupWindowNow(1);
    expect(second).toMatchObject({ ok: true, data: { groupCount: 1, groupedTabCount: 4 } });
    expect(provider.classify).toHaveBeenCalledTimes(2);
    expect(provider.getAvailability).toHaveBeenCalledTimes(2);
  });

  it('honors cached null and user-override entries without calling AI', async () => {
    const h = createHarness(
      { ai: { enabled: true } },
      {
        'quiet-one.org': {
          domain: 'quiet-one.org',
          categoryId: null,
          source: 'ai',
          updatedAt: 1,
        },
        'calm-two.org': {
          domain: 'calm-two.org',
          categoryId: 'productivity',
          source: 'user-override',
          updatedAt: 2,
        },
      },
    );
    vi.stubGlobal('chrome', h.chrome);
    const provider = createFakeProvider();
    setAiProvider(provider);

    h.addTab({ url: 'https://quiet-one.org/x', title: 'Quiet one' });
    h.addTab({ url: 'https://calm-two.org/x', title: 'Calm two' });
    h.addTab({ url: 'https://calm-two.org/y', title: 'Calm two' });

    const result = await groupWindowNow(1);
    expect(result).toMatchObject({ ok: true, data: { groupCount: 1, groupedTabCount: 2 } });
    expect(provider.classify).not.toHaveBeenCalled();
    expect(provider.getAvailability).not.toHaveBeenCalled();
    expect(h.getGroups().map((group) => group.title)).toEqual(['Productivity']);
    await expect(getAiCacheEntry('quiet-one.org')).resolves.toMatchObject({ categoryId: null });
    await expect(getAiCacheEntry('calm-two.org')).resolves.toMatchObject({
      categoryId: 'productivity',
      source: 'user-override',
    });
  });

  it('does not invoke the provider when ai is disabled', async () => {
    const h = createHarness({ ai: { enabled: false } });
    vi.stubGlobal('chrome', h.chrome);
    const provider = createFakeProvider();
    setAiProvider(provider);

    h.addTab({ url: 'https://quiet-one.org/x', title: 'Quiet one' });
    h.addTab({ url: 'https://quiet-one.org/y', title: 'Quiet one' });

    const result = await groupWindowNow(1);
    expect(result).toMatchObject({ ok: true, data: { groupCount: 0, groupedTabCount: 0 } });
    expect(provider.getAvailability).not.toHaveBeenCalled();
    expect(provider.classify).not.toHaveBeenCalled();
    expect(h.getSettings()).toBeDefined();
  });

  it('skips classification and does not download when availability is not available', async () => {
    const h = createHarness({ ai: { enabled: true } });
    vi.stubGlobal('chrome', h.chrome);
    const provider = createFakeProvider({
      getAvailability: vi.fn<AvailabilityMock>(async () => ({ state: 'downloadable' })),
    });
    setAiProvider(provider);

    h.addTab({ url: 'https://quiet-one.org/x', title: 'Quiet one' });
    h.addTab({ url: 'https://quiet-one.org/y', title: 'Quiet one' });

    const result = await groupWindowNow(1);
    expect(result).toMatchObject({ ok: true, data: { groupCount: 0, groupedTabCount: 0 } });
    expect(provider.ensureModelReady).not.toHaveBeenCalled();
    expect(provider.classify).not.toHaveBeenCalled();
    expect(h.store.tt_ai_cache).toEqual({});
  });

  it('never fails grouping when the AI provider throws', async () => {
    const h = createHarness({ ai: { enabled: true } });
    vi.stubGlobal('chrome', h.chrome);
    const provider = createFakeProvider({
      classify: vi.fn<ClassifyMock>(async () => {
        throw new Error('inference failed');
      }),
    });
    setAiProvider(provider);

    h.addTab({ url: 'https://quiet-one.org/x', title: 'Quiet one' });
    h.addTab({ url: 'https://quiet-one.org/y', title: 'Quiet one' });

    await expect(groupWindowNow(1)).resolves.toMatchObject({
      ok: true,
      data: { groupCount: 0, groupedTabCount: 0 },
    });
  });

  it('uses the same AI cache path during auto-grouping on tab navigation', async () => {
    const h = createHarness({ ai: { enabled: true }, autoGrouping: true });
    vi.stubGlobal('chrome', h.chrome);
    const provider = createFakeProvider();
    setAiProvider(provider);

    const firstTab = h.addTab({ url: 'https://quiet-one.org/x', title: 'Quiet one' });
    const secondTab = h.addTab({ url: 'https://quiet-one.org/y', title: 'Quiet one' });
    await handleTabNavigation(1, secondTab.id);

    expect(h.getGroups()).toHaveLength(1);
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === h.getGroups()[0]!.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([firstTab.id, secondTab.id].sort());
    expect(provider.classify).toHaveBeenCalledTimes(1);
    await expect(getAiCacheEntry('quiet-one.org')).resolves.toMatchObject({
      categoryId: 'development',
    });
  });

  it('returns downloading state with progress from GET_AI_STATUS while active', async () => {
    const h = createHarness();
    vi.stubGlobal('chrome', h.chrome);
    let onProgress: ((progress: number) => void) | undefined;
    let resolveReady: (() => void) | undefined;
    const provider = createFakeProvider({
      getAvailability: vi.fn<AvailabilityMock>(async () => ({ state: 'downloadable' })),
      ensureModelReady: vi.fn<EnsureReadyMock>((progress) => {
        onProgress = progress;
        return new Promise<void>((resolve) => {
          resolveReady = resolve;
        });
      }),
    });
    setAiProvider(provider);

    const enablePromise = handleMessage({ type: 'ENABLE_AI_AND_DOWNLOAD' });
    await flushAsync();
    onProgress?.(1.5);
    const status = await handleMessage({ type: 'GET_AI_STATUS' });
    expect(status).toEqual({
      ok: true,
      data: { state: 'downloading', downloadProgress: 1 },
    } satisfies { ok: true; data: AiAvailabilityStatus });
    resolveReady?.();
    await enablePromise;
  });
});
