# Tasks — Tidy Tabs v1 (Checkpointed Parallel DAG)

> **Implementer Rules:**
> - Never add npm dependencies outside `docs/dependencies.md`.
> - Follow exact TypeScript types, storage keys, and message contracts in `docs/data-contracts.md`.
> - Respect **Owned files** per task so parallel agents never touch the same file concurrently.
> - Every checkpoint must pass `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build` plus its **Manual Verification Checklist**.

---

## Checkpoint 0: Foundation, Security, CI & Loadable MV3 Shell

- [ ] **CP0.1** Initialize pnpm supply-chain config, `package.json`, TypeScript, Oxlint, Oxfmt, Vitest, Tailwind v4 + DaisyUI v5, and Plain Vite multi-entry MV3 config
  - **blockedBy:** none
  - **Owned files:** `.npmrc`, `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.oxlintrc.json`, `.oxfmtrc.json`, `src/ui/styles.css`
  - **Acceptance criteria:** `.npmrc` sets `ignore-scripts=true`; only packages from `docs/dependencies.md` are installed; `vite.config.ts` builds `src/popup/index.html`, `src/options/index.html`, and `src/background/index.ts` → `dist/background.js`; scripts `lint`, `format`, `format:check`, `typecheck`, `test`, `build`, `screenshots` exist.
  - **Verify:** `pnpm install --frozen-lockfile --ignore-scripts && pnpm run typecheck`

- [ ] **CP0.2** Create MV3 manifest, placeholder icons, and minimal loadable shell (background, popup, options)
  - **blockedBy:** `CP0.1`
  - **Owned files:** `public/manifest.json`, `public/icons/icon-16.png`, `public/icons/icon-32.png`, `public/icons/icon-48.png`, `public/icons/icon-128.png`, `src/background/index.ts`, `src/popup/index.html`, `src/popup/main.tsx`, `src/popup/App.tsx`, `src/options/index.html`, `src/options/main.tsx`, `src/options/App.tsx`, `tests/unit/smoke.test.ts`
  - **Acceptance criteria:** `public/manifest.json` matches `docs/architecture.md` (permissions `tabs`, `tabGroups`, `storage`, `scripting`, optional `<all_urls>`, commands `group-tabs-now` `Alt+Shift+G` and `toggle-auto-grouping` `Alt+Shift+A`); popup renders `"Tidy Tabs"` + button to open Options; options renders `"Tidy Tabs Settings"`; background logs startup cleanly.
  - **Verify:** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build`

- [ ] **CP0.3** Add GitHub Actions CI/CD workflows and update `AGENTS.md` Stack & Commands
  - **blockedBy:** `CP0.1` (can run in parallel with `CP0.2`)
  - **Owned files:** `.github/workflows/verify.yml`, `.github/workflows/build.yml`, `AGENTS.md`
  - **Acceptance criteria:** `verify.yml` runs on `push` & `pull_request` on `ubuntu-latest` with `pnpm install --frozen-lockfile --ignore-scripts` and runs `lint`, `format:check`, `typecheck`, `test`; `build.yml` runs on `push` to `main` only, builds `dist/`, zips it, and uploads artifact; `AGENTS.md` documents exact install/build/lint/test/load-unpacked commands.
  - **Verify:** YAML syntax valid and all referenced npm scripts exist in `package.json`.

**CP0 Manual Verification Checklist:**
1. Run `pnpm run build`.
2. Open `chrome://extensions`, enable Developer mode, click **Load unpacked**, select `dist/`.
3. Verify zero manifest/service-worker errors.
4. Click toolbar icon → Popup opens showing "Tidy Tabs" and "Advanced Settings" link.
5. Click "Advanced Settings" → Options page opens in a new tab.

---

## Checkpoint 1: Core State, Storage, Lifecycle & Base Domain Strategy

