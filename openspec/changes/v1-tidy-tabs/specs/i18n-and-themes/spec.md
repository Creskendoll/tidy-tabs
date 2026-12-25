# Spec Delta: i18n-and-themes

## Purpose
Define the 8-locale internationalization system with browser detection and `en-US` fallback, localized built-in categories, and DaisyUI theme mapping.

## ADDED Requirements

### Requirement: Supported locales and automatic browser detection
The extension SHALL ship 8 flat JSON catalogs in `src/shared/i18n/locales/` (`en-US`, `en-GB`, `de`, `fr`, `tr`, `it`, `es`, `pt`) with identical key sets verified by Vitest. When `settings.locale === 'auto'`, `resolveLocale()` SHALL match `chrome.i18n.getUILanguage()` by exact match, then base language match, falling back to `en-US`.

#### Scenario: Browser language resolution and fallback
- **WHEN** `settings.locale === 'auto'`
- **THEN** `resolveLocale('de-DE') === 'de'`
- **AND** `resolveLocale('en-GB') === 'en-GB'`
- **AND** `resolveLocale('ja-JP') === 'en-US'`

### Requirement: Localized built-in category names in both UI and Chrome tab groups
Built-in category labels (`categories.<id>`) SHALL render in the active resolved locale across both the UI and Chrome tab group titles created by the `category` strategy or `domainRules` overrides. Custom categories SHALL render their user-provided `customLabel`.

#### Scenario: German locale names Development group as Entwicklung
- **WHEN** active locale is `de` and 2 tabs are grouped into category `development`
- **THEN** the Chrome tab group title uses the `de.json` value for `categories.development` (`"Entwicklung"`)

### Requirement: DaisyUI theme mapping
`resolveDaisyTheme(preference, prefersDark)` in `src/ui/theme.ts` SHALL set `document.documentElement.setAttribute('data-theme', theme)` on both Popup and Options pages:
- `'light'` → `'light'`
- `'dark'` → `'dark'`
- `'playful'` → `'cupcake'`
- `'system'` → `'dark'` if `window.matchMedia('(prefers-color-scheme: dark)').matches` else `'light'` (and reactively update on `matchMedia` change events).

#### Scenario: Playful theme applies DaisyUI cupcake
- **WHEN** `tt_settings.theme === 'playful'`
- **THEN** `document.documentElement.dataset.theme` is `'cupcake'` on both Popup and Options pages
