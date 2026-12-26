# Proposal

## Why

After the first UX cleanup pass (`ux-cleanup-and-strategy-views`), four small visual and usability rough edges remain in the Options page:
1. The `StrategySection` still displays a verbose Site Category disclaimer (`"Site Category checks your domain rules first..."`) that adds clutter when Site Category is active.
2. The three strategy selector buttons in the sticky top bar are left-aligned plain text without icons, making them harder to scan at a glance.
3. The Naming Templates live preview uses abstract placeholder values (`Example • Api` / `Example`) instead of a relatable real-world example (`YouTube • Watch` / `YouTube`).
4. Built-in categories now support custom colors in `DomainRulesSection`, but users have no way to reset a modified built-in category color back to its canonical default.

## What Changes

- **Strategy & Parameters (`StrategySection`):** Remove the `"Site Category checks your domain rules first..."` explanation paragraph when `strategy === 'category'`.
- **Sticky Top Bar Strategy Buttons (`src/options/App.tsx`):** Center the content in each strategy selector button and add a distinct inline SVG icon (`aria-hidden="true"`) alongside the label for `Subdirectory`, `Base Domain`, and `Site Category`.
- **Naming Templates Preview (`NamingTemplatesSection`):** Update the preview sample context for `subdirectory` (`YouTube` / `com` / `www` / `Watch` / `entertainment`) and `domain` (`YouTube` / `com`) so the default subdirectory preview renders `YouTube • Watch`.
- **Built-in Category Color Reset (`DomainRulesSection`):** Show a dirty-only **Reset** control next to the `ColorPicker` for built-in categories whose current `color` differs from their canonical default in `BUILTIN_CATEGORIES`; clicking it restores the default color.

### Non-Goals (v1)
- No cloud sync, no remote AI, Chrome/Chromium MV3 only.
- No new npm dependencies (inline SVGs only; `package.json`, `pnpm-lock.yaml`, and `public/manifest.json` remain untouched).
- No changes to popup layout or backend grouping logic.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `popup-and-options-ui`: Update Options page requirements to omit the Site Category disclaimer in `StrategySection`, center strategy button labels with icons in the sticky top bar, and use relatable YouTube sample data in Naming Templates previews.
- `grouping-category`: Add dirty-only color reset back to canonical built-in default color in `DomainRulesSection` when a built-in category's color has been modified.

## Impact

- **UI:** `src/options/App.tsx`, `src/options/sections/StrategySection.tsx`, `src/options/sections/NamingTemplatesSection.tsx`, `src/options/sections/DomainRulesSection.tsx`
- **Tests:** `tests/unit/options-strategy-view.test.ts`, `tests/unit/options-ux.test.ts`, `tests/unit/grouped-and-category-colors.test.ts`, `tests/e2e/extension.spec.ts`
- **No backend, storage schema, manifest, or dependency changes.**