- [ ] **CP1.1** Implement shared data contracts, defaults, URL eligibility/normalization, and `tldts` PSL parser
  - **blockedBy:** `CP0.2`
  - **Owned files:** `src/shared/types.ts`, `src/shared/messages.ts`, `src/shared/url.ts`, `tests/unit/url.test.ts`
  - **Acceptance criteria:** Exact interfaces & `DEFAULT_SETTINGS` from `docs/data-contracts.md`; `isEligibleUrl()` accepts only `http:`/`https:` and rejects `chrome://`, `chrome-extension://`, `about:`, `devtools://`, `file://`, empty/invalid URLs; `parseTabUrl()` strips `?query` and `#hash` and uses `tldts` (`bbc.co.uk` → `domainWithoutSuffix: "bbc"`, `publicSuffix: "co.uk"`, `registrableDomain: "bbc.co.uk"`).
  - **Verify:** `pnpm run test -- tests/unit/url.test.ts`

- [ ] **CP1.2** Implement Base Domain (`domain`) grouping strategy
  - **blockedBy:** `CP1.1`
  - **Owned files:** `src/shared/strategies/domain.ts`, `tests/unit/domain-strategy.test.ts`
  - **Acceptance criteria:** Passes reference test case (`foo.example.de`, `qwe.example.de/foo/bar`, `example.de/foo/baz` → `domain:example.de` (3 tabs); `asd.com`, `asd.com/baz` → `domain:asd.com` (2 tabs)); supports `respectSubdomains: true | false`; separates `example.com` and `example.de` by full eTLD+1 key; respects `minTabsPerGroup`.
  - **Verify:** `pnpm run test -- tests/unit/domain-strategy.test.ts`

- [ ] **CP1.3** Implement `chrome.storage.local` repository and managed tab-group registry
  - **blockedBy:** `CP1.1` (can run in parallel with `CP1.2`)
  - **Owned files:** `src/background/storage.ts`, `src/background/managedGroups.ts`, `tests/unit/managed-groups.test.ts`
  - **Acceptance criteria:** Reads/writes `tt_settings` (with `DEFAULT_SETTINGS` merge & validation `minTabsPerGroup >= 2`) and `tt_managed_groups`; `reconcileManagedGroups(windowId, liveGroupIds)` prunes stale group IDs; `isManagedGroup(groupId)` returns `false` for all user-created groups.
  - **Verify:** `pnpm run test -- tests/unit/managed-groups.test.ts`

- [ ] **CP1.4** Implement grouping executor, per-window lock, lifecycle listeners, shortcuts, and message router
  - **blockedBy:** `CP1.2`, `CP1.3`
  - **Owned files:** `src/background/executor.ts`, `src/background/lifecycle.ts`, `src/background/router.ts`, `src/background/index.ts`, `tests/unit/lifecycle.test.ts`
  - **Acceptance criteria:** Per-window promise queue serializes mutations; enforces orthogonal `enabled` / `autoGrouping` / `strategy`; never modifies pinned tabs or tabs inside user-created groups; auto-groups on navigation when `enabled && autoGrouping` without reorganizing unrelated tabs; dissolves managed groups dropping below `minTabsPerGroup`; handles `chrome.commands.onCommand` (`group-tabs-now`, `toggle-auto-grouping`); handles `GET_SETTINGS`, `UPDATE_SETTINGS`, `GROUP_NOW`, `GET_WINDOW_SNAPSHOT`, `GET_SHORTCUTS`.
  - **Verify:** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build`

**CP1 Manual Verification Checklist:**
1. Reload unpacked `dist/` in Chrome.
2. Open 2 tabs on `https://example.com` and 2 tabs on `https://example.de` + 1 pinned tab + 1 user-created group `"Manual"` containing 2 `example.com` tabs.
3. Press `Alt+Shift+G` → verify two new groups (`Example.com`, `Example.de`) are created, pinned tab is untouched, and `"Manual"` group is completely untouched.
4. Close 1 tab in `Example.de` → verify the remaining tab is automatically ungrouped.
5. Press `Alt+Shift+A` → verify auto-grouping toggles without reorganizing existing tabs; open a new tab to `https://example.com/test` → verify it joins `Example.com`.

---

## Checkpoint 2: Subdirectory Strategy, Tokenized Naming, Colors & Popup UI

