# Design

## Context

Tidy Tabs is a greenfield Chrome Manifest V3 extension that will be implemented by multiple small coding agents running in parallel. Every architectural choice below prioritizes determinism, zero hidden coupling, minimal vetted dependencies, and clean module boundaries so agents can execute concurrently from the specs in `openspec/changes/v1-tidy-tabs/specs/` and contracts in `docs/data-contracts.md`.

## Goals / Non-Goals

**Goals:**
- Produce a loadable unpacked Chrome extension at every checkpoint (CP0–CP6).
- Keep all pure grouping, URL parsing, naming, coloring, and i18n logic in Chrome-API-free modules under `src/shared/` for fast, deterministic Vitest unit tests.
- Strictly enforce supply-chain security (`ignore-scripts=true`, minimal vetted dependency allowlist in `docs/dependencies.md`).
- Guarantee user-created Chrome tab groups are never modified, renamed, merged, or dissolved.
- Keep all data 100% local in `chrome.storage.local`.

**Non-Goals:**
- Cloud sync, remote telemetry, or third-party remote AI APIs in v1.
- Firefox / Safari cross-browser shims.
- Third-party MV3 Vite plugins (`@crxjs/vite-plugin`, `vite-plugin-web-extension`).

## Decisions

### 1. Plain Vite Multi-Entry MV3 Build
- **Decision:** Configure `vite.config.ts` with Rollup multi-entry inputs (`src/popup/index.html`, `src/options/index.html`, `src/background/index.ts`) and static `public/manifest.json` + `public/icons/`.
- **Rationale:** Zero extra MV3 plugin dependencies, avoids Vite major-version incompatibilities, outputs a clean `dist/` directory ready for `chrome://extensions` → Load unpacked.

### 2. Bottom-Up Deepest-First Tree Partitioning for `subdirectory` Strategy
- **Decision:** For each domain key (`eTLD+1` or full hostname when `respectSubdomains: true`), build a path-segment trie of eligible tabs. Traverse post-order (deepest nodes first):
  - At each non-root node, collect its direct tabs plus any unassigned tabs bubbled up from child nodes.
  - If the count is `>= minTabsPerGroup`, form a group keyed by that node's full path and named using its deepest segment (`node.segment`). Do **not** bubble those tabs upward.
  - Otherwise, bubble the node's tabs up to its parent node.
  - At the root (domain) node, collect direct root tabs plus any bubbled-up tabs. If count `>= minTabsPerGroup`, form a root domain group (no `pathSegment`). Wait — verify against the reference test case!
  - **Reference Test Case Check:**
    - `example.de` (1 root tab), `example.de/foo` + `/foo/bar` + `/foo/baz` (3 tabs), `example.de/qwe/faz` (1 tab).
    - If `/qwe/faz` bubbled up to root `example.de`, root would have `example.de` + `example.de/qwe/faz` = 2 tabs and form `Example`!
    - **Crucial refinement:** Look at the reference test case in the product spec:
      - `https://example.de` → *(ungrouped — 1 root tab < 2)*
      - `https://example.de/qwe/faz` → *(ungrouped — 1 tab < 2)*
      - `https://asd.com`, `https://asd.com` → **`Asd`** (2 root tabs)
    - Therefore: **bubbling stops at depth 1 (first path segment) and NEVER bubbles non-root path tabs into the root bucket!** Root tabs (path segments length === 0) ONLY group with other root tabs (`>= minTabsPerGroup`). Non-root tabs bubble upward through path segments (`depth >= 1`) and stop at depth 1; if a depth-1 subtree still has `< minTabsPerGroup` unassigned tabs, those tabs stay **ungrouped**.
    - Let's verify every row of the reference test case with this rule:
      1. `example.de` (depth 0, 1 tab) → `< 2` → ungrouped. Matches!
      2. `example.de/foo` (depth 1), `/foo/bar` (depth 2), `/foo/baz` (depth 2): `/bar` (1) bubbles to `/foo`; `/baz` (1) bubbles to `/foo`; `/foo` now has 3 tabs `>= 2` → forms **`Example • Foo`** (deepest segment `foo`). Matches!
      3. `example.de/qwe/faz` (depth 2, 1 tab) bubbles to `/qwe` (depth 1, 1 tab) → `< 2` and does NOT bubble to root → ungrouped. Matches!
      4. `asd.com`, `asd.com` (depth 0, 2 tabs) → `>= 2` → forms **`Asd`**. Matches!
      5. `asd.com/bar/baz` (depth 2), `asd.com/bar/baz/123` (depth 3): `/123` (1) bubbles to `/baz`; `/baz` now has 2 tabs `>= 2` → forms **`Asd • Baz`** (deepest segment `baz`). Matches!
