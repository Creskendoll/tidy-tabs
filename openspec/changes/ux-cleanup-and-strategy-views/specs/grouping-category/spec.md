# Spec Delta

## MODIFIED Requirements

### Requirement: Built-in starter categories and custom categories
The extension SHALL ship the 12 built-in starter categories defined in `docs/data-contracts.md`. Users SHALL be able to customize the Chrome group color of both built-in and custom categories via the shared `ColorPicker`, and create, rename, and delete custom categories (`builtIn: false`, ID `custom-<slug>`). Built-in categories SHALL NOT be deletable or renamable.

#### Scenario: Customizing a built-in category color persists and applies to grouping
- **WHEN** a user changes the color of the built-in `development` category to `'orange'` in `DomainRulesSection`
- **THEN** `UPDATE_SETTINGS` persists `color: 'orange'` on the `development` entry in `tt_settings.categories`
- **AND** deterministic color assignment uses `'orange'` for `cat:development` groups while keeping `development` non-deletable

#### Scenario: Deleting a custom category cleans up referencing rules
- **WHEN** a user deletes custom category `custom-gaming`
- **THEN** `custom-gaming` is removed from `tt_settings.categories`
- **AND** any `domainRules` or `tt_ai_cache` entries referencing `custom-gaming` are removed or set to `null`
