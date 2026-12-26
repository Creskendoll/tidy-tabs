# Tasks

## 1. Strategy Header & Disclaimer Cleanup

- [x] 1.1 Remove the `strategy.categoryExplanation` disclaimer paragraph from `src/options/sections/StrategySection.tsx`.
- [x] 1.2 Center strategy button text and add inline decorative SVG icons (`aria-hidden="true"`) for `Subdirectory`, `Base Domain`, and `Site Category` in `src/options/App.tsx`.

## 2. Naming Preview & Built-In Category Color Reset

- [x] 2.1 Update `TEMPLATE_FIELDS` preview samples in `src/options/sections/NamingTemplatesSection.tsx` so `subdirectory` previews `YouTube • Watch` (`domain: 'YouTube'`, `tld: 'com'`, `subdomain: 'www'`, `pathSegment: 'Watch'`, `category: 'entertainment'`, `count: 3`) and `domain` uses `{ domain: 'YouTube', tld: 'com', count: 3 }`.
- [x] 2.2 Add a dirty-only **Reset** button next to `ColorPicker` in `src/options/sections/DomainRulesSection.tsx` for built-in categories whose `color` differs from their canonical default in `BUILTIN_CATEGORIES`, restoring the default color on click.

## 3. Tests & Verification

- [x] 3.1 Update unit tests (`tests/unit/options-strategy-view.test.ts`, `tests/unit/options-ux.test.ts`, `tests/unit/grouped-and-category-colors.test.ts`) and E2E tests (`tests/e2e/extension.spec.ts`) to cover all four changes.
- [x] 3.2 Run the full verification gate (`openspec validate --all --strict`, `pnpm run format:check`, `pnpm run lint`, `pnpm run typecheck`, `pnpm run test`, `pnpm run build`, `pnpm run test:e2e`).
