# Spec Delta: grouping-domain

## Purpose
Define the Base Domain (`domain`) grouping strategy using Public Suffix List (`tldts`) parsing, subdomain handling, and same-window TLD collision disambiguation.

## ADDED Requirements

### Requirement: Public Suffix List eTLD+1 domain parsing
The `domain` strategy SHALL parse URLs using `tldts` (`parse(url, { allowPrivateDomains: false })`) to extract `registrableDomain` (`eTLD+1`), `domainWithoutSuffix`, `publicSuffix` (TLD), and `subdomain`. IP addresses and `localhost` SHALL use the raw hostname as `domainWithoutSuffix` with empty `publicSuffix`.

#### Scenario: Multi-part public suffix resolves cleanly
- **WHEN** the URL is `https://www.bbc.co.uk/news/world?ref=1#top`
- **THEN** `registrableDomain` is `"bbc.co.uk"`, `domainWithoutSuffix` is `"bbc"`, `publicSuffix` is `"co.uk"`, and `subdomain` is `"www"`

### Requirement: Ignore vs. respect subdomains
When `respectSubdomains === false` (default), tabs SHALL be keyed by `domain:${registrableDomain}`. When `respectSubdomains === true`, tabs SHALL be keyed by `domain:${hostname}` (lowercased full hostname without port).

#### Scenario: Reference test case with ignore subdomains = true (threshold = 2)
- **WHEN** eligible tabs are:
  - `https://foo.example.de`
  - `https://qwe.example.de/foo/bar`
  - `https://example.de/foo/baz`
  - `https://asd.com`
  - `https://asd.com/baz`
  - `https://single.org/page`
- **THEN** the strategy outputs:
  - groupKey `domain:example.de` → 3 tabs, default name **`Example`**
  - groupKey `domain:asd.com` → 2 tabs, default name **`Asd`**
  - `https://single.org/page` → ungrouped (1 < 2)

#### Scenario: Respect subdomains = true separates subdomains
- **WHEN** `respectSubdomains === true`, `minTabsPerGroup === 2`, and tabs are `https://foo.example.de/1`, `https://foo.example.de/2`, `https://bar.example.de/1`
- **THEN** `domain:foo.example.de` forms a 2-tab group and `bar.example.de/1` remains ungrouped

### Requirement: Same-name different-TLD separation and collision disambiguation
Group keys SHALL always include the full `registrableDomain` (including TLD) so `example.com` and `example.de` NEVER merge into the same group. When two or more resulting groups in the same window share the same `{domain}` label (case-insensitive) and the user's template does NOT already include `{tld}`, the naming layer SHALL automatically append `.{tld}` to each colliding group's rendered title.

#### Scenario: Same-window collision between example.com and example.de
- **WHEN** a window has 2 tabs on `https://example.com` and 2 tabs on `https://example.de` with default template `"{domain}"`
- **THEN** two separate groups are created:
  - `domain:example.com` → title **`Example.com`**
  - `domain:example.de` → title **`Example.de`**

#### Scenario: Single TLD in window omits TLD suffix
- **WHEN** a window has 2 tabs on `https://example.de` and 0 eligible groups on `example.com` with default template `"{domain}"`
- **THEN** `domain:example.de` has title **`Example`**