- [ ] **CP2.1** Implement bottom-up deepest-first Subdirectory (`subdirectory`) strategy
  - **blockedBy:** `CP1.1`
  - **Owned files:** `src/shared/strategies/subdirectory.ts`, `tests/unit/subdirectory-strategy.test.ts`
  - **Acceptance criteria:** Implements bottom-up deepest-first path tree partitioning stopping at depth 1 (non-root tabs never bubble into root); passes exact reference test case (`example.de` ungrouped, `/foo` + `/foo/bar` + `/foo/baz` → `Example • Foo`, `/qwe/faz` ungrouped, 2x `asd.com` → `Asd`, `/bar/baz` + `/bar/baz/123` → `Asd • Baz`) AND nested-path split test cases; supports `respectSubdomains`.
  - **Verify:** `pnpm run test -- tests/unit/subdirectory-strategy.test.ts`

- [ ] **CP2.2** Implement tokenized naming formatter (with TLD collision disambiguation) and Chrome 9-color engine
  - **blockedBy:** `CP1.1` (can run in parallel with `CP2.1`)
  - **Owned files:** `src/shared/naming.ts`, `src/shared/colors.ts`, `tests/unit/naming-and-colors.test.ts`
  - **Acceptance criteria:** Supports all 7 tokens (`{domain}`, `{tld}`, `{subdomain}`, `{pathSegment}`, `{category}`, `{count}`, `{sep}`); cleans up empty-adjacent `{sep}` cleanly; auto-appends `.{tld}` on same-window `{domain}` collision when template omits `{tld}`; `assignGroupColor` supports `deterministic` (FNV-1a mod 9), `round-robin`, and `fixed`.
  - **Verify:** `pnpm run test -- tests/unit/naming-and-colors.test.ts`

- [ ] **CP2.3** Wire Subdirectory strategy, naming formatter, and color engine into strategy dispatcher & executor
  - **blockedBy:** `CP1.4`, `CP2.1`, `CP2.2`
  - **Owned files:** `src/shared/strategies/index.ts`, `src/background/executor.ts`
  - **Acceptance criteria:** Executor delegates strategy execution to `src/shared/strategies/index.ts`, formats group titles with `src/shared/naming.ts` (including same-window TLD collision check), and assigns colors with `src/shared/colors.ts`.
  - **Verify:** `pnpm run test && pnpm run typecheck`

