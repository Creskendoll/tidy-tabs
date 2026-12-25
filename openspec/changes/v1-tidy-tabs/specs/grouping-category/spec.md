# Spec Delta: grouping-category

## Purpose
Define the Site Category (`category`) strategy, the 12 built-in starter categories plus custom categories, global Categories by Domain overrides, and optional-permission page metadata extraction.

## ADDED Requirements

### Requirement: Built-in starter categories and custom categories
The extension SHALL ship the 12 built-in categories defined in `docs/data-contracts.md` (`productivity`, `development`, `social-media`, `news`, `entertainment`, `shopping`, `finance`, `education`, `communication`, `travel`, `reference`, `ai-tools`). Users SHALL be able to create, rename, recolor, and delete custom categories (`builtIn: false`, ID `custom-<slug>`). Built-in categories SHALL NOT be deletable.

#### Scenario: Deleting a custom category cleans up referencing rules
- **WHEN** a user deletes custom category `custom-gaming`
- **THEN** `custom-gaming` is removed from `tt_settings.categories`
- **AND** any `domainRules` or `tt_ai_cache` entries referencing `custom-gaming` are removed or set to `null`

### Requirement: Global Categories by Domain override across ALL strategies
When `settings.domainOverridesEnabled === true`, the dispatcher SHALL evaluate `settings.domainRules` before the active strategy (exact hostname first, then longest `includeSubdomains` suffix). Matched tabs SHALL bucket by category and form groups when `>= minTabsPerGroup` (smaller override buckets stay ungrouped); unmatched tabs proceed to the active strategy.

#### Scenario: Domain override applies while Base Domain strategy is active
- **WHEN** `strategy === 'domain'`, `domainOverridesEnabled === true`, `domainRules` maps `github.com -> development` and `gitlab.com -> development`, and open tabs are `https://github.com/a` and `https://gitlab.com/b`
- **THEN** both tabs are grouped together under **`Development`** (`minTabsPerGroup === 2`)

#### Scenario: Domain override toggle OFF disables overrides for non-category strategies
- **WHEN** `strategy === 'domain'` and `domainOverridesEnabled === false`
- **THEN** `domainRules` are ignored and tabs are grouped strictly by Base Domain

### Requirement: Strict 4-step categorization fallback chain
When `strategy === 'category'`, each eligible tab SHALL resolve `categoryId` in strict order: (1) user `domainRules` (if `domainOverridesEnabled`), (2) page `<meta>`/OG/JSON-LD/`<title>` deterministic keyword classifier in `src/shared/categories.ts`, (3) local AI via `CategoryAiProvider` (if `ai.enabled` and `'available'`, checking `tt_ai_cache[eTLD+1]` first), (4) `null` (leave ungrouped).

#### Scenario: Fallback chain stops at first match
- **WHEN** `github.com` has a user rule mapping it to `custom-oss`
- **THEN** metadata extraction and local AI are NOT called for `github.com` tabs

#### Scenario: Unmatched tab stays ungrouped
- **WHEN** a tab matches no domain rule, yields no metadata category match, and local AI is disabled
- **THEN** the tab's resolved category is `null` and it remains ungrouped

### Requirement: Optional host permission for page metadata extraction
Page metadata extraction SHALL use `chrome.scripting.executeScript` ONLY when `chrome.permissions.contains({ origins: ['<all_urls>'] })` is `true`. If permission is not granted, metadata extraction SHALL be skipped cleanly without throwing errors, and the Options UI SHALL display a clear banner allowing the user to grant `<all_urls>` access on demand.

#### Scenario: Category strategy runs gracefully without host permission
- **WHEN** `strategy === 'category'` and optional `<all_urls>` permission is not granted
- **THEN** step 1 (domain overrides) and step 3 (local AI using tab title + domain if enabled) still execute without error
