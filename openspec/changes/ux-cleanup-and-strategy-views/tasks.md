# Tasks

> **Parallel Execution Plan:** Tracks **1 (Popup)**, **2 (Options Sticky Header & Strategy-Scoped Views)**, and **3 (Grouped Tabs & Built-In Category Colors)** have **zero overlapping files** and can be implemented by 3 parallel agents simultaneously. Track **4 (Integration & E2E Checkpoint)** runs after Tracks 1–3 merge.

## 1. Track A — Popup UX Cleanup (Parallelizable)

- [x] 1.1 Refactor Extension Popup controls in `src/popup/App.tsx` (`blockedBy: none`; owned: `src/popup/App.tsx`): remove the duplicate header strategy badge and `"Current window"` summary (plus unused `GET_WINDOW_SNAPSHOT` polling and `tt_managed_groups` listener), add a single interactive strategy selector (`subdirectory` / `domain` / `category`) calling `updateSettings({ strategy })`, display live keyboard shortcuts via `GET_SHORTCUTS` (filtering out `_*` commands), and gate rendering of the live toggle inputs on `!loading` from `useSettings()` so the Auto-Grouping toggle never animates from OFF to ON on open. Verify with `pnpm run typecheck && pnpm run lint && pnpm run build`.
- [x] 1.2 Update Popup unit tests in `tests/unit/popup.test.ts` (`blockedBy: 1.1`; owned: `tests/unit/popup.test.ts`): assert that strategy is rendered once as an interactive selector, `"Current window"` is absent, the shortcuts block renders safely without a `chrome` global, and the popup remains functional when `enabled === false`. Verify with `pnpm run test -- tests/unit/popup.test.ts`.

## 2. Track B — Options Sticky Header & Strategy-Scoped Views (Parallelizable)

- [x] 2.1 Implement sticky Options header with logo, pointer-cursor strategy cards, and strategy-filtered sections (`blockedBy: none`; owned: `src/options/App.tsx`, `src/options/sections/StrategySection.tsx`, `src/options/sections/NamingTemplatesSection.tsx`):
  - In `src/options/App.tsx`: make `<header>` sticky (`sticky top-0 z-30`), render the Tidy Tabs logo (`chrome.runtime?.getURL('icons/icon.svg') ?? '/icons/icon.svg'`), remove the `"Options"` pill badge, move the 3 selectable strategy cards (`Subdirectory`, `Base Domain`, `Site Category`) into the sticky header with `cursor-pointer` hover affordances, filter rendered sections and top-bar nav links by `settings.strategy` (show `DomainRulesSection` and `LocalAiSection` only when `strategy === 'category'`), and add `scroll-mt-*` to `<section>` anchors so sticky header doesn't overlap jumped headings.
  - In `src/options/sections/StrategySection.tsx`: remove the duplicated strategy card grid (now in the sticky header), hide `respectSubdomains` when `settings.strategy === 'category'`, and keep `minTabsPerGroup`, `colorMode`/`fixedColor`, and `categoryExplanation` (for `category`).
  - In `src/options/sections/NamingTemplatesSection.tsx`: pass `strategy={settings.strategy}` into `NamingTemplateEditor` and, when `strategy` is provided, render only that active strategy's template input/preview and insert clicked token chips directly into that field.
  - Verify with `pnpm run typecheck && pnpm run lint && pnpm run build`.
- [x] 2.2 Add unit tests for sticky header & strategy-scoped views (`blockedBy: 2.1`; owned: `tests/unit/options-strategy-view.test.ts`): verify Options header renders sticky classes, logo `icon.svg`, no `"Options"` pill, `cursor-pointer` on strategy cards; verify `subdirectory`/`domain` hide `#domains`, `#local-ai`, and unrelated naming templates while showing `respectSubdomains`; verify `category` shows `#domains`, `#local-ai`, and `category` template while hiding `respectSubdomains`. Verify with `pnpm run test -- tests/unit/options-strategy-view.test.ts`.

## 3. Track C — Grouped Tabs Cleanup & Built-In Category Colors (Parallelizable)

- [x] 3.1 Clean up Currently Grouped Tabs and enable built-in category color customization (`blockedBy: none`; owned: `src/options/sections/GroupedTabsSection.tsx`, `src/options/sections/DomainRulesSection.tsx`):
  - In `src/options/sections/GroupedTabsSection.tsx`: render only ONE color indicator per group on the left side — place the interactive `<ColorPicker>` on the left for managed groups (removing the static color dot and right-side duplicate `<ColorPicker>`) and keep the single static left-side color dot for user-created groups; remove the `"Tidy Tabs"` pill badge (`grouped.tidyTabsBadge`) while keeping `"User group"` for user-created groups.
  - In `src/options/sections/DomainRulesSection.tsx`: render `<ColorPicker>` in the Color column for all categories (both built-in and custom) calling `updateCategory(category.id, { color })`, while keeping built-in categories non-deletable and non-renamable.
  - Verify with `pnpm run typecheck && pnpm run lint && pnpm run build`.
- [x] 3.2 Add unit tests for Grouped Tabs cleanup and built-in category color pickers (`blockedBy: 3.1`; owned: `tests/unit/grouped-and-category-colors.test.ts`): assert managed groups render one left-side `ColorPicker` with no duplicate dot and no `"Tidy Tabs"` badge, user-created groups render one static dot and `"User group"` badge, and all 12 built-in categories render interactive `ColorPicker` triggers while remaining non-deletable. Verify with `pnpm run test -- tests/unit/grouped-and-category-colors.test.ts`.

## 4. Checkpoint — Integration, E2E & Full Verification

- [x] 4.1 Update Playwright E2E and existing Options unit tests, then run the full verification gate (`blockedBy: 1.2, 2.2, 3.2`; owned: `tests/e2e/extension.spec.ts`, `tests/unit/options-ux.test.ts`): update `tests/e2e/extension.spec.ts` to test switching strategies from the popup, verifying no `"Current window"` text, verifying shortcuts in the popup, verifying sticky Options header + strategy-scoped section visibility across `subdirectory`, `domain`, and `category`, and verifying built-in category color customization; update `tests/unit/options-ux.test.ts` to pass `strategy` to `NamingTemplateEditor` tests. Verify with `openspec validate --all --strict && pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm run test && pnpm run build && pnpm run test:e2e`.

## Workflow follow-up

- After implementation and independent PR review pass on all tracks, run `/openspec-verify-change` and `/openspec-archive-change` to sync deltas into `openspec/specs/` and archive `ux-cleanup-and-strategy-views`.
