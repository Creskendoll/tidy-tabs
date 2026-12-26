# Spec Delta: grouping-category

## Purpose
Define the Site Category (`category`) strategy, the 12 built-in starter categories plus custom categories, global Categories by Domain overrides, and deterministic tab URL/title signal extraction.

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
When `strategy === 'category'`, each eligible tab SHALL resolve `categoryId` in strict order: (1) user `domainRules` (if `domainOverridesEnabled`), (2) deterministic tab URL/title keyword classifier in `src/shared/categories.ts`, (3) local AI via `CategoryAiProvider` (if `ai.enabled` and `'available'`, checking `tt_ai_cache[eTLD+1]` first), (4) `null` (leave ungrouped).

#### Scenario: Fallback chain stops at first match
- **WHEN** `github.com` has a user rule mapping it to `custom-oss`
- **THEN** metadata extraction and local AI are NOT called for `github.com` tabs

#### Scenario: Unmatched tab stays ungrouped
- **WHEN** a tab matches no domain rule, yields no metadata category match, and local AI is disabled
- **THEN** the tab's resolved category is `null` and it remains ungrouped

### Requirement: Script-free tab signal extraction
Tab signal extraction for Site Category SHALL derive classification inputs strictly from `chrome.tabs.Tab` fields (`url`, `title`) without calling `chrome.scripting.executeScript` or injecting content scripts. Tabs whose URL is omitted (e.g., restricted enterprise hosts or internal browser pages) SHALL be skipped cleanly without throwing errors.

#### Scenario: Restricted host tab is skipped gracefully
- **WHEN** `strategy === 'category'` and a tab has no readable `url` (e.g., blocked by `runtime_blocked_hosts` or `chrome://`)
- **THEN** the tab is skipped cleanly without error and remains ungrouped
