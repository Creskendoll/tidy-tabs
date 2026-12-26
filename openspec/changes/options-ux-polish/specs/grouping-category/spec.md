# Spec Delta

## MODIFIED Requirements

### Requirement: Built-in starter categories and custom categories
The extension SHALL ship the 12 built-in categories in `docs/data-contracts.md`. Users SHALL be able to recolor built-in and custom categories via `ColorPicker`, and reset a modified built-in color back to its `BUILTIN_CATEGORIES` default via a dirty-only Reset button. Built-in categories SHALL NOT be deletable or renamable; custom categories (`builtIn: false`, ID `custom-<slug>`) remain creatable, renamable, recolorable, and deletable.

#### Scenario: Built-in category color shows dirty-only Reset button when modified
- **WHEN** a built-in category (e.g. `development`, default `'purple'`) has its color changed to `'orange'` in `DomainRulesSection`
- **THEN** a **Reset** button appears next to its `ColorPicker`
- **AND** clicking **Reset** calls `UPDATE_SETTINGS` to restore `color: 'purple'` on `development`, after which the **Reset** button hides

#### Scenario: Unmodified built-in categories and custom categories do not show color Reset
- **WHEN** a built-in category has its canonical default color from `BUILTIN_CATEGORIES`, or a row is a custom category (`builtIn: false`)
- **THEN** no color **Reset** button is rendered for that row

#### Scenario: Deleting a custom category cleans up referencing rules
- **WHEN** a user deletes custom category `custom-gaming`
- **THEN** `custom-gaming` is removed from `tt_settings.categories`
- **AND** any `domainRules` or `tt_ai_cache` entries referencing `custom-gaming` are removed or set to `null`
