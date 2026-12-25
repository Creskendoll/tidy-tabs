# Tidy Tabs — Architecture

## 1. High-Level Overview

Tidy Tabs is a 100% local Chrome/Chromium Manifest V3 extension organized around three strict boundaries:

1. **Pure Domain Layer (`src/shared/`)** — Framework-free, Chrome-API-free TypeScript modules for URL normalization, PSL domain parsing, grouping strategies, tokenized naming, color assignment, i18n formatting, and data contracts. Fully unit-tested in Node via Vitest without browser mocks.
2. **Background Service Worker (`src/background/`)** — MV3 event-driven orchestrator owning Chrome tab/group mutations, `chrome.storage.local` persistence, managed-group tracking, `chrome.commands` handlers, metadata extraction orchestration, local AI provider execution, and the runtime message router.
3. **UI Surfaces (`src/popup/`, `src/options/`)** — React + DaisyUI views that never mutate Chrome tab groups directly except via typed messages to the background service worker (or direct reads of `chrome.storage.local` + reactive `chrome.storage.onChanged` updates).

```mermaid
flowchart LR
  subgraph UI["UI Surfaces (React + DaisyUI)"]
    Popup["Popup (src/popup/)"]
    Options["Options Page (src/options/)"]
  end

  subgraph BG["Background Service Worker (src/background/)"]
    Router["Message Router"]
    Lifecycle["Tab/Group Lifecycle Listeners"]
    Engine["Grouping Executor"]
    Storage["Storage Repository"]
    Meta["Tab Signal Extractor (URL & title)"]
    AI["Local AI Provider (LanguageModel)"]
  end

  subgraph Shared["Pure Domain Layer (src/shared/)"]
    Contracts["types.ts & contracts.ts"]
    Strategies["domain / subdirectory / category"]
    Naming["Tokenized Naming & Color"]
    I18n["i18n Catalogs (8 locales)"]
  end

  Popup <-->|"chrome.runtime.sendMessage"| Router
  Options <-->|"chrome.runtime.sendMessage"| Router
  Router --> Engine
  Router --> Storage
  Router --> AI
  Lifecycle --> Engine
  Engine --> Strategies
  Engine --> Naming
  Engine --> Meta
  Engine --> AI
  Engine --> Storage
```

## 2. Repository & Module Layout

Every module path below has a clear single owner so parallel agents can work concurrently without merge conflicts:

```text
tidy-tabs/
├── .github/workflows/
│   ├── verify.yml                 # PR & push: lint, format, typecheck, test
│   └── build.yml                  # main only: build & upload unpacked zip artifact
├── docs/                          # Internal technical docs (agent-facing)
│   ├── architecture.md
│   ├── data-contracts.md
│   ├── dependencies.md
│   └── checkpoints.md
├── openspec/                      # OpenSpec specifications & active change
│   ├── config.yaml
│   ├── specs/
│   └── changes/v1-tidy-tabs/
├── public/
│   ├── manifest.json              # Chrome MV3 manifest
│   └── icons/                     # 16, 32, 48, 128 PNG extension icons
├── scripts/
│   ├── capture-screenshots.ts     # Playwright script generating docs/screenshots/*.png
│   └── build-manifest.ts          # Optional build-time manifest validation (no deps)
├── src/
│   ├── shared/
│   │   ├── types.ts               # All shared domain types & defaults
│   │   ├── messages.ts            # Typed BackgroundRequest / BackgroundResponse union
│   │   ├── url.ts                 # URL eligibility, normalization, PSL eTLD+1 via tldts
│   │   ├── strategies/
│   │   │   ├── domain.ts          # Base Domain strategy
│   │   │   ├── subdirectory.ts    # Bottom-up deepest-first Subdirectory strategy
│   │   │   ├── category.ts        # Site Category resolver & override merge
│   │   │   └── index.ts           # Strategy dispatcher + global domain override layer
│   │   ├── naming.ts              # Tokenized template parser, formatter, TLD collision logic
│   │   ├── colors.ts              # Chrome 9-color assignment (hash, round-robin, fixed)
│   │   ├── categories.ts          # 12 built-in starter categories & keyword/meta heuristics
│   │   └── i18n/
│   │       ├── index.ts           # Locale detection, fallback (en-US), translator t()
│   │       └── locales/           # en-US.json, en-GB.json, de.json, fr.json, tr.json, it.json, es.json, pt.json
│   ├── background/
│   │   ├── index.ts               # Service worker entry: registers listeners once
│   │   ├── storage.ts             # chrome.storage.local typed read/write & schema migration
│   │   ├── managedGroups.ts       # Managed tab-group registry & reconciliation
│   │   ├── executor.ts            # Applies computed GroupPlan to chrome.tabs / chrome.tabGroups
│   │   ├── lifecycle.ts           # tabs.onUpdated, tabs.onRemoved, tabGroups.onRemoved, commands
│   │   ├── metadata.ts            # Tab URL/title signal extraction (no chrome.scripting)
│   │   ├── ai/
│   │   │   ├── provider.ts        # CategoryAiProvider interface (future BYO extensibility)
│   │   │   ├── chromeBuiltin.ts   # Chrome Built-in AI (LanguageModel) implementation
│   │   │   └── cache.ts           # eTLD+1 AI classification cache over chrome.storage.local
│   │   └── router.ts              # chrome.runtime.onMessage handler
│   ├── ui/                        # Shared React primitives & hooks for Popup + Options
│   │   ├── theme.ts               # DaisyUI theme resolver (system -> light/dark, playful -> cupcake)
│   │   ├── useSettings.ts         # Reactive settings hook backed by background/storage
│   │   ├── useI18n.ts             # Reactive translation hook
│   │   └── styles.css             # Tailwind CSS v4 + DaisyUI v5 entry
│   ├── popup/
│   │   ├── index.html
│   │   ├── main.tsx
│   │   └── App.tsx
│   └── options/
│       ├── index.html
│       ├── main.tsx
│       ├── App.tsx
│       └── sections/
│           ├── StrategySection.tsx
│           ├── NamingTemplatesSection.tsx
│           ├── DomainRulesSection.tsx
│           ├── GroupedTabsSection.tsx
│           ├── LocalAiSection.tsx
│           └── PreferencesSection.tsx  # Theme, Language, Shortcuts
└── tests/
    ├── unit/                      # Vitest unit tests mirroring src/shared/ & src/background/
    └── e2e/                       # Playwright Chromium extension tests
```

