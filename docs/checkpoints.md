# Tidy Tabs — Checkpoint Plan & Parallel Execution DAG

Every checkpoint (CP0–CP6) produces a **working, manually installable Chrome extension** (`chrome://extensions` → **Load unpacked** → select `dist/`).

## 1. Checkpoint Dependency Graph

```mermaid
flowchart TD
  CP0["CP0: Foundation, Security, CI & Loadable Shell"]
  CP1["CP1: Core State, Storage, Lifecycle & Base Domain Strategy"]
  CP2["CP2: Popup UI, Subdirectory Strategy, Naming Templates & Colors"]
  CP3["CP3: Options Page Core, Domain Overrides & Currently Grouped Tabs"]
  CP4["CP4: Site Category Strategy, Metadata Extraction & Optional Permission"]
  CP5["CP5: Local AI Provider, Model Download & AI Cache UI"]
  CP6["CP6: i18n (8 Locales), DaisyUI Themes, Shortcuts, Docs & Playwright Screenshots"]

  CP0 --> CP1
  CP1 --> CP2
  CP2 --> CP3
  CP3 --> CP4
  CP4 --> CP5
  CP3 --> CP6
  CP5 --> CP6
```

> Note: Within **each** checkpoint, tasks are partitioned by exclusive file ownership so 2–4 small coding agents can run in parallel without merge conflicts. See `openspec/changes/v1-tidy-tabs/tasks.md` for task-level `blockedBy` links and exact owned paths.

## 2. Parallelism & File Ownership Matrix

| Checkpoint | Parallelizable Tracks | Exclusive Ownership |
|---|---|---|
| **CP0** | Track A: Tooling & Vite build<br>Track B: CI workflows & Docs skeleton | A: `package.json`, `.npmrc`, `vite.config.ts`, `tsconfig.json`, `public/`, `src/` shell<br>B: `.github/workflows/verify.yml`, `.github/workflows/build.yml` |
| **CP1** | Track A: Shared types, URL/PSL, Domain strategy<br>Track B: Storage repo & Managed groups<br>Track C: Executor & Lifecycle (after A+B) | A: `src/shared/types.ts`, `src/shared/url.ts`, `src/shared/strategies/domain.ts`<br>B: `src/background/storage.ts`, `src/background/managedGroups.ts`<br>C: `src/background/executor.ts`, `src/background/lifecycle.ts`, `src/background/router.ts` |
| **CP2** | Track A: Subdirectory strategy<br>Track B: Tokenized naming & Color engine<br>Track C: Popup UI (after router contract) | A: `src/shared/strategies/subdirectory.ts`<br>B: `src/shared/naming.ts`, `src/shared/colors.ts`<br>C: `src/popup/*`, `src/ui/*` |
| **CP3** | Track A: Strategy & Naming Template Options sections<br>Track B: Domain Override Rules & Custom Categories<br>Track C: Currently Grouped Tabs live view | A: `src/options/sections/StrategySection.tsx`, `NamingTemplatesSection.tsx`<br>B: `src/shared/categories.ts`, `src/options/sections/DomainRulesSection.tsx`<br>C: `src/options/sections/GroupedTabsSection.tsx` |
| **CP4** | Track A: Metadata extractor (`chrome.scripting`)<br>Track B: Category strategy & keyword/meta mapper | A: `src/background/metadata.ts`<br>B: `src/shared/strategies/category.ts`, `src/shared/strategies/index.ts` |
| **CP5** | Track A: AI provider interface & Chrome Built-in AI<br>Track B: AI `eTLD+1` cache<br>Track C: Local AI & Cache Options section | A: `src/background/ai/provider.ts`, `chromeBuiltin.ts`<br>B: `src/background/ai/cache.ts`<br>C: `src/options/sections/LocalAiSection.tsx` |
| **CP6** | Track A: 8 locale catalogs + `i18n` helper<br>Track B: DaisyUI themes & Shortcuts section<br>Track C: Playwright E2E + README screenshot script + `README.md` | A: `src/shared/i18n/*`<br>B: `src/ui/theme.ts`, `src/options/sections/PreferencesSection.tsx`<br>C: `scripts/capture-screenshots.ts`, `tests/e2e/*`, `README.md` |

## 3. Standard Verification Gate (Every Checkpoint)

Every checkpoint is complete **only** when all of the following pass:

```bash
pnpm run lint          # oxlint
pnpm run format:check  # oxfmt --check
pnpm run typecheck     # tsc --noEmit
pnpm run test          # vitest run
pnpm run build         # vite build -> dist/
```

Plus the checkpoint's **Manual Verification Checklist** in `openspec/changes/v1-tidy-tabs/tasks.md` verified in Chrome (`chrome://extensions` → Load unpacked `dist/`).
