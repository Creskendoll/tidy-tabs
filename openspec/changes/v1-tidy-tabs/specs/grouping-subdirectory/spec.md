# Spec Delta: grouping-subdirectory

## Purpose
Define the Last Common Subdirectory or Domain (`subdirectory`) grouping strategy using deterministic bottom-up deepest-first path tree partitioning.

## ADDED Requirements

### Requirement: Path normalization for subdirectory grouping
For each eligible tab, the strategy SHALL extract `url.pathname`, split on `/`, discard empty segments (so trailing slashes are ignored), and lowercase segments for key comparison while preserving the original segment text (with first character capitalized, `-`/`_` normalized to spaces only if needed — keep alphanumeric/hyphen segment capitalized cleanly: `capitalize(segment)`). Query parameters and fragments SHALL be ignored.

#### Scenario: Trailing slashes and query strings produce identical path segments
- **WHEN** tab A is `https://example.de/foo/bar/?q=1` and tab B is `https://example.de/foo/bar#section`
- **THEN** both resolve to path segments `["foo", "bar"]`

### Requirement: Root-level tab bucketing
Within each domain bucket (`registrableDomain`, or full `hostname` when `respectSubdomains === true`), tabs with zero path segments SHALL form a root group (`groupKey: "subdir:<domainKey>"`, `pathSegment: ""`) only if `rootTabs.length >= minTabsPerGroup`; non-root path tabs SHALL NEVER bubble into the root bucket.

#### Scenario: Single root tab and single path tab stay ungrouped
- **WHEN** `minTabsPerGroup === 2` and a window has `https://example.de` (root) and `https://example.de/qwe/faz` (non-root)
- **THEN** both tabs remain ungrouped because non-root tabs do not bubble into the root bucket

### Requirement: Bottom-up deepest-first path tree partitioning
For non-root tabs (`segments.length >= 1`), the strategy SHALL traverse the segment trie in post-order (deepest nodes first, stopping at depth 1): at each node, combine direct tabs plus child bubbled tabs; if `>= minTabsPerGroup`, emit `groupKey: "subdir:<domainKey>/<fullLowerPath>"` with `pathSegment: capitalize(node.segment)` and return no bubbled tabs; otherwise bubble tabs to the parent (leftovers at depth 1 stay ungrouped).

#### Scenario: Reference test case (threshold = 2, default template "{domain}{sep}{pathSegment}")
- **WHEN** eligible tabs are:
  - `https://example.de`
  - `https://example.de/foo`
  - `https://example.de/foo/bar`
  - `https://example.de/foo/baz`
  - `https://example.de/qwe/faz`
  - `https://asd.com`
  - `https://asd.com`
  - `https://asd.com/bar/baz`
  - `https://asd.com/bar/baz/123`
- **THEN** the strategy outputs:
  - `subdir:example.de/foo` → 3 tabs (`/foo`, `/foo/bar`, `/foo/baz`), title **`Example • Foo`**
  - `subdir:asd.com` → 2 tabs (2 root tabs), title **`Asd`**
  - `subdir:asd.com/bar/baz` → 2 tabs (`/bar/baz`, `/bar/baz/123`), title **`Asd • Baz`**
  - `https://example.de` → ungrouped
  - `https://example.de/qwe/faz` → ungrouped

#### Scenario: Nested paths both meeting threshold split deepest-first
- **WHEN** `minTabsPerGroup === 2` and tabs are:
  - `https://example.de/foo/bar/1`
  - `https://example.de/foo/bar/2`
  - `https://example.de/foo/a`
  - `https://example.de/foo/b`
- **THEN** `/foo/bar` forms **`Example • Bar`** (2 tabs: `/foo/bar/1`, `/foo/bar/2`)
- **AND** `/foo` forms **`Example • Foo`** (2 tabs: `/foo/a`, `/foo/b`)

#### Scenario: Deepest split leaves single parent tab ungrouped
- **WHEN** `minTabsPerGroup === 2` and tabs are:
  - `https://example.de/foo/bar/1`
  - `https://example.de/foo/bar/2`
  - `https://example.de/foo/only-one`
- **THEN** `/foo/bar` forms **`Example • Bar`** (2 tabs)
- **AND** `https://example.de/foo/only-one` remains ungrouped (1 < 2)
