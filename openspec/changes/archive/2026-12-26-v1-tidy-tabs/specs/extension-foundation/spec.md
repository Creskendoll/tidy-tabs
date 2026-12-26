# Spec Delta: extension-foundation

## Purpose
Establish the repository build, linting, formatting, testing, supply-chain security, CI/CD, and Playwright screenshot automation foundation for the Tidy Tabs Chrome Manifest V3 extension.

## ADDED Requirements

### Requirement: Supply-chain safe pnpm configuration
The repository SHALL enforce disabled lifecycle install scripts via `.npmrc` (`ignore-scripts=true`) and restrict dependencies strictly to the vetted allowlist in `docs/dependencies.md`.

#### Scenario: Dependency install runs without lifecycle scripts
- **WHEN** `pnpm install --frozen-lockfile --ignore-scripts` is executed locally or in CI
- **THEN** all dependencies install cleanly without executing any `postinstall` or lifecycle scripts

#### Scenario: Disallowed tooling is absent
- **WHEN** `package.json` is inspected
- **THEN** `eslint`, `prettier`, `@biomejs/biome`, `@crxjs/vite-plugin`, and `vite-plugin-web-extension` are NOT present

### Requirement: Plain Vite multi-entry MV3 build
The build system SHALL bundle `src/popup/index.html`, `src/options/index.html`, and `src/background/index.ts` (as ES module `background.js`) into `dist/` alongside `public/manifest.json` and `public/icons/*.png` using plain Vite with zero third-party MV3 plugins.

#### Scenario: Production build produces loadable unpacked extension
- **WHEN** `pnpm run build` completes
- **THEN** `dist/manifest.json`, `dist/background.js`, `dist/src/popup/index.html`, `dist/src/options/index.html`, and `dist/icons/icon-128.png` exist
- **AND** `dist/` loads cleanly in Chrome via `chrome://extensions` → Load unpacked without manifest errors

### Requirement: Oxlint, Oxfmt, TypeScript, and Vitest quality gates
The repository SHALL provide npm scripts `lint` (`oxlint`), `format:check` (`oxfmt --check`), `format` (`oxfmt`), `typecheck` (`tsc --noEmit`), `test` (`vitest run`), and `build` (`vite build`).

#### Scenario: All quality gates pass on clean workspace
- **WHEN** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build` is executed
- **THEN** every command exits with code `0`

### Requirement: GitHub Actions CI/CD workflows
The repository SHALL define two workflows on `ubuntu-latest`:
1. `.github/workflows/verify.yml` triggered on `push` and `pull_request`, running `pnpm install --frozen-lockfile --ignore-scripts`, `lint`, `format:check`, `typecheck`, and `test`.
2. `.github/workflows/build.yml` triggered on `push` to `main` only, running `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm run build`, zipping `dist/`, and uploading the archive via `actions/upload-artifact`.

#### Scenario: PR triggers verification without artifact upload
- **WHEN** a pull request is opened or updated
- **THEN** `verify.yml` runs with `--ignore-scripts` and validates lint, format, typecheck, and tests
- **AND** `build.yml` does not run until merged to `main`

### Requirement: Automated README screenshots via Playwright
The repository SHALL include `scripts/capture-screenshots.ts` (invoked via `pnpm run screenshots`) that launches Chromium with the built `dist/` extension loaded and captures deterministic PNG screenshots into `docs/screenshots/` (`popup.png`, `options-strategy.png`, `options-grouped-tabs.png`, `options-themes-playful.png`) referenced by `README.md`.

#### Scenario: Screenshot script updates README assets
- **WHEN** `pnpm run build && pnpm run screenshots` is run
- **THEN** all expected PNG files are written to `docs/screenshots/` without manual interaction
