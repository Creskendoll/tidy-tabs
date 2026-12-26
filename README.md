<p align="center">
  <img src="public/icons/icon.svg" alt="Tidy Tabs logo" width="96" height="96" />
</p>

# Tidy Tabs

A lightweight Chrome extension that keeps your tabs in order by turning related tabs into clean Chrome Tab Groups — automatically or on demand. Everything runs locally: no accounts, no servers, no analytics.

![Tidy Tabs popup](docs/screenshots/popup.png)

## Features

- **Three grouping strategies**:
  - **Subdirectory** — group tabs by the deepest shared path segment on a site (e.g. `Example • Docs`).
  - **Base Domain** — group tabs that share the same registrable domain.
  - **Site Category** — group tabs into 12 built-in categories using your domain rules and URL/title keywords, with optional Chrome Built-in Local AI for unmatched sites.
- **Tokenized naming templates**: customize titles with `{domain}`, `{tld}`, `{subdomain}`, `{pathSegment}`, `{category}`, `{count}`, and `{sep}`, plus a live preview and automatic TLD disambiguation for colliding domains.
- **Domain overrides & custom categories**: map any domain to a category (applies across every strategy), add your own color-coded categories, and cascade-delete safely.
- **Currently Grouped Tabs**: rename, recolor, ungroup, dissolve, or focus tabs in Tidy Tabs–managed groups while user-created groups stay read-only.
- **Optional Local AI**: disabled by default; uses Chrome Built-in AI (Prompt API) when available, caches classifications locally per domain, and lets you override or clear results.
- **8 languages**: English (US/UK), German, French, Turkish, Italian, Spanish, and Portuguese — with automatic browser-language detection and `en-US` fallback.
- **4 DaisyUI themes**: System, Light, Dark, and Playful (`cupcake`), applied live to both the popup and options page.

## Install (load unpacked)

1. Install dependencies and build the extension:

   ```bash
   pnpm install --ignore-scripts
   pnpm run build
   ```

2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the generated `dist/` folder.
4. Pin **Tidy Tabs** to your toolbar and click its icon to open the popup.

Requirements: a Chromium-based browser with Manifest V3 support (Chrome 120+ recommended).

## Keyboard shortcuts

| Action | Default shortcut |
|---|---|
| Group tabs in the current window now | `Alt+Shift+G` |
| Toggle automatic tab grouping | `Alt+Shift+A` |

Change shortcuts at any time from **Options → Preferences → Configure in Chrome**, which opens `chrome://extensions/shortcuts`.

## Screenshots

| Strategy & Parameters | Currently Grouped Tabs |
|---|---|
| ![Strategy and parameters](docs/screenshots/options-strategy.png) | ![Currently grouped tabs](docs/screenshots/options-grouped-tabs.png) |

![Preferences with the Playful theme](docs/screenshots/options-themes-playful.png)

Screenshots are generated from the built extension with `pnpm run screenshots`.

## Development

```bash
pnpm run lint          # Oxlint
pnpm run format:check  # Oxfmt
pnpm run typecheck     # TypeScript
pnpm run test          # Vitest unit tests
pnpm run build         # Vite multi-entry MV3 build -> dist/
pnpm run test:e2e      # Playwright extension E2E tests
pnpm run screenshots   # Capture docs/screenshots/*.png
```

## Documentation

- [Architecture](docs/architecture.md)
- [Data contracts](docs/data-contracts.md)
- [Dependencies & supply-chain policy](docs/dependencies.md)
- [Checkpoint plan](docs/checkpoints.md)
