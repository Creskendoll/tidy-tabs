import { useEffect, useRef, useState } from 'react';
import { formatGroupName, type GroupNameContext } from '../../shared/naming';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type GroupingStrategy,
  type NamingTemplates,
} from '../../shared/types';
import { useI18n } from '../../ui/useI18n';
import { useSettings } from '../../ui/useSettings';

const TOKENS = [
  { token: '{domain}', hintKey: 'tokens.domain' },
  { token: '{tld}', hintKey: 'tokens.tld' },
  { token: '{subdomain}', hintKey: 'tokens.subdomain' },
  { token: '{pathSegment}', hintKey: 'tokens.pathSegment' },
  { token: '{category}', hintKey: 'tokens.category' },
  { token: '{count}', hintKey: 'tokens.count' },
  { token: '{sep}', hintKey: 'tokens.sep' },
] as const;

type TemplateField = 'subdirectory' | 'domain' | 'category';

const TEMPLATE_FIELDS: Array<{
  field: TemplateField;
  labelKey: string;
  descriptionKey: string;
  sample: Omit<GroupNameContext, 'category'> & { category?: 'development' | 'entertainment' };
}> = [
  {
    field: 'subdirectory',
    labelKey: 'naming.subdirectoryLabel',
    descriptionKey: 'naming.subdirectoryDescription',
    sample: {
      domain: 'YouTube',
      tld: 'com',
      subdomain: 'www',
      pathSegment: 'Watch',
      category: 'entertainment',
      count: 3,
    },
  },
  {
    field: 'domain',
    labelKey: 'naming.domainLabel',
    descriptionKey: 'naming.domainDescription',
    sample: { domain: 'YouTube', tld: 'com', count: 3 },
  },
  {
    field: 'category',
    labelKey: 'naming.categoryLabel',
    descriptionKey: 'naming.categoryDescription',
    sample: { category: 'development', count: 3 },
  },
];

interface NamingTemplateEditorProps {
  initialNaming: NamingTemplates;
  updateSettings: (patch: Partial<ExtensionSettings>) => Promise<ExtensionSettings | null>;
  strategy?: GroupingStrategy;
}

export function NamingTemplateEditor({
  initialNaming,
  updateSettings,
  strategy,
}: NamingTemplateEditorProps) {
  const { t } = useI18n();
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
    const field = strategy ?? activeField;
    const current = naming[field];
    const input = inputs.current[field];
    const start = input?.selectionStart ?? current.length;
    const end = input?.selectionEnd ?? current.length;
    updateField(field, `${current.slice(0, start)}${token}${current.slice(end)}`);
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('naming.tokens')}</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('naming.tokensAria')}>
          {TOKENS.map(({ token, hintKey }) => (
            <button
              key={token}
              type="button"
              title={t(hintKey)}
              className="btn btn-xs btn-outline font-mono"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insertToken(token)}
            >
              {token}
            </button>
          ))}
        </div>
        <span className="text-xs opacity-60">{t('naming.tokensHint')}</span>
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium" htmlFor="naming-separator">
          {t('naming.separator')}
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
              {t('naming.resetSeparator')}
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-4">
        {(strategy
          ? TEMPLATE_FIELDS.filter(({ field }) => field === strategy)
          : TEMPLATE_FIELDS
        ).map(({ field, labelKey, descriptionKey, sample }) => {
          const id = `naming-template-${field}`;
          const resolvedSample: GroupNameContext = {
            ...sample,
            category: sample.category ? t(`categories.${sample.category}`) : '',
          };
          const preview = formatGroupName(naming[field], resolvedSample, naming.separator);
          return (
            <div key={field} className="rounded-box border border-base-300 p-4">
              <div className="flex flex-col gap-2">
                <div>
                  <label className="text-sm font-medium" htmlFor={id}>
                    {t(labelKey)}
                  </label>
                  <p className="text-xs opacity-60">{t(descriptionKey)}</p>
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
                      {t('naming.resetToDefault')}
                    </button>
                  ) : null}
                </div>
                <div className="rounded-box bg-base-200 px-3 py-2 text-sm">
                  <span className="opacity-60">{t('naming.preview')} </span>
                  <span className="font-semibold">{preview || t('naming.emptyPreview')}</span>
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
  const { t } = useI18n();

  return (
    <section id="naming" className="card card-border scroll-mt-44 bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">{t('naming.title')}</h2>
          <p className="text-sm opacity-70">{t('naming.subtitle')}</p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        {loading ? (
          <p className="text-sm opacity-70">{t('naming.loading')}</p>
        ) : (
          <NamingTemplateEditor
            initialNaming={settings.naming}
            updateSettings={updateSettings}
            strategy={settings.strategy}
          />
        )}
      </div>
    </section>
  );
}
