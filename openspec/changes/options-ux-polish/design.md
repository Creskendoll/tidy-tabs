# Design

## Overview

Four localized UI polish changes in `src/options/` with zero backend, storage, manifest, or dependency changes.

## Component Decisions

### 1. Remove Site Category disclaimer (`src/options/sections/StrategySection.tsx`)
- Delete the conditional `{settings.strategy === 'category' ? <p ...>{t('strategy.categoryExplanation')}</p> : null}` block.
- Keep `strategy.categoryExplanation` in locale JSONs (unused keys are harmless and avoid churn across 8 locale files).

### 2. Centered strategy buttons with inline SVG icons (`src/options/App.tsx`)
- Add a lightweight `StrategyIcon({ strategy })` helper in `src/options/App.tsx` rendering crisp 16×16 (`h-4 w-4 shrink-0`, `stroke="currentColor"`, `aria-hidden="true"`) inline SVG icons:
  - `subdirectory`: folder-tree / branching path icon
  - `domain`: globe icon
  - `category`: tag / grid category icon
- Update each strategy `<button>` in the sticky header from `text-left` to `flex-row items-center justify-center gap-2 text-center` (overriding DaisyUI `.card`'s default `flex-direction: column` so icon and label sit centered side-by-side).

### 3. Relatable Naming Templates preview samples (`src/options/sections/NamingTemplatesSection.tsx`)
- Update `TEMPLATE_FIELDS` sample objects:
  - `subdirectory`: `{ domain: 'YouTube', tld: 'com', subdomain: 'www', pathSegment: 'Watch', category: 'entertainment', count: 3 }` → default `{domain}{sep}{pathSegment}` renders `YouTube • Watch`.
  - `domain`: `{ domain: 'YouTube', tld: 'com', count: 3 }` → default `{domain}` renders `YouTube`, and `{domain}.{tld}` renders `YouTube.com`.
  - `category`: unchanged (`{ category: 'development', count: 3 }`).

### 4. Dirty-only built-in category color reset (`src/options/sections/DomainRulesSection.tsx`)
- Derive a lookup map of canonical default colors from `BUILTIN_CATEGORIES` exported by `src/shared/categories.ts`:
  ```ts
  const BUILTIN_DEFAULT_COLORS = new Map<string, ChromeGroupColor>(
    BUILTIN_CATEGORIES.flatMap((cat) => (cat.color ? [[cat.id, cat.color]] : [])),
  );
  ```
- In the Custom categories table's Color cell (`<td>`), wrap `<ColorPicker ... />` in `<div className="flex items-center gap-2">`.
- For rows where `category.builtIn` is `true`, look up `defaultColor = BUILTIN_DEFAULT_COLORS.get(category.id)`. When `defaultColor` exists and `(category.color ?? 'grey') !== defaultColor`, render a dirty-only `<button type="button" className="btn btn-ghost btn-xs" onClick={() => updateCategory(category.id, { color: defaultColor })}>{t('grouped.reset')}</button>` (reusing the existing localized `"Reset"` string across all 8 locales, with `aria-label` or clear button text).
- Custom categories (`builtIn: false`) never show the Reset button.

## Verification Strategy

- Unit tests:
  - Update `tests/unit/options-strategy-view.test.ts` to assert the Site Category disclaimer is absent for all strategies and that strategy buttons are centered and contain SVG icons.
  - Update `tests/unit/options-ux.test.ts` to verify `YouTube • Watch` and `YouTube.com` naming previews.
  - Update `tests/unit/grouped-and-category-colors.test.ts` to assert dirty-only Reset button rendering for modified built-in categories, absence for unmodified built-in and custom categories, and restoration to canonical default color.
- E2E test:
  - Update `tests/e2e/extension.spec.ts` to verify built-in category color reset, absence of the category disclaimer, and `YouTube • Watch` preview.
- Full quality gate: `openspec validate --all --strict`, `pnpm run format:check`, `pnpm run lint`, `pnpm run typecheck`, `pnpm run test`, `pnpm run build`, `pnpm run test:e2e`.
