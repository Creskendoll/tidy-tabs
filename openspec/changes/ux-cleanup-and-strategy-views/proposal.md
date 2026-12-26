# Proposal

## Why

After shipping v1 of Tidy Tabs, hands-on use of the Extension Popup and Advanced Settings page revealed UI clutter, redundant labels, and missing quick interactions: the popup repeats the active strategy without letting users switch it, shows noisy window counts while omitting keyboard shortcuts, and animates the Auto-Grouping toggle from OFF to ON on initial hydration; meanwhile, the Options page displays every strategy's settings at once, repeats color indicators in Currently Grouped Tabs, lacks the extension logo and pointer cursor on strategy cards, and locks built-in category colors as read-only. Cleaning up both surfaces and scoping Advanced Settings to the active strategy makes everyday use faster and eliminates visual noise.

## What Changes

- **Popup cleanup & quick controls (`src/popup/App.tsx`)**:
  - Remove the duplicate strategy display and replace it with a single interactive strategy selector (`Subdirectory`, `Base Domain`, `Site Category`) directly in the popup.
  - Remove the `"Current window"` grouped/ungrouped summary block and its unused `GET_WINDOW_SNAPSHOT` polling.
  - Display live keyboard shortcuts (`GET_SHORTCUTS`) in a compact section of the popup.
  - Eliminate the Auto-Grouping toggle flip animation on popup open by waiting for initial `tt_settings` hydration before rendering toggle state.
- **Options sticky top bar & strategy-scoped views (`src/options/App.tsx`, `src/options/sections/*`)**:
  - Remove the `"Options"` pill from the top bar and display the Tidy Tabs SVG logo (`public/icons/icon.svg`) beside the page title.
  - Make the top bar sticky (`sticky top-0`) and move the three selectable strategy cards into it with `cursor-pointer` hover affordances.
  - Scope visible Advanced Settings strictly to the active strategy:
    - **All strategies**: Strategy Parameters (`minTabsPerGroup`, `colorMode` + `fixedColor`), Naming Template (only the active strategy's template + tokens + separator), Currently Grouped Tabs, and Preferences.
    - **Subdirectory & Base Domain only**: `respectSubdomains` parameter; hide `Categories by Domain` and `Local AI`.
    - **Site Category only**: hide `respectSubdomains`; show `Categories by Domain` and `Local AI`.
  - Dynamically update top-bar section anchor links to match only the visible sections.
- **Currently Grouped Tabs cleanup (`src/options/sections/GroupedTabsSection.tsx`)**:
  - Show only one color indicator per group on the left side (interactive `ColorPicker` on the left for Tidy Tabs-managed groups; static color dot on the left for user-created groups).
  - Remove the `"Tidy Tabs"` pill badge from managed groups while keeping the `"User group"` read-only badge for user-created groups.
- **Customizable built-in category colors (`src/options/sections/DomainRulesSection.tsx`)**:
  - Allow users to customize the Chrome group color of the 12 built-in categories via the shared `ColorPicker` (while keeping built-in categories non-deletable and non-renamable).

**v1 Non-Goals (unchanged):** No cloud sync, no remote AI calls, no telemetry, and Chrome/Chromium Manifest V3 only. Zero new npm dependencies and zero `public/manifest.json` permission changes.

## Capabilities

### New Capabilities

_(None — all changes refine existing v1 capabilities.)_

### Modified Capabilities

- `popup-and-options-ui`: Update Extension Popup quick controls (interactive strategy selector, remove Current window summary, show keyboard shortcuts, prevent hydration toggle animation) and Options Page layout (sticky header with logo and pointer-cursor strategy cards, remove Options pill, strategy-scoped section & parameter visibility, single left-side color indicator and removal of Tidy Tabs pill in Currently Grouped Tabs).
- `grouping-category`: Allow users to customize the preferred Chrome group color of built-in categories (in addition to custom categories) while keeping built-in categories non-deletable.

## Impact

- **UI components**: `src/popup/App.tsx`, `src/options/App.tsx`, `src/options/sections/StrategySection.tsx`, `src/options/sections/NamingTemplatesSection.tsx`, `src/options/sections/DomainRulesSection.tsx`, `src/options/sections/GroupedTabsSection.tsx`.
- **i18n**: Optional minor key additions/cleanups in `src/shared/i18n/locales/*.json` (e.g., popup shortcuts label if reusing or adding keys; keep all 8 locales in parity).
- **Tests**: Update `tests/unit/popup.test.ts`, `tests/unit/options-ux.test.ts`, and `tests/e2e/extension.spec.ts` to cover the new popup controls, sticky strategy-scoped Options layout, single left-side color picker, and built-in category color customization.
- **Backend / Storage / Manifest**: No storage schema migration, no new message types (`GET_SHORTCUTS` and `UPDATE_SETTINGS` already exist; `pickGroupColor` in `src/background/executor.ts` already honors `CategoryDefinition.color` for built-in categories), and no `public/manifest.json` changes.
