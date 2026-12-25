import { BUILTIN_CATEGORIES } from './categories';

export { BUILTIN_CATEGORIES };

export type ExtensionStatus = 'enabled' | 'disabled';
export type GroupingStrategy = 'subdirectory' | 'domain' | 'category';
export type ThemePreference = 'system' | 'light' | 'dark' | 'playful';
export type ColorMode = 'deterministic' | 'round-robin' | 'fixed';

export type SupportedLocale = 'en-US' | 'en-GB' | 'de' | 'fr' | 'tr' | 'it' | 'es' | 'pt';

export type LocalePreference = 'auto' | SupportedLocale;

/** Chrome's 9 official tab group colors in deterministic palette order. */
export const CHROME_GROUP_COLORS = [
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange',
] as const;

export type ChromeGroupColor = (typeof CHROME_GROUP_COLORS)[number];

export interface CategoryDefinition {
  /** Stable kebab-case ID (e.g. "development", or "custom-<slug>"). */
  id: string;
  /** True for the 12 starter categories; built-in categories cannot be deleted. */
  builtIn: boolean;
  /** Display label for custom categories; built-in categories use i18n key `categories.<id>`. */
  customLabel?: string;
  /** Optional preferred Chrome group color for this category. */
  color?: ChromeGroupColor;
}

export interface DomainCategoryRule {
  /** Normalized lowercase hostname or eTLD+1 (e.g. "github.com" or "docs.google.com"). */
  domain: string;
  /** Target CategoryDefinition.id. */
  categoryId: string;
  /** Match subdomains when true (default true, e.g. "google.com" matches "mail.google.com"). */
  includeSubdomains: boolean;
}

export interface NamingTemplates {
  /** Default: "{domain}{sep}{pathSegment}" (falls back to "{domain}" for root-only groups) */
  subdirectory: string;
  /** Default: "{domain}" (auto-switches to "{domain}.{tld}" on same-window TLD collision) */
  domain: string;
  /** Default: "{category}" */
  category: string;
  /** Separator string rendered by the {sep} token. Default: " • " */
  separator: string;
}

export interface AiSettings {
  /** Strictly false by default. */
  enabled: boolean;
}

export interface ExtensionSettings {
  schemaVersion: 1;
  enabled: boolean;
  autoGrouping: boolean;
  strategy: GroupingStrategy;
  /** Minimum tabs required to form or keep a group. Integer >= 2. Default: 2. */
  minTabsPerGroup: number;
  /** When false (default), subdomains are ignored (grouped by eTLD+1). */
  respectSubdomains: boolean;
  colorMode: ColorMode;
  /** Used only when colorMode === 'fixed'. Default: 'blue'. */
  fixedColor: ChromeGroupColor;
  naming: NamingTemplates;
  /** Global override toggle for Categories by Domain across ALL strategies. Default: true. */
  domainOverridesEnabled: boolean;
  domainRules: DomainCategoryRule[];
  categories: CategoryDefinition[];
  theme: ThemePreference;
  locale: LocalePreference;
  ai: AiSettings;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  schemaVersion: 1,
  enabled: true,
  autoGrouping: false,
  strategy: 'subdirectory',
  minTabsPerGroup: 2,
  respectSubdomains: false,
  colorMode: 'deterministic',
  fixedColor: 'blue',
  naming: {
    subdirectory: '{domain}{sep}{pathSegment}',
    domain: '{domain}',
    category: '{category}',
    separator: ' • ',
  },
  domainOverridesEnabled: true,
  domainRules: [],
  categories: BUILTIN_CATEGORIES,
  theme: 'system',
  locale: 'auto',
  ai: {
    enabled: false,
  },
};

export interface ManagedGroupRecord {
  groupId: number;
  windowId: number;
  /** Canonical deterministic group key, e.g. "domain:example.de", "subdir:example.de/foo", "cat:development". */
  groupKey: string;
  strategy: GroupingStrategy | 'override';
  createdAt: number; // epoch ms
  /** Template-generated original title, recorded when Tidy Tabs creates or refreshes the group. */
  defaultTitle?: string;
  /** True when the user manually renamed the group in Currently Grouped Tabs. */
  customTitle?: boolean;
}

export interface AiCacheEntry {
  /** Registrable domain (eTLD+1), lowercase. */
  domain: string;
  /** CategoryDefinition.id or null if AI returned no confident match. */
  categoryId: string | null;
  /** 'ai' for model output, 'user-override' when edited in cache UI. */
  source: 'ai' | 'user-override';
  updatedAt: number; // epoch ms
}

/** Script-free tab signals derived only from tab URL and title. */
export interface TabSignals {
  normalizedUrl: string;
  hostname: string;
  registrableDomain: string;
  domainWithoutSuffix: string;
  publicSuffix: string;
  subdomain: string;
  pathTokens: string[];
  title: string;
}

/** Minimal pure-domain tab input consumed by grouping strategies. */
export interface StrategyTab {
  tabId: number;
  url?: string;
  title?: string;
  pinned?: boolean;
  signals?: TabSignals;
}

export interface PlannedGroup {
  groupKey: string;
  title: string;
  tabIds: number[];
  domain?: string;
  tld?: string;
  subdomain?: string;
  pathSegment?: string;
  categoryId?: string;
  strategy?: GroupingStrategy | 'override';
}

export interface GroupPlan {
  groups: PlannedGroup[];
  ungroupedTabIds: number[];
}
