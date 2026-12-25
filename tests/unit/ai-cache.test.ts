import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_CACHE_KEY,
  clearAiCache,
  deleteAiCacheEntry,
  getAiCacheEntry,
  listAiCacheEntries,
  overrideAiCacheEntry,
  setAiCacheEntry,
} from '../../src/background/ai/cache';

function createStorage() {
  const store: Record<string, unknown> = {};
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
  };
  return { store, chrome: chromeApi };
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1_000);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CP5.2 AI classification cache', () => {
  it('persists under tt_ai_cache with lowercase domain keys', async () => {
    const h = createStorage();
    vi.stubGlobal('chrome', h.chrome);
    const entry = await setAiCacheEntry('Example.COM.', 'development');
    expect(entry).toEqual({
      domain: 'example.com',
      categoryId: 'development',
      source: 'ai',
      updatedAt: 1_000,
    });
    expect(h.store[AI_CACHE_KEY]).toEqual({ 'example.com': entry });
    await expect(getAiCacheEntry('EXAMPLE.com')).resolves.toEqual(entry);
    await expect(getAiCacheEntry('EXAMPLE.com.')).resolves.toEqual(entry);
  });

  it('distinguishes a cache miss from a cached null result', async () => {
    const h = createStorage();
    vi.stubGlobal('chrome', h.chrome);
    await expect(getAiCacheEntry('unknown.org')).resolves.toBeUndefined();
    const entry = await setAiCacheEntry('unmatched.org', null, 'ai');
    expect(entry.categoryId).toBeNull();
    await expect(getAiCacheEntry('unmatched.org')).resolves.toEqual(entry);
  });

  it('sets user-override source and refreshes updatedAt on override', async () => {
    const h = createStorage();
    vi.stubGlobal('chrome', h.chrome);
    await setAiCacheEntry('notion.so', 'reference', 'ai');
    vi.mocked(Date.now).mockReturnValue(2_000);
    const overridden = await overrideAiCacheEntry('Notion.SO', 'productivity');
    expect(overridden).toEqual({
      domain: 'notion.so',
      categoryId: 'productivity',
      source: 'user-override',
      updatedAt: 2_000,
    });
    await expect(getAiCacheEntry('notion.so')).resolves.toEqual(overridden);
  });

  it('lists, deletes individual entries, and clears all entries', async () => {
    const h = createStorage();
    vi.stubGlobal('chrome', h.chrome);
    await setAiCacheEntry('example.com', 'news');
    vi.mocked(Date.now).mockReturnValue(1_100);
    await setAiCacheEntry('example.org', null);

    const listed = await listAiCacheEntries();
    expect(listed.map((entry) => entry.domain).sort()).toEqual(['example.com', 'example.org']);

    await deleteAiCacheEntry('EXAMPLE.com');
    await expect(getAiCacheEntry('example.com')).resolves.toBeUndefined();
    await expect(getAiCacheEntry('example.org')).resolves.toMatchObject({ categoryId: null });
    await deleteAiCacheEntry('missing.example');

    await clearAiCache();
    await expect(listAiCacheEntries()).resolves.toEqual([]);
    await expect(getAiCacheEntry('example.org')).resolves.toBeUndefined();
    expect(h.store[AI_CACHE_KEY]).toEqual({});
  });
});
