import { useState } from 'react';
import {
  createCustomCategory,
  deleteCustomCategory,
  getCategoryLabel,
  getDefaultCategoryLabel,
} from '../../shared/categories';
import {
  CHROME_GROUP_COLORS,
  type CategoryDefinition,
  type ChromeGroupColor,
  type DomainCategoryRule,
} from '../../shared/types';
import { useSettings } from '../../ui/useSettings';

const COLOR_HEX: Record<ChromeGroupColor, string> = {
  grey: '#5f6368',
  blue: '#1a73e8',
  red: '#d93025',
  yellow: '#f9ab00',
  green: '#188038',
  pink: '#d01884',
  purple: '#a142f4',
  cyan: '#007b83',
  orange: '#fa903e',
};

function normalizeDomainInput(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('://')) {
    try {
      return new URL(trimmed).hostname.toLowerCase();
    } catch {
      return '';
    }
  }
  return trimmed.split('/')[0]!.replace(/\.$/, '');
}

export default function DomainRulesSection() {
  const { settings, error, updateSettings } = useSettings();
  const [domainInput, setDomainInput] = useState('');
  const [ruleCategoryId, setRuleCategoryId] = useState('development');
  const [newRuleIncludeSubdomains, setNewRuleIncludeSubdomains] = useState(true);
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState<ChromeGroupColor>('blue');

  const categories = settings.categories ?? [];
  const domainRules = settings.domainRules ?? [];

  function handleAddRule() {
    const domain = normalizeDomainInput(domainInput);
    if (!domain) return;
    const targetCategoryId = categories.some((category) => category.id === ruleCategoryId)
      ? ruleCategoryId
      : (categories[0]?.id ?? ruleCategoryId);
    const rule: DomainCategoryRule = {
      domain,
      categoryId: targetCategoryId,
      includeSubdomains: newRuleIncludeSubdomains,
    };
    setDomainInput('');
    void updateSettings({ domainRules: [...domainRules, rule] });
  }

  function updateRule(index: number, patch: Partial<DomainCategoryRule>) {
    const next = domainRules.map((rule, ruleIndex) =>
      ruleIndex === index ? { ...rule, ...patch } : rule,
    );
    void updateSettings({ domainRules: next });
  }

  function deleteRule(index: number) {
    void updateSettings({ domainRules: domainRules.filter((_, ruleIndex) => ruleIndex !== index) });
  }

  function handleAddCategory() {
    const label = newCategoryLabel.trim();
    if (!label) return;
    const category = createCustomCategory(label, categories, newCategoryColor);
    setNewCategoryLabel('');
    void updateSettings({ categories: [...categories, category] });
  }

  function updateCategory(categoryId: string, patch: Partial<CategoryDefinition>) {
    const next = categories.map((category) =>
      category.id === categoryId ? { ...category, ...patch } : category,
    );
    void updateSettings({ categories: next });
  }

  function handleDeleteCategory(categoryId: string) {
    const result = deleteCustomCategory(categories, domainRules, categoryId);
    if (!result) return;
    void updateSettings({
      categories: result.categories,
      domainRules: result.domainRules,
    });
  }

  return (
    <section id="domains" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">Categories by Domain</h2>
          <p className="text-sm opacity-70">
            Map domains to categories and manage custom categories. Rules apply before the active
            strategy when overrides are enabled.
          </p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-box bg-base-200 p-4">
          <div>
            <span className="font-medium">Domain overrides</span>
            <p className="text-xs opacity-60">Apply domain rules across every grouping strategy.</p>
          </div>
          <label className="flex items-center gap-2">
            <span className="text-sm font-semibold">
              {settings.domainOverridesEnabled ? 'ON' : 'OFF'}
            </span>
            <input
              type="checkbox"
              className="toggle toggle-primary"
              aria-label="Domain overrides enabled"
              checked={settings.domainOverridesEnabled}
              onChange={(event) =>
                void updateSettings({ domainOverridesEnabled: event.target.checked })
              }
            />
          </label>
        </div>

        <div className="overflow-x-auto rounded-box border border-base-300">
          <table className="table table-sm">
            <thead>
              <tr>
                <th>Domain</th>
                <th>Target category</th>
                <th>Include subdomains</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {domainRules.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-center text-sm opacity-60">
                    No domain rules yet.
                  </td>
                </tr>
              ) : (
                domainRules.map((rule, index) => (
                  <tr key={`${rule.domain}-${index}`}>
                    <td>
                      <input
                        type="text"
                        className="input input-bordered input-xs w-44"
                        aria-label="Rule domain"
                        value={rule.domain}
                        onChange={(event) =>
                          updateRule(index, {
                            domain: normalizeDomainInput(event.target.value),
                          })
                        }
                      />
                    </td>
                    <td>
                      <select
                        className="select select-bordered select-xs"
                        aria-label="Rule category"
                        value={rule.categoryId}
                        onChange={(event) => updateRule(index, { categoryId: event.target.value })}
                      >
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {getCategoryLabel(category)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        className="toggle toggle-sm"
                        aria-label="Include subdomains"
                        checked={rule.includeSubdomains}
                        onChange={(event) =>
                          updateRule(index, { includeSubdomains: event.target.checked })
                        }
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs text-error"
                        onClick={() => deleteRule(index)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-end gap-3 rounded-box border border-base-300 p-4">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium opacity-70">Domain</span>
            <input
              type="text"
              className="input input-bordered input-sm w-56"
              placeholder="github.com"
              aria-label="New rule domain"
              value={domainInput}
              onChange={(event) => setDomainInput(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium opacity-70">Category</span>
            <select
              className="select select-bordered select-sm"
              aria-label="New rule category"
              value={ruleCategoryId}
              onChange={(event) => setRuleCategoryId(event.target.value)}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {getCategoryLabel(category)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              className="toggle toggle-sm"
              checked={newRuleIncludeSubdomains}
              onChange={(event) => setNewRuleIncludeSubdomains(event.target.checked)}
            />
            Include subdomains
          </label>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleAddRule}>
            Add rule
          </button>
        </div>

        <div className="space-y-3 rounded-box border border-base-300 p-4">
          <div>
            <h3 className="font-medium">Custom categories</h3>
            <p className="text-xs opacity-60">
              Built-in categories cannot be deleted. Deleting a custom category also removes rules
              that reference it.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Color</th>
                  <th>Type</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {categories.map((category) => (
                  <tr key={category.id}>
                    <td>
                      {category.builtIn ? (
                        <span className="font-medium">{getDefaultCategoryLabel(category.id)}</span>
                      ) : (
                        <input
                          type="text"
                          className="input input-bordered input-xs w-44"
                          aria-label="Custom category label"
                          value={category.customLabel ?? ''}
                          onChange={(event) =>
                            updateCategory(category.id, { customLabel: event.target.value })
                          }
                        />
                      )}
                    </td>
                    <td>
                      {category.builtIn ? (
                        <span
                          className="inline-block h-4 w-4 rounded-full align-middle"
                          title={category.color ?? 'grey'}
                          style={{
                            backgroundColor: COLOR_HEX[category.color ?? 'grey'],
                          }}
                        />
                      ) : (
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block h-3 w-3 rounded-full"
                            style={{
                              backgroundColor: COLOR_HEX[category.color ?? 'grey'],
                            }}
                          />
                          <select
                            className="select select-bordered select-xs"
                            aria-label="Custom category color"
                            value={category.color ?? 'grey'}
                            onChange={(event) =>
                              updateCategory(category.id, {
                                color: event.target.value as ChromeGroupColor,
                              })
                            }
                          >
                            {CHROME_GROUP_COLORS.map((color) => (
                              <option key={color} value={color}>
                                {color}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge badge-sm ${
                          category.builtIn ? 'badge-ghost' : 'badge-outline'
                        }`}
                      >
                        {category.builtIn ? 'Built-in' : 'Custom'}
                      </span>
                    </td>
                    <td>
                      {category.builtIn ? null : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs text-error"
                          onClick={() => handleDeleteCategory(category.id)}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium opacity-70">New category</span>
              <input
                type="text"
                className="input input-bordered input-sm w-56"
                placeholder="Gaming"
                aria-label="New category label"
                value={newCategoryLabel}
                onChange={(event) => setNewCategoryLabel(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium opacity-70">Color</span>
              <select
                className="select select-bordered select-sm"
                aria-label="New category color"
                value={newCategoryColor}
                onChange={(event) => setNewCategoryColor(event.target.value as ChromeGroupColor)}
              >
                {CHROME_GROUP_COLORS.map((color) => (
                  <option key={color} value={color}>
                    {color}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleAddCategory}>
              Add category
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