- **Rationale:** This rule is 100% deterministic, satisfies every reference test case, and handles arbitrarily deep nested paths cleanly.

### 3. Enterprise-Compatible Permissions (`host_permissions` without `tabs` or `scripting`)
- **Decision:** Declare `"permissions": ["tabGroups", "storage"]` and `"host_permissions": ["http://*/*", "https://*/*"]`, omitting `"tabs"` and `"scripting"`.
- **Rationale:** Chrome Enterprise `ExtensionSettings` policies frequently block `"tabs"` and `"scripting"` by default while allowing host permissions (and enforcing `runtime_blocked_hosts` automatically). In Chrome MV3, `host_permissions` still populates `tab.url` and `tab.title` on `chrome.tabs.query()` for non-blocked `http:`/`https:` tabs, enabling all grouping strategies without script injection.
- **Trade-off & Future Path:** Broad `host_permissions` triggers a wider install warning for public Chrome Web Store users than `"tabs"`, and omitting `"scripting"` limits Site Category metadata to `tab.url` + `tab.title` (no DOM `<meta>`/OG/JSON-LD scraping). If an enterprise allowlist exception is added later (or for a public CWS release), we can revisit switching to `"tabs"` + optional `"scripting"`/`<all_urls>`.

### 4. Managed Group Tracking & Per-Window Serialization
- **Decision:** Persist `tt_managed_groups` in `chrome.storage.local` keyed by `String(groupId)`. Reconcile against `chrome.tabGroups.query({ windowId })` before every grouping operation. Serialize all mutations per `windowId` via an in-memory promise queue.
- **Rationale:** Survives MV3 service worker restarts, prevents race conditions during multi-tab restore/navigation bursts, and guarantees user-created groups are never mutated.

### 5. Local AI Provider Abstraction & `eTLD+1` Caching
- **Decision:** Define `CategoryAiProvider` in `src/background/ai/provider.ts` with `getAvailability()`, `ensureModelReady(onProgress, signal)`, and `classify(input)`. Implement `ChromeBuiltinAiProvider` using Chrome's `LanguageModel` API. Cache results in `tt_ai_cache` keyed by lowercase `eTLD+1`.
- **Rationale:** Avoids repeated local inference across pages on the same site, aligns with domain override rules, and keeps the door open for future BYO providers without changing callers.

### 6. Theme & Locale Defaults
- **Decision:** DaisyUI themes map as `light → "light"`, `dark → "dark"`, `playful → "cupcake"`, `system → prefers-color-scheme ("dark" | "light")`. Locales support 8 languages (`en-US`, `en-GB`, `de`, `fr`, `tr`, `it`, `es`, `pt`) with `en-US` as fallback.
- **Rationale:** Uses built-in DaisyUI v5 themes with zero custom theme CSS maintenance and zero third-party i18n runtime dependencies.

## Risks / Trade-offs

- **Chrome Built-in AI API evolution:** Chrome's `LanguageModel` API has moved from `window.ai.languageModel` to global `LanguageModel` in recent Chrome milestones. **Mitigation:** Feature-detect `globalThis.LanguageModel` (with fallback check for `globalThis.ai?.languageModel`) inside `ChromeBuiltinAiProvider` only, and treat missing APIs cleanly as `{ state: 'unavailable', reason: ... }`.
- **Service worker idle termination during model download:** Large model downloads may pause if the service worker goes idle while Options is closed. **Mitigation:** Run download initiation from the Options page / keep a port or active request alive while Options displays progress, and re-check `availability()` on Options open.
- **Playwright headless vs. headed for MV3 extensions:** Chrome extensions require `--headless=new` (or headed Chromium) with `--load-extension=dist`. **Mitigation:** Document and configure Playwright's persistent context with `channel: 'chromium'` and `--headless=new` in `scripts/capture-screenshots.ts` and `tests/e2e/`.
