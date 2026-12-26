# Spec Delta

## MODIFIED Requirements

### Requirement: Options Page strategy, naming, and domain override sections
`src/options/index.html` SHALL render a sticky top bar with the Tidy Tabs logo, visible-section nav links, and centered pointer-cursor strategy buttons with icons, with no `"Options"` pill. `StrategySection` SHALL omit the Site Category disclaimer text. `NamingTemplatesSection` SHALL show the active strategy's template with relatable preview samples (`YouTube • Watch` for `subdirectory`, `YouTube` for `domain`). `DomainRulesSection` SHALL render only when `strategy === 'category'`.

#### Scenario: Strategy buttons in the sticky top bar are centered with icons
- **WHEN** the user opens `src/options/index.html`
- **THEN** each of the three strategy buttons (`Subdirectory`, `Base Domain`, `Site Category`) renders an inline decorative SVG icon (`aria-hidden="true"`) alongside centered label text with pointer-cursor styling

#### Scenario: Strategy & Parameters omits the Site Category disclaimer
- **WHEN** `settings.strategy === 'category'` in `src/options/index.html`
- **THEN** `StrategySection` does NOT render the `"Site Category checks your domain rules first..."` explanation paragraph

#### Scenario: Naming Templates preview uses relatable YouTube sample data
- **WHEN** `NamingTemplatesSection` renders the default `subdirectory` template (`{domain}{sep}{pathSegment}`)
- **THEN** the live preview displays `YouTube • Watch` instead of `Example • Api`
- **AND** the default `domain` template (`{domain}`) preview displays `YouTube`

#### Scenario: Naming template edits update existing managed group titles without moving tabs
- **WHEN** the user edits the active strategy's template in `NamingTemplatesSection` while Tidy Tabs is enabled
- **THEN** the live preview updates immediately and existing Tidy Tabs-managed Chrome tab group titles refresh immediately using the new template
- **AND** open browser tabs are not moved, added, ungrouped, or dissolved, and user-created groups remain untouched
