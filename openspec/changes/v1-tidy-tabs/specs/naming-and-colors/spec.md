# Spec Delta: naming-and-colors

## Purpose
Define the tokenized group name template formatter, empty-token separator cleanup, TLD collision override, live preview behavior, and Chrome 9-color assignment modes.

## ADDED Requirements

### Requirement: Tokenized naming template formatter
`formatGroupName(template, context, separator)` in `src/shared/naming.ts` SHALL interpolate the 7 tokens `{domain}`, `{tld}`, `{subdomain}`, `{pathSegment}`, `{category}`, `{count}`, and `{sep}` (defined in `docs/data-contracts.md`), strip `{sep}` adjacent to empty tokens, trim whitespace, and leave unknown tokens verbatim without throwing.

#### Scenario: Subdirectory default template formats path and root groups cleanly
- **WHEN** `template` is `"{domain}{sep}{pathSegment}"` and `separator` is `" • "`
- **THEN** `{ domain: "Example", pathSegment: "Foo" }` formats as `"Example • Foo"`
- **AND** `{ domain: "Asd", pathSegment: "" }` strips the dangling `{sep}` and formats as `"Asd"`

#### Scenario: Custom template with tab count and TLD
- **WHEN** `template` is `"{domain}.{tld} ({count})"` and context is `{ domain: "Example", tld: "de", count: 3 }`
- **THEN** formatted title is `"Example.de (3)"`

#### Scenario: Empty separator cleanup handles leading, trailing, and consecutive separators
- **WHEN** `template` is `"{subdomain}{sep}{domain}{sep}{pathSegment}"` with `{ subdomain: "", domain: "Example", pathSegment: "" }`
- **THEN** formatted title is `"Example"` (no leading or trailing separator)

### Requirement: Automatic TLD collision disambiguation
When formatting groups for a window under `domain` or `subdirectory` strategy, if two or more groups have the same `{domain}` (case-insensitive) and different `{tld}` values, and the active template does NOT contain `{tld}`, the formatter SHALL replace `{domain}` with `{domain}.{tld}` for those colliding groups.

#### Scenario: Collision appends TLD only to colliding domain labels
- **WHEN** a window has groups for `example.com`, `example.de`, and `asd.com` with template `"{domain}"`
- **THEN** titles are `"Example.com"`, `"Example.de"`, and `"Asd"`

### Requirement: Chrome 9-color assignment modes
`assignGroupColor(groupKey, mode, options)` in `src/shared/colors.ts` SHALL select strictly from `CHROME_GROUP_COLORS` (9 colors) using `deterministic` (FNV-1a 32-bit hash mod 9, honoring `CategoryDefinition.color` when set), `round-robin` (least-used color in window, palette-order tie-break), or `fixed` (`settings.fixedColor`).

#### Scenario: Deterministic hash always maps the same key to the same color
- **WHEN** `assignGroupColor("domain:example.de", "deterministic")` is called multiple times across restarts
- **THEN** it always returns the exact same `ChromeGroupColor`

#### Scenario: Round-robin picks unused color in window
- **WHEN** `mode === "round-robin"` and the window already has groups with colors `["grey", "blue"]`
- **THEN** the next assigned color is `"red"`
