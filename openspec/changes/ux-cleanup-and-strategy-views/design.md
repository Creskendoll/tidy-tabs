# Design

## Context

See `proposal.md` for motivation and scope. All changes operate within the existing React + TypeScript + Tailwind CSS v4 + DaisyUI v5 UI layer (`src/popup/` and `src/options/`). The background router (`src/background/router.ts`), storage (`src/background/storage.ts`), and executor (`src/background/executor.ts`) already support `GET_SHORTCUTS`, `UPDATE_SETTINGS`, and per-category `CategoryDefinition.color` overrides in `pickGroupColor()`. No storage schema migration, new background message types, or manifest permission changes are required.

## Goals / Non-Goals

**Goals:**
- Streamline the Extension Popup to focus on immediate actions (Master toggle, Auto-Grouping toggle, Group Tabs Now, direct strategy switcher, keyboard shortcuts, Advanced Settings) with zero hydration toggle animation.
- Redesign the Options header into a sticky bar featuring the Tidy Tabs logo and clickable strategy cards, and filter Options sections and parameters strictly by the active strategy.
- Simplify Currently Grouped Tabs rows to a single left-side color indicator and remove redundant pill badges (`Options`, `Tidy Tabs`).
- Enable color customization for all 12 built-in categories using the existing shared `ColorPicker`.
- Partition implementation into independent, file-disjoint workstreams so multiple parallel coding agents can execute concurrently with minimal merge conflicts.

**Non-Goals:**
- Changing backend grouping algorithms, storage schemas, `public/manifest.json`, or `package.json`.
- Adding a new Chrome background message or modifying `DomainRulesSection` override semantics in `src/shared/strategies/` (global `domainOverridesEnabled` behavior in the background stays intact; this change only controls Options UI visibility).

## Decisions

### 1. Eliminating the Popup Auto-Grouping Toggle Animation on Open
- **Decision:** In `src/popup/App.tsx`, read `loading` from `useSettings()`. While `loading === true` (which only happens when `chrome.runtime?.sendMessage` exists and the initial `GET_SETTINGS` call is in flight — typically <5 ms), render a minimal shell/placeholder instead of mounting the toggle `<input>` elements with `DEFAULT_SETTINGS` (`autoGrouping: false`). Once `loading` flips to `false`, mount the toggles already checked to their real persisted values.
- **Rationale:** DaisyUI `.toggle` animates whenever its `checked` attribute changes after mount. Gating mount on `!loading` prevents `false → true` hydration transitions for both `enabled` and `autoGrouping` without hacks like `setTimeout` or global CSS overrides, and preserves synchronous SSR rendering in `tests/unit/popup.test.ts` (where `hasChromeRuntime()` is `false`, so `loading` starts `false`).
- **Alternative considered:** Applying `transition-none` on first render and removing it in `useEffect` — rejected because the toggle still visibly jumps from OFF to ON on the first frame.

### 2. Popup Strategy Selector & Shortcuts Layout
- **Decision:** Remove the header strategy badge and the `"Current window"` summary card (plus the unused `GET_WINDOW_SNAPSHOT` fetch and `tt_managed_groups` storage listener). Place a single strategy selector (`<select>` or 3-button segmented control using `aria-pressed`) inside the popup calling `updateSettings({ strategy })`, and add a compact Keyboard Shortcuts block populated via `GET_SHORTCUTS` (filtering `!shortcut.name.startsWith('_')` and reusing existing `shortcuts.<name>` / `preferences.shortcuts` / `preferences.notAssigned` i18n keys).
- **Rationale:** Reuses existing `GET_SHORTCUTS` message and existing i18n keys across all 8 locales with zero new backend code and zero missing translations.

