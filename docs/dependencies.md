# Tidy Tabs — Dependencies & Supply-Chain Policy

## 1. Strict Supply-Chain Rules

1. **Lifecycle scripts disabled everywhere:**
   - Root `.npmrc` MUST contain:
     ```ini
     ignore-scripts=true
     ```
   - Every CI workflow MUST run `pnpm install --frozen-lockfile --ignore-scripts`.
2. **Allowlist-only dependencies:**
   - Implementers MUST NOT add any npm package outside the vetted allowlist below without an explicit spec update.
   - Prefer native Chrome / Web APIs (`URL`, `Intl`, `crypto`, `chrome.*`) over third-party utilities.
3. **No ESLint, Prettier, or Biome:**
   - Linting and formatting are strictly **Oxlint** + **Oxfmt**.

## 2. Vetted Dependency Allowlist

### Runtime Dependencies (`dependencies`)

| Package | Purpose | Justification & Footprint |
|---|---|---|
| `react` | UI component library (Popup & Options) | Required by stack; industry standard, minimal runtime. |
| `react-dom` | React DOM renderer | Required by `react`. |
| `tldts` | Public Suffix List (eTLD+1) domain parser | Actively maintained, zero runtime dependencies, ships embedded PSL so zero network calls are ever made; handles multi-part suffixes (`bbc.co.uk`, `example.com.au`). |

### Development Dependencies (`devDependencies`)

| Package | Purpose | Justification & Footprint |
|---|---|---|
| `typescript` | Static typechecking | Required by stack (`tsc --noEmit`). |
| `@types/chrome` | Official Chrome MV3 API type definitions | Required for strict typing of `chrome.tabs`, `chrome.tabGroups`, `chrome.storage`, `chrome.scripting`, `chrome.commands`. |
| `@types/react` | React TypeScript definitions | Required for TSX. |
| `@types/react-dom` | React DOM TypeScript definitions | Required for TSX. |
| `vite` | Multi-entry bundler for MV3 | Required by stack; plain Rollup multi-entry config (no third-party MV3 Vite plugin). |
| `@vitejs/plugin-react` | Official Vite React JSX transform | Official Vite plugin, minimal footprint. |
| `tailwindcss` | Utility CSS framework (v4) | Required for DaisyUI v5. |
| `@tailwindcss/vite` | Official Tailwind v4 Vite plugin | Zero PostCSS boilerplate, fast builds. |
| `daisyui` | UI component & theme library (v5) | Required by stack (`light`, `dark`, `cupcake` themes). |
| `oxlint` | Fast Rust-based linter | Required by stack (replaces ESLint). |
| `oxfmt` | Fast Rust-based formatter | Required by stack (replaces Prettier). |
| `vitest` | Unit & integration test runner | Shares Vite config, native TypeScript support. |
| `@playwright/test` | Chromium extension E2E & README screenshot runner | Official Microsoft package; required for loading unpacked MV3 extension and capturing screenshots. |

### Explicitly Excluded Packages
- `@crxjs/vite-plugin`, `vite-plugin-web-extension`: Excluded in favor of plain Vite multi-entry build.
- `eslint`, `prettier`, `@biomejs/biome`: Excluded by stack policy.
- `i18next` / `react-intl`: Excluded — 8 flat JSON locale catalogs with simple `{var}` interpolation are ~40 lines of pure TypeScript with zero transitive dependencies.
- `lucide-react` / icon libraries: Excluded unless needed — small inline SVG icons keep bundle size tiny and zero-dependency.
