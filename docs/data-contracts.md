# Tidy Tabs — Data Contracts & Schemas

This document is the single source of truth for all TypeScript interfaces, `chrome.storage.local` keys, runtime messages, starter categories, and naming tokens. Implementers MUST copy these exact names and shapes without inventing aliases.

## 1. Core Types (`src/shared/types.ts`)

```ts
export type ExtensionStatus = 'enabled' | 'disabled';
export type GroupingStrategy = 'subdirectory' | 'domain' | 'category';
export type ThemePreference = 'system' | 'light' | 'dark' | 'playful';
export type ColorMode = 'deterministic' | 'round-robin' | 'fixed';

export type SupportedLocale =
  | 'en-US'
  | 'en-GB'
  | 'de'
  | 'fr'
  | 'tr'
  | 'it'
  | 'es'
  | 'pt';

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
```

### Default Settings (`DEFAULT_SETTINGS`)

```ts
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
```

## 2. Built-In Starter Categories (`src/shared/categories.ts`)

Exactly **12 built-in categories** (in this canonical order):

| ID | `en-US` Label | Default Color |
|---|---|---|
| `productivity` | Productivity | `blue` |
| `development` | Development | `purple` |
| `social-media` | Social Media | `pink` |
| `news` | News | `red` |
| `entertainment` | Entertainment | `orange` |
| `shopping` | Shopping | `yellow` |
| `finance` | Finance | `green` |
| `education` | Education | `cyan` |
| `communication` | Communication | `blue` |
| `travel` | Travel | `green` |
| `reference` | Reference | `grey` |
| `ai-tools` | AI & Tools | `purple` |

Custom category IDs MUST be generated as `custom-${slug}` (lowercase `[a-z0-9-]`, deduplicated with `-2`, `-3`, ...).

## 3. Storage Keys (`chrome.storage.local`)

All storage keys are prefixed with `tt_` to avoid collisions:

| Key | Value Type | Purpose |
|---|---|---|
| `tt_settings` | `ExtensionSettings` | Full user configuration (`schemaVersion: 1`). |
| `tt_managed_groups` | `Record<string, ManagedGroupRecord>` | Keyed by `String(chromeGroupId)`. Tracks every Chrome tab group owned by Tidy Tabs so user-created groups are never touched. |
| `tt_ai_cache` | `Record<string, AiCacheEntry>` | Keyed by lowercase registrable domain (`eTLD+1`, e.g. `"notion.so"`). Stores local AI classification results & manual overrides. |

```ts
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
```

## 4. Runtime Message Contract (`src/shared/messages.ts`)

All messages between Popup / Options and Background use `chrome.runtime.sendMessage` with a discriminated union:

```ts
export interface WindowGroupSnapshot {
  windowId: number;
  groups: Array<{
    groupId: number;
    title: string;
    color: ChromeGroupColor;
    collapsed: boolean;
    managedByTidyTabs: boolean;
    groupKey?: string;
    defaultTitle?: string;
    tabs: Array<{
      tabId: number;
      title: string;
      url: string;
      favIconUrl?: string;
      active: boolean;
      pinned: boolean;
    }>;
  }>;
  ungroupedEligibleCount: number;
}

export interface AiAvailabilityStatus {
  state: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  reason?: string;
  downloadProgress?: number; // 0..1 when downloading
}

export type BackgroundRequest =
  | { type: 'GET_SETTINGS' }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<ExtensionSettings> }
  | { type: 'GROUP_NOW'; windowId?: number }
  | { type: 'GET_WINDOW_SNAPSHOT'; windowId?: number }
  | { type: 'RENAME_MANAGED_GROUP'; groupId: number; title: string }
  | { type: 'RECOLOR_MANAGED_GROUP'; groupId: number; color: ChromeGroupColor }
  | { type: 'UNGROUP_TAB'; tabId: number }
  | { type: 'DISSOLVE_MANAGED_GROUP'; groupId: number }
  | { type: 'FOCUS_TAB'; tabId: number; windowId: number }
  | { type: 'GET_AI_STATUS' }
  | { type: 'ENABLE_AI_AND_DOWNLOAD' }
  | { type: 'CANCEL_AI_DOWNLOAD' }
  | { type: 'GET_AI_CACHE' }
  | { type: 'UPDATE_AI_CACHE_ENTRY'; domain: string; categoryId: string | null }
  | { type: 'DELETE_AI_CACHE_ENTRY'; domain: string }
  | { type: 'CLEAR_AI_CACHE' }
  | { type: 'GET_SHORTCUTS' };

export type BackgroundResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string } };

export type ErrorCode =
  | 'EXTENSION_DISABLED'
  | 'GROUP_NOT_MANAGED'
  | 'GROUP_NOT_FOUND'
  | 'TAB_NOT_FOUND'
  | 'INVALID_SETTINGS'
  | 'AI_UNAVAILABLE'
  | 'AI_DOWNLOAD_FAILED'
  | 'PERMISSION_DENIED'
  | 'INTERNAL_ERROR';
```

## 5. Naming Template Tokens (`src/shared/naming.ts`)

| Token | Meaning | Example (`https://docs.example.co.uk/api/v2`) |
|---|---|---|
| `{domain}` | Capitalized registrable domain label without TLD | `Example` |
| `{tld}` | Public suffix / TLD (lowercase) | `co.uk` |
| `{subdomain}` | Subdomain prefix (lowercase, empty string if none) | `docs` |
| `{pathSegment}` | Capitalized deepest common path segment (empty if root) | `Api` |
| `{category}` | Localized category label (or custom label) | `Development` |
| `{count}` | Number of tabs in the group | `3` |
| `{sep}` | Configured `naming.separator` (omitted cleanly if adjacent token is empty) | ` • ` |

### Empty-Token Separator Cleanup Rule
When `{sep}` is immediately preceded or followed by an empty token (e.g., `{domain}{sep}{pathSegment}` when `pathSegment` is `""`), `{sep}` MUST be collapsed/stripped and leading/trailing whitespace trimmed so `"Example • "` becomes `"Example"`.