### 3. Sticky Options Top Bar with Logo & Strategy Cards
- **Decision:** Upgrade `<header>` in `src/options/App.tsx` to `sticky top-0 z-30 border-b border-base-300 bg-base-100/95 backdrop-blur`.
  - Render `<img src={logoUrl} alt="" width={32} height={32} className="h-8 w-8 shrink-0" />` using `typeof chrome !== 'undefined' && chrome.runtime?.getURL ? chrome.runtime.getURL('icons/icon.svg') : '/icons/icon.svg'` beside `<h1>`.
  - Remove the `<span className="badge badge-outline">{t('app.optionsBadge')}</span>` pill.
  - Render the 3 strategy cards (`subdirectory`, `domain`, `category`) inside the sticky header as compact buttons with `cursor-pointer`, `aria-pressed={active}`, and clear active/hover styling. Keep descriptions concise or single-line so the sticky bar stays compact vertically.
  - Render section anchor links dynamically from the visible sections for `settings.strategy` (add `scroll-mt-44` or appropriate `scroll-margin-top` on `<section>` elements so anchor jumps don't hide section headings behind the sticky header).
- **Alternative considered:** Keeping strategy cards in `StrategySection` and only putting tabs in the sticky bar — rejected because the user specifically requested putting the selectable strategies in the sticky top bar.

### 4. Strategy-Scoped Options Visibility Matrix
| Section / Control | `subdirectory` | `domain` | `category` |
| --- | :---: | :---: | :---: |
| `StrategySection` — `minTabsPerGroup`, `colorMode`, `fixedColor` | Shown | Shown | Shown |
| `StrategySection` — `respectSubdomains` | Shown | Shown | Hidden |
| `StrategySection` — `categoryExplanation` | Hidden | Hidden | Shown |
| `NamingTemplatesSection` — Tokens + Separator | Shown | Shown | Shown |
| `NamingTemplatesSection` — Active strategy template only | `subdirectory` | `domain` | `category` |
| `DomainRulesSection` (`#domains`) | Hidden | Hidden | Shown |
| `LocalAiSection` (`#local-ai`) | Hidden | Hidden | Shown |
| `GroupedTabsSection` (`#grouped-tabs`) | Shown | Shown | Shown |
| `PreferencesSection` (`#preferences`) | Shown | Shown | Shown |

- **Decision:** In `NamingTemplateEditor`, accept `strategy: GroupingStrategy` (defaulting to `settings.strategy`), render only the single matching `TEMPLATE_FIELDS` entry, and always insert clicked token chips into that active strategy's template field (eliminating stale `activeField` state when switching strategies).
- **Rationale:** Deterministic, zero hidden state bugs, and directly matches the user's requirement.

### 5. Currently Grouped Tabs Single Left-Side Color Control
- **Decision:** In `src/options/sections/GroupedTabsSection.tsx`:
  - For managed groups (`group.managedByTidyTabs === true`): replace the left-side static `<span>` color dot with the `<ColorPicker>` currently on the right side, and remove the right-side `<ColorPicker>` and the `<span className="badge badge-primary badge-sm">{t('grouped.tidyTabsBadge')}</span>` pill.
  - For user-created groups (`group.managedByTidyTabs === false`): keep the single static left-side color dot and the `"User group"` badge.
- **Rationale:** One color indicator per group, always aligned on the left; managed groups remain immediately distinguishable because their color dot is interactive, their title is an editable input, and they show `Dissolve group` / `Ungroup` actions.

### 6. Customizable Built-In Category Colors
- **Decision:** In `src/options/sections/DomainRulesSection.tsx`, remove the `category.builtIn ? <span .../> : <ColorPicker .../>` branch in the Color column and render `<ColorPicker>` for every category row (built-in and custom alike), calling `updateCategory(category.id, { color })`.
- **Rationale:** `src/background/storage.ts` already persists `tt_settings.categories` verbatim, and `pickGroupColor()` in `src/background/executor.ts` already reads `category?.color` for both built-in and custom categories when calling `assignGroupColor(..., { categoryColor: category?.color })`. Built-in categories remain non-deletable and non-renamable.

### 7. Parallel Agent Decomposition (File-Disjoint Tracks)
To allow multiple coding agents to work in parallel with zero merge conflicts during implementation:
- **Track A (Popup UX):** Owns `src/popup/App.tsx` and `tests/unit/popup.test.ts`.
- **Track B (Options Sticky Header, Strategy Parameters & Strategy-Scoped Naming):** Owns `src/options/App.tsx`, `src/options/sections/StrategySection.tsx`, `src/options/sections/NamingTemplatesSection.tsx`, and its test block in `tests/unit/options-ux.test.ts` (or dedicated `tests/unit/options-strategy-view.test.ts`).
- **Track C (Grouped Tabs Cleanup & Built-In Category Colors):** Owns `src/options/sections/GroupedTabsSection.tsx`, `src/options/sections/DomainRulesSection.tsx`, and its test block / dedicated `tests/unit/category-colors-and-grouped.test.ts`.
- **Track D (Integration, E2E & Verification — runs after Tracks A–C merge):** Updates `tests/e2e/extension.spec.ts` (which previously asserted all 6 sections are visible on initial load under `subdirectory` strategy!), updates `tests/unit/options-ux.test.ts` if any shared assertions changed, runs full quality gates (`openspec validate`, `lint`, `format:check`, `typecheck`, `test`, `build`, `test:e2e`), and optionally refreshes `docs/screenshots/*.png`.

## Risks / Trade-offs

- **[Sticky header height on smaller viewports]** → Keep strategy cards inside the sticky header compact (single-row grid on `sm:` / `md:`, concise padding) and add `scroll-mt-*` to every `<section>` so clicking nav anchors never obscures section titles.
- **[E2E test breakage from hiding `#domains` and `#local-ai` under default `subdirectory` strategy]** → `tests/e2e/extension.spec.ts` currently asserts `#domains` and `#local-ai` are visible on initial Options load (when default strategy is `subdirectory`). Track D explicitly updates `extension.spec.ts` to verify strategy-scoped visibility across `subdirectory`, `domain`, and `category`.
- **[Built-in category color changes in `round-robin` or `fixed` color modes]** → `assignGroupColor()` honors `CategoryDefinition.color` in `deterministic` mode (the default) and uses fixed/round-robin in those modes, matching existing custom category behavior. No behavioral surprise.
