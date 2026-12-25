# Spec Delta: popup-and-options-ui

## Purpose
Define the Extension Popup quick controls and the full-page Options Advanced Settings web UI, including interactive Currently Grouped Tabs management.

## ADDED Requirements

### Requirement: Extension Popup quick controls
Clicking the toolbar icon SHALL open `src/popup/index.html` (~340px width) displaying: Master Enabled/Disabled toggle, Auto-Grouping ON/OFF toggle (disabled when master off), Group Tabs Now button with feedback toast (disabled when master off), active strategy + current window grouped count summary, and an Advanced Settings button (`chrome.runtime.openOptionsPage()`).

#### Scenario: Popup reflects disabled master state
- **WHEN** `tt_settings.enabled === false`
- **THEN** the Auto-Grouping toggle and Group Tabs Now button are disabled
- **AND** the Advanced Settings button remains clickable

### Requirement: Options Page strategy, naming, and domain override sections
`src/options/index.html` SHALL provide DaisyUI sections for: (1) **Strategy & Parameters** (`subdirectory`/`domain`/`category`, `minTabsPerGroup >= 2`, `respectSubdomains`, color mode), (2) **Naming Templates** (per-strategy inputs, clickable token chips, separator, live preview, dirty-only reset controls), and (3) **Categories by Domain** (global toggle, domain rule CRUD, custom category CRUD with built-in categories non-deletable).

#### Scenario: Naming template edits update existing managed group titles without moving tabs
- **WHEN** the user edits the `subdirectory` template in `NamingTemplatesSection` while Tidy Tabs is enabled
- **THEN** the live preview updates immediately and existing Tidy Tabs-managed Chrome tab group titles refresh immediately using the new template
- **AND** open browser tabs are not moved, added, ungrouped, or dissolved, and user-created groups remain untouched

### Requirement: Options Page Currently Grouped Tabs live view
`GroupedTabsSection` SHALL render all Chrome tab groups in the target window: Tidy Tabs-managed groups SHALL expose inline rename (applied to Chrome as the user types), reset to default title when manually changed, recolor via the shared `ColorPicker`, ungroup tab, dissolve group, and click-to-focus tab controls, whereas user-created groups SHALL display a `"User group"` badge and render strictly read-only (focus tab only; background enforces `GROUP_NOT_MANAGED`).

#### Scenario: Background rejects mutation on user-created group
- **WHEN** `RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, or `DISSOLVE_MANAGED_GROUP` is called with a `groupId` not in `tt_managed_groups`
- **THEN** the background router returns `{ ok: false, error: { code: 'GROUP_NOT_MANAGED', message: ... } }` and does not call Chrome tabGroups APIs

### Requirement: Options Page Local AI and Preferences sections
`src/options/index.html` SHALL include `LocalAiSection` (eligibility status, disabled-by-default toggle, download progress/cancel, searchable AI cache table with inline override, row delete, and Clear All) and `PreferencesSection` (Theme selector, Language selector, live `chrome.commands` bindings, and button opening `chrome://extensions/shortcuts`).

#### Scenario: Configure shortcuts button opens Chrome shortcuts page
- **WHEN** the user clicks `"Configure in Chrome"` in `PreferencesSection`
- **THEN** the extension calls `chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })`