## 3. Plain Vite Multi-Entry MV3 Build

We use **Plain Vite** (`vite.config.ts`) with Rollup multi-entry inputs — **zero third-party MV3 Vite plugins** (`@crxjs/vite-plugin` is intentionally excluded to avoid Vite version lock-in and unnecessary transitive dependencies):

- **HTML entries:**
  - `src/popup/index.html` → `dist/popup/index.html`
  - `src/options/index.html` → `dist/options/index.html`
- **Script entries:**
  - `src/background/index.ts` → `dist/background.js` (ES module, `"type": "module"` in `manifest.json`)
- **Static assets (`public/`):**
  - `public/manifest.json` → `dist/manifest.json`
  - `public/icons/*.png` → `dist/icons/*.png`
- **Bundle invariant:** `dist/` is directly loadable via `chrome://extensions` → **Load unpacked** with zero post-processing.

## 4. Chrome Manifest V3 Permissions & Commands

```json
{
  "manifest_version": 3,
  "name": "Tidy Tabs",
  "version": "0.1.0",
  "description": "Automatically or manually organize browser tabs into clean Chrome Tab Groups.",
  "permissions": ["tabGroups", "storage"],
  "host_permissions": ["http://*/*", "https://*/*"],
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "action": {
    "default_popup": "src/popup/index.html",
    "default_title": "Tidy Tabs"
  },
  "options_page": "src/options/index.html",
  "commands": {
    "group-tabs-now": {
      "suggested_key": { "default": "Alt+Shift+G" },
      "description": "Group tabs in the current window now"
    },
    "toggle-auto-grouping": {
      "suggested_key": { "default": "Alt+Shift+A" },
      "description": "Toggle automatic tab grouping"
    }
  }
}
```

### Permission Rationale
- `tabGroups`: Query, rename, recolor, and listen to Chrome tab groups.
- `storage`: Persist settings, managed group IDs, domain rules, and local AI cache in `chrome.storage.local`.
- `host_permissions: ["http://*/*", "https://*/*"]`: Grants read access to `tab.url` and `tab.title` on `http:`/`https:` tabs via `chrome.tabs.query()` while respecting Chrome Enterprise `runtime_blocked_hosts` and avoiding `"tabs"` and `"scripting"` (which are commonly blocked by enterprise `ExtensionSettings` policies).
- **Trade-off / Future Note:** On the public Chrome Web Store, broad `host_permissions` displays a broader install prompt than `"tabs"`, and omitting `"scripting"` means Site Category classifies from `tab.url` + `tab.title` rather than scraping `<meta>`/OG/JSON-LD DOM tags. If an enterprise exception is added in the future (or for a public CWS build), we can switch back to `"tabs"` + optional `"scripting"`/`<all_urls>` for richer DOM metadata extraction.

## 5. MV3 Service Worker Persistence Invariants

Because MV3 service workers terminate after ~30 seconds of idle time:
- **Never store authoritative state only in module-level memory.**
- Managed group tracking (`managedGroups` map) is persisted in `chrome.storage.local` and reconciled on service worker startup / before every grouping pass against `chrome.tabGroups.query({ windowId })`.
- All Chrome event listeners (`tabs.onUpdated`, `tabs.onRemoved`, `tabGroups.onRemoved`, `commands.onCommand`, `runtime.onMessage`) MUST be registered synchronously at top-level evaluation of `src/background/index.ts`.
- Grouping operations on the same `windowId` MUST be serialized through a per-window in-memory promise queue (`windowLocks.get(windowId)`) to prevent concurrent `tabs.onUpdated` events from creating duplicate groups for the same group key.
