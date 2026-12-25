import { describe, expect, it } from 'vitest';
import { BUILTIN_CATEGORIES } from '../../src/shared/categories';
import { getLocalizedCategoryLabel, resolveLocale, translate } from '../../src/shared/i18n';
import deLocale from '../../src/shared/i18n/locales/de.json';
import enGB from '../../src/shared/i18n/locales/en-GB.json';
import enUS from '../../src/shared/i18n/locales/en-US.json';
import esLocale from '../../src/shared/i18n/locales/es.json';
import frLocale from '../../src/shared/i18n/locales/fr.json';
import itLocale from '../../src/shared/i18n/locales/it.json';
import ptLocale from '../../src/shared/i18n/locales/pt.json';
import trLocale from '../../src/shared/i18n/locales/tr.json';
import { planGroups } from '../../src/shared/strategies';
import {
  DEFAULT_SETTINGS,
  type CategoryDefinition,
  type ExtensionSettings,
  type SupportedLocale,
} from '../../src/shared/types';

const CATALOGS: Record<SupportedLocale, Record<string, string>> = {
  'en-US': enUS,
  'en-GB': enGB,
  de: deLocale,
  fr: frLocale,
  tr: trLocale,
  it: itLocale,
  es: esLocale,
  pt: ptLocale,
};

function makeSettings(overrides: Partial<ExtensionSettings> = {}): ExtensionSettings {
  return {
    ...DEFAULT_SETTINGS,
    categories: BUILTIN_CATEGORIES.map((category) => ({ ...category })),
    naming: { ...DEFAULT_SETTINGS.naming },
    ai: { ...DEFAULT_SETTINGS.ai },
    ...overrides,
  };
}

describe('CP6.1 i18n catalogs', () => {
  it('has 100% key parity across all 8 locale catalogs', () => {
    expect(Object.keys(CATALOGS)).toHaveLength(8);
    const baseKeys = Object.keys(CATALOGS['en-US']).sort();
    expect(baseKeys.length).toBeGreaterThan(0);
    for (const catalog of Object.values(CATALOGS)) {
      expect(Object.keys(catalog).sort()).toEqual(baseKeys);
    }
  });

  it('contains non-empty translations for all 12 built-in categories in every locale', () => {
    for (const catalog of Object.values(CATALOGS)) {
      for (const category of BUILTIN_CATEGORIES) {
        const value = catalog[`categories.${category.id}`];
        expect(typeof value).toBe('string');
        expect((value ?? '').trim().length).toBeGreaterThan(0);
      }
    }
  });
});

describe('CP6.1 locale resolution', () => {
  it('matches exact locale, then base language, then falls back to en-US', () => {
    expect(resolveLocale('auto', 'de-DE')).toBe('de');
    expect(resolveLocale('auto', 'en-GB')).toBe('en-GB');
    expect(resolveLocale('auto', 'ja-JP')).toBe('en-US');
    expect(resolveLocale('auto', 'en-us')).toBe('en-US');
    expect(resolveLocale('auto', 'pt-BR')).toBe('pt');
    expect(resolveLocale('auto', 'tr-TR')).toBe('tr');
    expect(resolveLocale('auto', 'fr_CA')).toBe('fr');
  });

  it('honors explicit locale preferences over browser language', () => {
    expect(resolveLocale('fr', 'ja-JP')).toBe('fr');
    expect(resolveLocale('en-GB', 'de-DE')).toBe('en-GB');
    expect(resolveLocale('tr', 'de-DE')).toBe('tr');
  });

  it('interpolates {var} placeholders and falls back to en-US then key', () => {
    expect(translate('de', 'popup.groupedSummary', { grouped: 3, ungrouped: 2 })).toBe(
      '3 gruppiert · 2 nicht gruppiert',
    );
    expect(translate('de', 'does.not.exist')).toBe('does.not.exist');
    expect(translate('de', 'categories.development')).toBe('Entwicklung');
  });
});

describe('CP6.1 localized category labels', () => {
  it('resolves built-in labels by locale and preserves custom labels', () => {
    const development = BUILTIN_CATEGORIES.find((category) => category.id === 'development')!;
    expect(getLocalizedCategoryLabel(development, 'de')).toBe('Entwicklung');
    expect(getLocalizedCategoryLabel(development, 'en-US')).toBe('Development');
    const custom: CategoryDefinition = {
      id: 'custom-oss',
      builtIn: false,
      customLabel: 'Open Source',
    };
    expect(getLocalizedCategoryLabel(custom, 'de')).toBe('Open Source');
    expect(getLocalizedCategoryLabel({ id: 'custom-empty', builtIn: false }, 'de')).toBe(
      'custom-empty',
    );
  });

  it('uses localized German category names for Chrome group titles', () => {
    const settings = makeSettings({ strategy: 'category', locale: 'de', minTabsPerGroup: 2 });
    const plan = planGroups(
      [
        { tabId: 1, url: 'https://github.com/a', title: 'Repository' },
        { tabId: 2, url: 'https://gitlab.com/b', title: 'Repository' },
      ],
      settings,
    );
    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]?.title).toBe('Entwicklung');

    const overrideSettings = makeSettings({
      strategy: 'domain',
      locale: 'fr',
      minTabsPerGroup: 2,
      domainOverridesEnabled: true,
      domainRules: [{ domain: 'github.com', categoryId: 'development', includeSubdomains: true }],
    });
    const overridePlan = planGroups(
      [
        { tabId: 1, url: 'https://github.com/a' },
        { tabId: 2, url: 'https://github.com/b' },
      ],
      overrideSettings,
    );
    expect(overridePlan.groups[0]?.title).toBe('Développement');
  });
});