- [ ] **CP2.4** Build shared UI hooks and complete Extension Popup UI
  - **blockedBy:** `CP1.4` (can run in parallel with `CP2.1` and `CP2.2`)
  - **Owned files:** `src/ui/useSettings.ts`, `src/popup/App.tsx`, `src/popup/main.tsx`
  - **Acceptance criteria:** Compact (~340px) DaisyUI popup with Master Enabled/Disabled toggle, Auto-Grouping ON/OFF toggle (disabled when master off), Group Tabs Now button with feedback toast, active strategy + current window grouped tab summary, and Advanced Settings button (`chrome.runtime.openOptionsPage()`).
  - **Verify:** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build`

**CP2 Manual Verification Checklist:**
1. Reload `dist/` in Chrome.
2. Open the reference test URLs for Subdirectory strategy (`example.de`, `/foo`, `/foo/bar`, `/foo/baz`, `/qwe/faz`, 2x `asd.com`, `asd.com/bar/baz`, `asd.com/bar/baz/123`).
3. Open Popup → verify strategy shows Subdirectory, click **Group Tabs Now** → verify `Example • Foo` (3), `Asd` (2), `Asd • Baz` (2), and 2 ungrouped tabs.
4. Toggle Master Extension OFF in Popup → verify Auto-Grouping toggle & Group Tabs Now disable, and existing groups remain untouched.

---

## Checkpoint 3: Options Page Core, Domain Overrides & Currently Grouped Tabs

- [ ] **CP3.1** Implement 12 built-in starter categories, custom category helpers, and global Domain Override layer
  - **blockedBy:** `CP2.3`
  - **Owned files:** `src/shared/categories.ts`, `src/shared/strategies/index.ts`, `tests/unit/domain-overrides.test.ts`
  - **Acceptance criteria:** Exports canonical 12 `BUILTIN_CATEGORIES`; custom category ID slugifier (`custom-<slug>`) & cascade delete helper; global `domainOverridesEnabled` evaluated BEFORE active strategy with longest-match domain/subdomain rule precedence.
  - **Verify:** `pnpm run test -- tests/unit/domain-overrides.test.ts`

- [ ] **CP3.2** Add managed-group management actions to background router (`RENAME`, `RECOLOR`, `UNGROUP_TAB`, `DISSOLVE`, `FOCUS_TAB`)
  - **blockedBy:** `CP1.4` (can run in parallel with `CP3.1`)
  - **Owned files:** `src/background/router.ts`, `tests/unit/router-actions.test.ts`
  - **Acceptance criteria:** All 5 actions work for Tidy Tabs-managed groups and return `{ ok: false, error: { code: 'GROUP_NOT_MANAGED' } }` for user-created groups; `UNGROUP_TAB` triggers auto-dissolve if the managed group drops below `minTabsPerGroup`.
  - **Verify:** `pnpm run test -- tests/unit/router-actions.test.ts`

- [ ] **CP3.3** Build Options Page shell + Strategy & Parameters + Naming Templates (with live preview) sections
  - **blockedBy:** `CP2.2`, `CP2.4` (can run in parallel with `CP3.1`, `CP3.2`)
  - **Owned files:** `src/options/App.tsx`, `src/options/sections/StrategySection.tsx`, `src/options/sections/NamingTemplatesSection.tsx`
  - **Acceptance criteria:** Strategy cards, `minTabsPerGroup` input (`>= 2`), `respectSubdomains` toggle, color mode selector (`deterministic`, `round-robin`, `fixed` swatch); per-strategy template inputs with clickable token chips, separator input, real-time live preview, and reset-to-default buttons.
  - **Verify:** `pnpm run typecheck && pnpm run build`

- [ ] **CP3.4** Build Categories by Domain (Override Rules + Custom Categories) & Currently Grouped Tabs live view sections
  - **blockedBy:** `CP3.1`, `CP3.2`, `CP3.3`
  - **Owned files:** `src/options/sections/DomainRulesSection.tsx`, `src/options/sections/GroupedTabsSection.tsx`
  - **Acceptance criteria:** `DomainRulesSection` exposes global ON/OFF toggle, domain rule CRUD table, and custom category manager (built-in non-deletable); `GroupedTabsSection` displays live window groups with rename/recolor/ungroup/dissolve/focus on Tidy Tabs groups and read-only view + `"User group"` badge on user-created groups.
  - **Verify:** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build`

**CP3 Manual Verification Checklist:**
1. Open Advanced Settings from Popup.
2. Edit Subdirectory template to `"{domain} / {pathSegment} ({count})"` → verify live preview updates immediately and existing open tabs are NOT reorganized until clicking Group Tabs Now.
3. Add domain rules `github.com -> Development` and `gitlab.com -> Development`, open one tab on each, trigger Group Tabs Now while on Base Domain strategy → verify global override groups them under `Development`.
4. Open **Currently Grouped Tabs** → rename and recolor a Tidy Tabs group, dissolve another, and verify a user-created group displays the `"User group"` badge with no edit/dissolve buttons.

---

## Checkpoint 4: Site Category Strategy, Metadata Extraction & Optional Permission

- [ ] **CP4.1** Implement optional-permission `<meta>` / OpenGraph / JSON-LD extractor in background
  - **blockedBy:** `CP1.4`
  - **Owned files:** `src/background/metadata.ts`, `tests/unit/metadata.test.ts`
  - **Acceptance criteria:** Checks `chrome.permissions.contains({ origins: ['<all_urls>'] })` before calling `chrome.scripting.executeScript`; extracts `<title>`, `<meta name="description">`, `<meta name="keywords">`, `og:type`, `og:site_name`, and JSON-LD `@type` with a 1500ms per-tab timeout; returns `null` cleanly if permission is ungranted or page is unscriptable.
  - **Verify:** `pnpm run test -- tests/unit/metadata.test.ts`

