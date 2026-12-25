import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearManagedGroupsForWindow,
  getManagedGroups,
  isManagedGroup,
  reconcileManagedGroups,
  registerManagedGroup,
  removeManagedGroup,
} from '../../src/background/managedGroups';
import {
  getSettings,
  MANAGED_GROUPS_KEY,
  SETTINGS_KEY,
  updateSettings,
} from '../../src/background/storage';
import { BUILTIN_CATEGORIES, DEFAULT_SETTINGS } from '../../src/shared/types';

let store: Record<string, unknown>;

beforeEach(() => {
  store = {};
  vi.stubGlobal('chrome', {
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
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('settings storage repository', () => {
  it('returns DEFAULT_SETTINGS with 12 built-in categories when storage is empty', async () => {
    const settings = await getSettings();
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.categories).toHaveLength(12);
    expect(settings.categories.map((category) => category.id)).toEqual(
      BUILTIN_CATEGORIES.map((category) => category.id),
    );
    expect(settings.minTabsPerGroup).toBe(2);
    expect(settings.strategy).toBe('subdirectory');
    expect(settings.enabled).toBe(true);
    expect(settings.autoGrouping).toBe(false);
    expect(settings.ai.enabled).toBe(false);
  });

  it('merges stored partial settings with defaults and validates minTabsPerGroup', async () => {
    store[SETTINGS_KEY] = {
      enabled: false,
      autoGrouping: true,
      minTabsPerGroup: 4,
      naming: { domain: '{domain}.{tld}' },
    };
    let settings = await getSettings();
    expect(settings.enabled).toBe(false);
    expect(settings.autoGrouping).toBe(true);
    expect(settings.minTabsPerGroup).toBe(4);
    expect(settings.naming.domain).toBe('{domain}.{tld}');
    expect(settings.naming.subdirectory).toBe('{domain}{sep}{pathSegment}');
    expect(settings.naming.separator).toBe(' • ');

    store[SETTINGS_KEY] = { minTabsPerGroup: 1 };
    settings = await getSettings();
    expect(settings.minTabsPerGroup).toBe(2);

    store[SETTINGS_KEY] = { minTabsPerGroup: 0 };
    settings = await getSettings();
    expect(settings.minTabsPerGroup).toBe(2);
  });

  it('persists updates and rejects minTabsPerGroup below 2', async () => {
    const updated = await updateSettings({ autoGrouping: true, minTabsPerGroup: 3 });
    expect(updated.autoGrouping).toBe(true);
    expect(updated.minTabsPerGroup).toBe(3);
    expect((store[SETTINGS_KEY] as { minTabsPerGroup: number }).minTabsPerGroup).toBe(3);

    await expect(updateSettings({ minTabsPerGroup: 1 })).rejects.toThrow(RangeError);
    expect((store[SETTINGS_KEY] as { minTabsPerGroup: number }).minTabsPerGroup).toBe(3);

    const merged = await updateSettings({ naming: { ...DEFAULT_SETTINGS.naming, domain: 'X' } });
    expect(merged.naming.domain).toBe('X');
    expect(merged.naming.separator).toBe(' • ');
    expect(merged.autoGrouping).toBe(true);
  });
});

describe('managed tab-group registry', () => {
  it('tracks, identifies, and removes managed groups while user groups stay unmanaged', async () => {
    await registerManagedGroup({
      groupId: 10,
      windowId: 1,
      groupKey: 'domain:example.com',
      strategy: 'domain',
      createdAt: 1,
    });
    await registerManagedGroup({
      groupId: 11,
      windowId: 1,
      groupKey: 'domain:example.de',
      strategy: 'domain',
      createdAt: 2,
    });
    await registerManagedGroup({
      groupId: 12,
      windowId: 2,
      groupKey: 'domain:asd.com',
      strategy: 'domain',
      createdAt: 3,
    });

    expect(await isManagedGroup(10)).toBe(true);
    expect(await isManagedGroup(99)).toBe(false);
    expect(await isManagedGroup(500)).toBe(false);

    const records = await getManagedGroups();
    expect(Object.keys(records).sort()).toEqual(['10', '11', '12']);

    await removeManagedGroup(11);
    expect(await isManagedGroup(11)).toBe(false);
    expect(Object.keys(await getManagedGroups()).sort()).toEqual(['10', '12']);
  });

  it('reconciles managed groups by pruning stale group IDs only for the given window', async () => {
    await registerManagedGroup({
      groupId: 10,
      windowId: 1,
      groupKey: 'domain:example.com',
      strategy: 'domain',
      createdAt: 1,
    });
    await registerManagedGroup({
      groupId: 11,
      windowId: 1,
      groupKey: 'domain:example.de',
      strategy: 'domain',
      createdAt: 2,
    });
    await registerManagedGroup({
      groupId: 12,
      windowId: 2,
      groupKey: 'domain:asd.com',
      strategy: 'domain',
      createdAt: 3,
    });

    const reconciled = await reconcileManagedGroups(1, [10]);
    expect(Object.keys(reconciled).sort()).toEqual(['10', '12']);
    expect(await isManagedGroup(10)).toBe(true);
    expect(await isManagedGroup(11)).toBe(false);
    expect(await isManagedGroup(12)).toBe(true);

    const again = await reconcileManagedGroups(1, [10]);
    expect(Object.keys(again).sort()).toEqual(['10', '12']);
  });

  it('clears records for a closing window only', async () => {
    await registerManagedGroup({
      groupId: 10,
      windowId: 1,
      groupKey: 'domain:example.com',
      strategy: 'domain',
      createdAt: 1,
    });
    await registerManagedGroup({
      groupId: 12,
      windowId: 2,
      groupKey: 'domain:asd.com',
      strategy: 'domain',
      createdAt: 3,
    });

    await clearManagedGroupsForWindow(1);
    expect(await isManagedGroup(10)).toBe(false);
    expect(await isManagedGroup(12)).toBe(true);
    expect(store[MANAGED_GROUPS_KEY]).toEqual({
      '12': expect.objectContaining({ groupId: 12 }),
    });
  });
});
