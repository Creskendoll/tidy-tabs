import { BUILTIN_CATEGORIES, DEFAULT_SETTINGS, type ExtensionSettings } from '../shared/types';

export const SETTINGS_KEY = 'tt_settings';
export const MANAGED_GROUPS_KEY = 'tt_managed_groups';

export function normalizeSettings(raw: unknown): ExtensionSettings {
  const input = raw !== null && typeof raw === 'object' ? (raw as Partial<ExtensionSettings>) : {};
  const minTabs = input.minTabsPerGroup;
  const minTabsPerGroup =
    typeof minTabs === 'number' && Number.isInteger(minTabs) && minTabs >= 2
      ? minTabs
      : DEFAULT_SETTINGS.minTabsPerGroup;
  const naming =
    input.naming !== null && typeof input.naming === 'object'
      ? { ...DEFAULT_SETTINGS.naming, ...input.naming }
      : { ...DEFAULT_SETTINGS.naming };
  const ai =
    input.ai !== null && typeof input.ai === 'object'
      ? { ...DEFAULT_SETTINGS.ai, ...input.ai }
      : { ...DEFAULT_SETTINGS.ai };

  return {
    ...DEFAULT_SETTINGS,
    ...input,
    schemaVersion: 1,
    minTabsPerGroup,
    naming,
    ai,
    domainRules: Array.isArray(input.domainRules)
      ? input.domainRules
      : [...DEFAULT_SETTINGS.domainRules],
    categories: Array.isArray(input.categories)
      ? input.categories
      : BUILTIN_CATEGORIES.map((category) => ({ ...category })),
  };
}

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
}

export async function updateSettings(
  patch: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  if (
    patch.minTabsPerGroup !== undefined &&
    (!Number.isInteger(patch.minTabsPerGroup) || patch.minTabsPerGroup < 2)
  ) {
    throw new RangeError('minTabsPerGroup must be an integer >= 2.');
  }
  const current = await getSettings();
  const next = normalizeSettings({
    ...current,
    ...patch,
    naming: { ...current.naming, ...(patch.naming ?? {}) },
    ai: { ...current.ai, ...(patch.ai ?? {}) },
  });
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}