- [ ] **CP4.2** Implement Site Category (`category`) strategy and deterministic metadata/keyword classifier
  - **blockedBy:** `CP3.1` (can run in parallel with `CP4.1`)
  - **Owned files:** `src/shared/strategies/category.ts`, `src/shared/categories.ts`, `tests/unit/category-strategy.test.ts`
  - **Acceptance criteria:** Implements strict 4-step fallback chain (1. domain rules → 2. metadata/keyword classifier → 3. optional AI callback → 4. `null` ungrouped); applies `minTabsPerGroup` per category; localizes built-in category labels via passed resolver.
  - **Verify:** `pnpm run test -- tests/unit/category-strategy.test.ts`

- [ ] **CP4.3** Wire Site Category strategy + optional `<all_urls>` permission banner into executor, router, and `StrategySection`
  - **blockedBy:** `CP4.1`, `CP4.2`, `CP3.3`
  - **Owned files:** `src/background/executor.ts`, `src/background/router.ts`, `src/options/sections/StrategySection.tsx`
  - **Acceptance criteria:** `CHECK_HOST_PERMISSION` returns current `<all_urls>` grant state; `StrategySection` shows an inline permission banner with a `"Grant page metadata access"` button (`chrome.permissions.request`) when `category` is selected and permission is missing; executor runs metadata extraction when granted and skips gracefully when ungranted.
  - **Verify:** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build`

**CP4 Manual Verification Checklist:**
1. Select **Site Category** in Options → verify permission banner appears if `<all_urls>` is not yet granted.
2. Trigger Group Tabs Now *before* granting → verify domain overrides still work and zero errors occur.
3. Click **Grant page metadata access** and approve Chrome prompt → open 2 news/dev/shopping sites without domain rules → trigger Group Tabs Now → verify tabs group by extracted category and unmatched tabs stay ungrouped.

---

## Checkpoint 5: Local AI Provider, Model Download & AI Cache UI

- [ ] **CP5.1** Implement `CategoryAiProvider` interface and `ChromeBuiltinAiProvider` (`LanguageModel` API)
  - **blockedBy:** `CP1.1`
  - **Owned files:** `src/background/ai/provider.ts`, `src/background/ai/chromeBuiltin.ts`, `tests/unit/chrome-builtin-ai.test.ts`
  - **Acceptance criteria:** Feature-detects `globalThis.LanguageModel` (with fallback check for `globalThis.ai?.languageModel`); maps availability (`available | downloadable | downloading | unavailable` with human-readable reason); supports `ensureModelReady(onProgress, signal)` with `AbortController` cancellation; validates returned category ID against allowed list (hallucinations → `null`).
  - **Verify:** `pnpm run test -- tests/unit/chrome-builtin-ai.test.ts`

- [ ] **CP5.2** Implement `eTLD+1` AI classification cache over `chrome.storage.local`
  - **blockedBy:** `CP1.3` (can run in parallel with `CP5.1`)
  - **Owned files:** `src/background/ai/cache.ts`, `tests/unit/ai-cache.test.ts`
  - **Acceptance criteria:** Persists `tt_ai_cache` keyed by lowercase `registrableDomain`; supports `get`, `set`, `override` (`source: 'user-override'`), `delete`, `list`, and `clear`; never invokes AI when a cache entry exists.
  - **Verify:** `pnpm run test -- tests/unit/ai-cache.test.ts`

- [ ] **CP5.3** Wire Local AI + cache into executor, router, and build `LocalAiSection` UI
  - **blockedBy:** `CP4.3`, `CP5.1`, `CP5.2`
  - **Owned files:** `src/background/executor.ts`, `src/background/router.ts`, `src/options/sections/LocalAiSection.tsx`, `src/options/App.tsx`
  - **Acceptance criteria:** `ai.enabled` defaults to `false`; router handles `GET_AI_STATUS`, `ENABLE_AI_AND_DOWNLOAD`, `CANCEL_AI_DOWNLOAD`, `GET_AI_CACHE`, `UPDATE_AI_CACHE_ENTRY`, `DELETE_AI_CACHE_ENTRY`, `CLEAR_AI_CACHE`; `LocalAiSection` disables toggle with clear explanation when unavailable, shows live download progress + Cancel button when downloading, and renders searchable AI cache table with inline category override, row delete, and Clear All Cache confirmation.
  - **Verify:** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build`

