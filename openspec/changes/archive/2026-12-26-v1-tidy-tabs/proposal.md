# Proposal

## Why

Browser users routinely accumulate dozens of unstructured tabs across work, research, and personal browsing. Chrome's native Tab Groups are powerful but tedious to maintain manually. **Tidy Tabs** solves this by providing a 100% local, privacy-preserving Chrome Manifest V3 extension that automatically or manually organizes tabs within each browser window using deterministic strategies (Subdirectory, Base Domain, or Site Category with optional local Chrome Built-in AI).

## What Changes

Introduce the complete v1 **Tidy Tabs** Chrome Manifest V3 extension, delivered across 7 manually verifiable checkpoints (CP0–CP6):

- **Foundation & CI:** pnpm with `ignore-scripts=true`, vetted minimal dependencies, Plain Vite multi-entry MV3 build, Oxlint + Oxfmt, Vitest, GitHub Actions verification & main-branch build workflows, and Playwright screenshot automation.
- **Orthogonal State & Lifecycle Engine:** Independent Master Enabled/Disabled toggle, Auto-Grouping ON/OFF toggle, and Active Grouping Strategy (`subdirectory | domain | category`), window-scoped grouping, pinned/internal URL exclusion, URL query/fragment normalization, no-surprise-reorganization invariant, managed-group tracking (user-created groups are never modified), auto-dissolve below threshold, and `chrome.commands` keyboard shortcuts (`Alt+Shift+G`, `Alt+Shift+A`).
- **Three Grouping Strategies + Global Domain Overrides:**
  - `domain`: Public Suffix List (`tldts`) eTLD+1 grouping with subdomain toggle and automatic same-window TLD collision disambiguation.
  - `subdirectory`: Bottom-up deepest-first common path segment grouping with per-group threshold.
  - `category`: 12 built-in localized starter categories + custom categories, strict 4-step fallback chain (Domain Overrides → Tab URL/title keyword classifier → Local Chrome Built-in AI → Ungrouped).
  - Global `Categories by Domain` toggle that overrides all strategies first when enabled.
- **Tokenized Naming & Color Assignment:** Fully tokenized naming templates (`{domain}`, `{tld}`, `{subdomain}`, `{pathSegment}`, `{category}`, `{count}`, `{sep}`) with live preview and Chrome's 9 tab group colors (Deterministic hash, Round-robin, Fixed).
- **Local AI & Cache:** Disabled by default, built behind a clean `CategoryAiProvider` interface on Chrome Built-in AI (`LanguageModel`), with eligibility checks, opt-in model download progress/cancellation, and `eTLD+1` local cache CRUD UI.
- **Popup, Options Page, i18n & Themes:** Quick-control Popup, full Advanced Settings Options page (including interactive Currently Grouped Tabs view with read-only badges for user groups), 8 locales (`en-US`, `en-GB`, `de`, `fr`, `tr`, `it`, `es`, `pt`) with `en-US` fallback, and DaisyUI themes (`system`, `light`, `dark`, `playful` → `cupcake`).

### Explicit Non-Goals (v1)
- No cloud sync, backend server, telemetry, or external network requests — all data stays strictly in `chrome.storage.local`.
- No remote/BYO AI providers in v1 (the `CategoryAiProvider` interface is designed for future extensibility).
- Chrome / Chromium Manifest V3 only (no Firefox or Safari shims).

## Capabilities

### New Capabilities
- `extension-foundation`: Repo scaffolding, pnpm supply-chain security, Plain Vite MV3 multi-entry build, Oxlint/Oxfmt, Vitest, GitHub Actions CI, and Playwright README screenshot automation.
- `state-and-lifecycle`: Orthogonal extension state model, `chrome.storage.local` persistence, tab/group lifecycle listeners, sacred user-created groups, auto-dissolve, and `chrome.commands` keyboard shortcuts.
- `grouping-domain`: Base Domain (`domain`) strategy using PSL eTLD+1 parsing, subdomain toggle, and same-window TLD collision disambiguation.
- `grouping-subdirectory`: Last Common Subdirectory or Domain (`subdirectory`) strategy using bottom-up deepest-first path tree partitioning.
- `grouping-category`: Site Category (`category`) strategy, 12 built-in + custom categories, global Categories by Domain overrides, and deterministic tab URL/title signal extraction.
- `naming-and-colors`: Tokenized group name template formatter with empty-separator cleanup, live preview, and Chrome 9-color assignment modes.
- `local-ai`: Chrome Built-in AI (`LanguageModel`) behind `CategoryAiProvider`, eligibility detection, opt-in model download with progress/cancellation, and `eTLD+1` cache management.
- `popup-and-options-ui`: Extension Popup quick controls and Options Page Advanced Settings sections, including interactive Currently Grouped Tabs management.
- `i18n-and-themes`: 8-locale i18n system with `en-US` fallback, localized built-in categories, and DaisyUI theme mapping (`system`, `light`, `dark`, `playful`).

### Modified Capabilities
<!-- None — greenfield extension -->

## Impact

- New source tree under `src/`, `public/`, `scripts/`, `tests/`, `docs/`, and `.github/workflows/`.
- Chrome MV3 permissions: `tabGroups`, `storage`, and `host_permissions` (`http://*/*`, `https://*/*`); omits `tabs` and `scripting` for enterprise-policy compatibility (trade-off documented in `design.md`).
- Vetted npm dependencies documented in `docs/dependencies.md` with `ignore-scripts=true` enforced.
