import { type ColorMode, type GroupingStrategy } from '../../shared/types';
import { ColorPicker } from '../../ui/ColorPicker';
import { useI18n } from '../../ui/useI18n';
import { useSettings } from '../../ui/useSettings';

const STRATEGIES: Array<{
  id: GroupingStrategy;
  labelKey: string;
  descriptionKey: string;
}> = [
  {
    id: 'subdirectory',
    labelKey: 'strategy.subdirectory',
    descriptionKey: 'strategy.subdirectoryDescription',
  },
  {
    id: 'domain',
    labelKey: 'strategy.domain',
    descriptionKey: 'strategy.domainDescription',
  },
  {
    id: 'category',
    labelKey: 'strategy.category',
    descriptionKey: 'strategy.categoryDescription',
  },
];

const COLOR_MODES: Array<{ id: ColorMode; labelKey: string }> = [
  { id: 'deterministic', labelKey: 'colorMode.deterministic' },
  { id: 'round-robin', labelKey: 'colorMode.roundRobin' },
  { id: 'fixed', labelKey: 'colorMode.fixed' },
];

export default function StrategySection() {
  const { settings, error, updateSettings } = useSettings();
  const { t } = useI18n();

  return (
    <section id="strategy" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">{t('strategy.title')}</h2>
          <p className="text-sm opacity-70">{t('strategy.subtitle')}</p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-3">
          {STRATEGIES.map((strategy) => {
            const active = settings.strategy === strategy.id;
            return (
              <button
                key={strategy.id}
                type="button"
                aria-pressed={active}
                className={`card card-border text-left transition ${
                  active ? 'border-primary bg-primary/10' : 'hover:border-base-content/30'
                }`}
                onClick={() => void updateSettings({ strategy: strategy.id })}
              >
                <div className="card-body gap-1 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{t(strategy.labelKey)}</span>
                    {active ? (
                      <span className="badge badge-primary badge-sm">{t('common.active')}</span>
                    ) : null}
                  </div>
                  <p className="text-xs opacity-70">{t(strategy.descriptionKey)}</p>
                </div>
              </button>
            );
          })}
        </div>

        {settings.strategy === 'category' ? (
          <p className="text-xs opacity-70">{t('strategy.categoryExplanation')}</p>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('strategy.minTabsLabel')}</span>
            <input
              type="number"
              min={2}
              step={1}
              className="input input-bordered w-full"
              value={settings.minTabsPerGroup}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isInteger(value) && value >= 2) {
                  void updateSettings({ minTabsPerGroup: value });
                }
              }}
            />
            <span className="text-xs opacity-60">{t('strategy.minTabsHint')}</span>
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('strategy.respectSubdomains')}</span>
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="toggle toggle-primary"
                aria-label={t('strategy.respectSubdomains')}
                checked={settings.respectSubdomains}
                onChange={(event) =>
                  void updateSettings({ respectSubdomains: event.target.checked })
                }
              />
              <span className="text-sm">
                {settings.respectSubdomains
                  ? t('strategy.respectSubdomainsOn')
                  : t('strategy.respectSubdomainsOff')}
              </span>
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="font-medium">{t('strategy.colorMode')}</h3>
          <div className="flex flex-wrap gap-2">
            {COLOR_MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                aria-pressed={settings.colorMode === mode.id}
                className={`btn btn-sm ${
                  settings.colorMode === mode.id ? 'btn-primary' : 'btn-outline'
                }`}
                onClick={() => void updateSettings({ colorMode: mode.id })}
              >
                {t(mode.labelKey)}
              </button>
            ))}
          </div>

          {settings.colorMode === 'fixed' ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm opacity-70">{t('strategy.fixedColor')}</span>
              <ColorPicker
                value={settings.fixedColor}
                onChange={(color) => void updateSettings({ fixedColor: color })}
                ariaLabel={t('strategy.fixedColorAria')}
                showLabel
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