**CP5 Manual Verification Checklist:**
1. Open Options → **Local AI**: verify toggle is OFF by default.
2. On an ineligible Chrome profile: verify toggle is disabled and clear eligibility explanation is displayed.
3. On an eligible Chrome profile: toggle ON → verify download progress bar appears (test Cancel mid-download if downloadable), then enable and group unclassified tabs under Site Category → verify entries populate in AI Cache table, override one domain's category, and verify subsequent grouping honors the override without re-running inference.

---

## Checkpoint 6: i18n (8 Locales), DaisyUI Themes, Shortcuts, Docs & Playwright Screenshots

- [ ] **CP6.1** Implement i18n runtime helper (`en-US` fallback) and all 8 locale catalogs (`en-US`, `en-GB`, `de`, `fr`, `tr`, `it`, `es`, `pt`)
  - **blockedBy:** `CP3.4`, `CP5.3`
  - **Owned files:** `src/shared/i18n/index.ts`, `src/shared/i18n/locales/en-US.json`, `src/shared/i18n/locales/en-GB.json`, `src/shared/i18n/locales/de.json`, `src/shared/i18n/locales/fr.json`, `src/shared/i18n/locales/tr.json`, `src/shared/i18n/locales/it.json`, `src/shared/i18n/locales/es.json`, `src/shared/i18n/locales/pt.json`, `src/ui/useI18n.ts`, `tests/unit/i18n.test.ts`
  - **Acceptance criteria:** `resolveLocale()` matches exact locale → base language → `en-US` fallback; `tests/unit/i18n.test.ts` asserts 100% key parity across all 8 JSON catalogs including all 12 `categories.<id>` keys; zero hardcoded English strings remain in Popup/Options/category group titles.
  - **Verify:** `pnpm run test -- tests/unit/i18n.test.ts`

- [ ] **CP6.2** Implement DaisyUI theme resolver (`system`, `light`, `dark`, `playful` → `cupcake`) and `PreferencesSection` (Theme, Language, Shortcuts)
  - **blockedBy:** `CP3.3` (can run in parallel with `CP6.1`)
  - **Owned files:** `src/ui/theme.ts`, `src/options/sections/PreferencesSection.tsx`, `src/popup/App.tsx`, `src/options/App.tsx`, `tests/unit/theme.test.ts`
  - **Acceptance criteria:** Sets `data-theme` on `<html>` in both Popup and Options; reacts live to `prefers-color-scheme` when `theme === 'system'`; `PreferencesSection` exposes Theme selector, Language selector, live `chrome.commands` bindings, and `"Configure in Chrome"` button opening `chrome://extensions/shortcuts`.
  - **Verify:** `pnpm run test -- tests/unit/theme.test.ts`

- [ ] **CP6.3** Implement Playwright E2E extension tests, automated README screenshot script, and final human-facing `README.md`
  - **blockedBy:** `CP6.1`, `CP6.2`
  - **Owned files:** `scripts/capture-screenshots.ts`, `tests/e2e/extension.spec.ts`, `docs/screenshots/.gitkeep`, `README.md`
  - **Acceptance criteria:** Playwright loads built `dist/` in Chromium (`--headless=new`), verifies popup & options rendering and grouping behavior, and `pnpm run screenshots` captures `docs/screenshots/popup.png`, `options-strategy.png`, `options-grouped-tabs.png`, and `options-themes-playful.png`; `README.md` is concise, human-friendly, embeds screenshots, and links to `docs/architecture.md`, `docs/data-contracts.md`, `docs/dependencies.md`, and `docs/checkpoints.md`.
  - **Verify:** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build && pnpm run screenshots`

**CP6 Manual Verification Checklist:**
1. Reload `dist/` in Chrome.
2. Switch language in Options to `de`, `tr`, and `en-GB` → verify Popup, Options, and newly created Site Category tab group titles update immediately.
3. Switch theme across `System`, `Light`, `Dark`, and `Playful` → verify both Popup and Options update live (`Playful` renders DaisyUI `cupcake`).
4. Click **Configure in Chrome** in Shortcuts → verify `chrome://extensions/shortcuts` opens.
5. Run `pnpm run screenshots` and inspect generated PNGs in `docs/screenshots/` and rendered `README.md`.
