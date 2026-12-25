import { useEffect, useRef, useState } from 'react';
import { formatGroupName, type GroupNameContext } from '../../shared/naming';
import { DEFAULT_SETTINGS, type ExtensionSettings, type NamingTemplates } from '../../shared/types';
import { useSettings } from '../../ui/useSettings';

const TOKENS = [
  { token: '{domain}', hint: 'Domain label without TLD' },
  { token: '{tld}', hint: 'Public suffix' },
  { token: '{subdomain}', hint: 'Subdomain prefix' },
  { token: '{pathSegment}', hint: 'Deepest path segment' },
  { token: '{category}', hint: 'Category label' },
  { token: '{count}', hint: 'Number of tabs' },
  { token: '{sep}', hint: 'Configured separator' },
] as const;

type TemplateField = 'subdirectory' | 'domain' | 'category';

const TEMPLATE_FIELDS: Array<{
  field: TemplateField;
  label: string;
  description: string;
  sample: GroupNameContext;
}> = [
  {
    field: 'subdirectory',
    label: 'Subdirectory template',
    description: 'Used when grouping tabs by path segment.',
    sample: {
      domain: 'Example',
      tld: 'co.uk',
      subdomain: 'docs',
      pathSegment: 'Api',
      category: 'Development',
      count: 3,
    },
  },
  {
    field: 'domain',
    label: 'Base Domain template',
    description: 'Used when grouping tabs by registrable domain.',
    sample: { domain: 'Example', tld: 'de', count: 3 },
  },
  {
    field: 'category',
    label: 'Site Category template',
    description: 'Used when grouping tabs by category or domain override.',
    sample: { category: 'Development', count: 3 },
  },
];

interface NamingTemplateEditorProps {
  initialNaming: NamingTemplates;
  updateSettings: (patch: Partial<ExtensionSettings>) => Promise<ExtensionSettings | null>;
}

export function NamingTemplateEditor({ initialNaming, updateSettings }: NamingTemplateEditorProps) {
  const [naming, setNaming] = useState<NamingTemplates>(initialNaming);
  const [activeField, setActiveField] = useState<TemplateField>('subdirectory');
  const inputs = useRef<Partial<Record<TemplateField, HTMLInputElement | null>>>({});
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (persistTimer.current !== null) clearTimeout(persistTimer.current);
    },
    [],
  );

  function persist(next: NamingTemplates) {
    setNaming(next);
    if (persistTimer.current !== null) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      persistTimer.current = null;
      void updateSettings({ naming: next });
    }, 150);
  }

  function updateField(field: TemplateField, value: string) {
    persist({ ...naming, [field]: value });
  }

  function resetField(field: TemplateField) {
    persist({ ...naming, [field]: DEFAULT_SETTINGS.naming[field] });
  }

  function insertToken(token: string) {
    const field = activeField;
    const current = naming[field];
    const input = inputs.current[field];
    const start = input?.selectionStart ?? current.length;
    const end = input?.selectionEnd ?? current.length;
    updateField(field, `${current.slice(0, start)}${token}${current.slice(end)}`);
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Tokens</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Template tokens">
          {TOKENS.map(({ token, hint }) => (
            <button
              key={token}
              type="button"
              title={hint}
              className="btn btn-xs btn-outline font-mono"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insertToken(token)}
            >
              {token}
            </button>
          ))}
        </div>
        <span className="text-xs opacity-60">
          Click a token to insert it into the active template input.
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium" htmlFor="naming-separator">
          Separator
        </label>
        <div className="flex items-center gap-2">
          <input
            id="naming-separator"
            type="text"
            className="input input-bordered w-full max-w-xs font-mono"
            value={naming.separator}
            onChange={(event) => persist({ ...naming, separator: event.target.value })}
          />
          {naming.separator !== DEFAULT_SETTINGS.naming.separator ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => persist({ ...naming, separator: DEFAULT_SETTINGS.naming.separator })}
            >
              Reset separator
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-4">
        {TEMPLATE_FIELDS.map(({ field, label, description, sample }) => {
          const id = `naming-template-${field}`;
          const preview = formatGroupName(naming[field], sample, naming.separator);
          return (
            <div key={field} className="rounded-box border border-base-300 p-4">
              <div className="flex flex-col gap-2">
                <div>
                  <label className="text-sm font-medium" htmlFor={id}>
                    {label}
                  </label>
                  <p className="text-xs opacity-60">{description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id={id}
                    ref={(element) => {
                      inputs.current[field] = element;
                    }}
                    type="text"
                    className="input input-bordered w-full max-w-md font-mono"
                    value={naming[field]}
                    onFocus={() => setActiveField(field)}
                    onChange={(event) => updateField(field, event.target.value)}
                  />
                  {naming[field] !== DEFAULT_SETTINGS.naming[field] ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => resetField(field)}
                    >
                      Reset to default
                    </button>
                  ) : null}
                </div>
                <div className="rounded-box bg-base-200 px-3 py-2 text-sm">
                  <span className="opacity-60">Preview: </span>
                  <span className="font-semibold">{preview || '(empty)'}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

export default function NamingTemplatesSection() {
  const { settings, loading, error, updateSettings } = useSettings();

  return (
    <section id="naming" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">Naming Templates</h2>
          <p className="text-sm opacity-70">
            Customize group titles. Changes immediately update existing managed group titles without
            moving or regrouping open tabs.
          </p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        {loading ? (
          <p className="text-sm opacity-70">Loading templates…</p>
        ) : (
          <NamingTemplateEditor initialNaming={settings.naming} updateSettings={updateSettings} />
        )}
      </div>
    </section>
  );
}
