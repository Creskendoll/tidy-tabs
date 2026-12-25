# Spec Delta: local-ai

## Purpose
Define the local AI categorization provider interface, Chrome Built-in AI (`LanguageModel`) integration, eligibility detection, opt-in model download lifecycle, and `eTLD+1` local cache management.

## ADDED Requirements

### Requirement: Extensible CategoryAiProvider interface
All AI categorization calls SHALL go through `CategoryAiProvider` (`src/background/ai/provider.ts`) exposing:
- `getAvailability(): Promise<AiAvailabilityStatus>`
- `ensureModelReady(onProgress: (progress: number) => void, signal?: AbortSignal): Promise<void>`
- `classify(input: { domain: string; title: string; description?: string; categories: Array<{ id: string; label: string }> }): Promise<string | null>`

#### Scenario: Future providers plug in without modifying grouping engine
- **WHEN** the grouping engine invokes AI categorization
- **THEN** it depends only on `CategoryAiProvider` and never references `globalThis.LanguageModel` directly

### Requirement: Disabled by default with explicit eligibility detection
`tt_settings.ai.enabled` SHALL default to `false`. `ChromeBuiltinAiProvider.getAvailability()` SHALL probe Chrome's `LanguageModel.availability()` API and map results to `'available'`, `'downloadable'`, `'downloading'` (with progress), or `'unavailable'` (with a human-readable `reason`).

#### Scenario: Ineligible browser/hardware disables toggle with clear explanation
- **WHEN** `LanguageModel` is undefined or `LanguageModel.availability()` returns `'unavailable'`
- **THEN** the Local AI toggle in Options is disabled
- **AND** the UI renders the localized explanation of why Chrome Built-in AI is unavailable (Chrome version / hardware / flags requirements)

### Requirement: Opt-in model download with progress and cancellation
The extension SHALL NEVER download the AI model automatically. Only on `ENABLE_AI_AND_DOWNLOAD` SHALL it invoke `LanguageModel.create({ monitor, signal })`, emit `0..1` download progress, support cancellation via `CANCEL_AI_DOWNLOAD` (`AbortController.abort()`), and reset `ai.enabled` to `false` on cancellation or failure (`AI_DOWNLOAD_FAILED`).

#### Scenario: User cancels mid-download
- **WHEN** a model download is in progress and the user clicks Cancel
- **THEN** the `AbortController` aborts the download, `ai.enabled` remains `false`, and the UI returns to the idle `'downloadable'` state

### Requirement: Constrained JSON/ID output validation
When `classify()` invokes the local `LanguageModel`, it SHALL pass the exact list of valid category IDs and validate that the returned ID exists in the provided `categories` list; any invalid, hallucinated, or `"none"` response SHALL resolve to `null`.

#### Scenario: Hallucinated category ID is safely ignored
- **WHEN** the local model responds with `"crypto-trading"` which is not in `categories`
- **THEN** `classify()` returns `null` and does not throw

### Requirement: Local AI cache keyed by eTLD+1 with full CRUD UI
AI classification results SHALL be cached in `chrome.storage.local` under `tt_ai_cache` keyed by lowercase `registrableDomain` (`eTLD+1`).
- Cache hits skip model inference completely.
- Users SHALL be able to view all cached entries (domain, assigned category, source `'ai' | 'user-override'`, updated timestamp), override a cached entry's category (`source: 'user-override'`), delete a single entry, or clear the entire cache.

#### Scenario: User overrides cached AI classification
- **WHEN** `tt_ai_cache["notion.so"]` has `{ categoryId: "reference", source: "ai" }` and the user edits it to `"productivity"` in Options
- **THEN** `tt_ai_cache["notion.so"]` updates to `{ categoryId: "productivity", source: "user-override", updatedAt: <now> }`
- **AND** subsequent `category` groupings for `notion.so` use `"productivity"` without invoking AI
