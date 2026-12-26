# Spec Delta

## MODIFIED Requirements

### Requirement: Extension Popup quick controls
Clicking the toolbar icon SHALL open `src/popup/index.html` (~340px) with Master Enabled toggle, Auto-Grouping toggle (disabled when master off), Group Tabs Now button with feedback toast (disabled when master off), a single interactive strategy selector, live keyboard shortcuts (`GET_SHORTCUTS`), and an Advanced Settings button. It SHALL omit duplicate strategy badges and `"Current window"` summaries, and SHALL wait for settings hydration so toggles do not animate on open.

#### Scenario: Popup reflects disabled master state
- **WHEN** `tt_settings.enabled === false`
- **THEN** the Auto-Grouping toggle and Group Tabs Now button are disabled
- **AND** the strategy selector and Advanced Settings button remain clickable

#### Scenario: User switches strategy directly from the popup
- **WHEN** the user selects `"Base Domain"` in the popup strategy selector
- **THEN** the popup sends `UPDATE_SETTINGS` with `{ strategy: 'domain' }`
- **AND** the strategy is shown once in the popup without a duplicate header badge

#### Scenario: Popup displays keyboard shortcuts without Current window summary
- **WHEN** the popup opens and `GET_SHORTCUTS` resolves with assigned and unassigned commands
- **THEN** the popup renders the visible command shortcuts (excluding `_*` internal commands)
- **AND** no `"Current window"` grouped/ungrouped summary is rendered

#### Scenario: Auto-Grouping toggle does not animate from OFF to ON on open
- **WHEN** `tt_settings.autoGrouping === true` in storage and the user opens the popup
- **THEN** the popup waits for initial settings hydration before rendering the live toggle inputs
- **AND** the Auto-Grouping toggle renders immediately in the ON state without a flip transition

### Requirement: Options Page strategy, naming, and domain override sections
`src/options/index.html` SHALL render a sticky top bar with the Tidy Tabs logo, visible-section nav links, and pointer-cursor strategy cards, with no `"Options"` pill. Selecting a strategy SHALL show only relevant settings: Strategy Parameters (`minTabsPerGroup >= 2`, color mode; `respectSubdomains` only for `subdirectory`/`domain`), active strategy's Naming Template (tokens, separator, preview, dirty-only reset), and Categories by Domain only for `category`.

#### Scenario: Top bar is sticky with logo, strategy cards, and no Options pill
- **WHEN** the user opens `src/options/index.html`
- **THEN** the header is sticky at the top, displays the Tidy Tabs logo and clickable strategy cards with pointer cursor affordances
- **AND** no `"Options"` badge pill is rendered

#### Scenario: Selecting Subdirectory or Base Domain hides category-only settings
- **WHEN** the user selects `subdirectory` or `domain` in the sticky top bar
- **THEN** `StrategySection` shows `respectSubdomains`, `NamingTemplatesSection` shows only that strategy's template editor
- **AND** `DomainRulesSection` and `LocalAiSection` are hidden from the page and top-bar navigation

#### Scenario: Selecting Site Category shows category settings and hides subdomain toggle
- **WHEN** the user selects `category` in the sticky top bar
- **THEN** `DomainRulesSection` and `LocalAiSection` are visible, `NamingTemplatesSection` shows only the `category` template editor
- **AND** the `respectSubdomains` control is hidden

#### Scenario: Naming template edits update existing managed group titles without moving tabs
- **WHEN** the user edits the active strategy's template in `NamingTemplatesSection` while Tidy Tabs is enabled
- **THEN** the live preview updates immediately and existing Tidy Tabs-managed Chrome tab group titles refresh immediately using the new template
- **AND** open browser tabs are not moved, added, ungrouped, or dissolved, and user-created groups remain untouched

### Requirement: Options Page Currently Grouped Tabs live view
`GroupedTabsSection` SHALL render all Chrome tab groups in the target window with one color indicator on the left per group: managed groups SHALL place the interactive `ColorPicker` on the left (no duplicate dot, no `"Tidy Tabs"` pill) with inline rename, dirty-only reset, ungroup, dissolve, and focus controls; user-created groups SHALL show one static left color dot, a `"User group"` badge, and remain read-only (focus only; background enforces `GROUP_NOT_MANAGED`).

#### Scenario: Managed group renders one left-side color picker and no Tidy Tabs pill
- **WHEN** `GroupedTabsSection` renders a Tidy Tabs-managed group
- **THEN** the interactive `ColorPicker` appears on the left side of the group header with no second color dot
- **AND** no `"Tidy Tabs"` pill badge is rendered

#### Scenario: User-created group remains read-only with one left-side color dot
- **WHEN** `GroupedTabsSection` renders a user-created group
- **THEN** a single static color dot appears on the left alongside the `"User group"` badge
- **AND** no rename, recolor, ungroup, or dissolve controls are rendered

#### Scenario: Background rejects mutation on user-created group
- **WHEN** `RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, or `DISSOLVE_MANAGED_GROUP` is called with a `groupId` not in `tt_managed_groups`
- **THEN** the background router returns `{ ok: false, error: { code: 'GROUP_NOT_MANAGED', message: ... } }` and does not call Chrome tabGroups APIs

### Requirement: Options Page Local AI and Preferences sections
`src/options/index.html` SHALL show `LocalAiSection` (eligibility status, disabled-by-default toggle, download progress/cancel, searchable AI cache table with inline override, row delete, and Clear All) only when `strategy === 'category'`, and SHALL always show `PreferencesSection` (Theme selector, Language selector, live `chrome.commands` bindings, and button opening `chrome://extensions/shortcuts`).

#### Scenario: Configure shortcuts button opens Chrome shortcuts page
- **WHEN** the user clicks `"Configure in Chrome"` in `PreferencesSection`
- **THEN** the extension calls `chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })`

#### Scenario: Local AI section is hidden for non-category strategies
- **WHEN** `settings.strategy` is `'subdirectory'` or `'domain'`
- **THEN** `LocalAiSection` is not rendered in `src/options/index.html`
