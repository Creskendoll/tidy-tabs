import {
  CHROME_GROUP_COLORS,
  type ChromeGroupColor,
  type ColorMode,
  type GroupingStrategy,
} from '../../shared/types';
import { useSettings } from '../../ui/useSettings';

const STRATEGIES: Array<{ id: GroupingStrategy; label: string; description: string }> = [
  {
    id: 'subdirectory',
    label: 'Subdirectory',
    description: 'Group tabs by the deepest shared path segment on a site.',
  },
  {
    id: 'domain',
    label: 'Base Domain',
    description: 'Group tabs that share the same registrable domain.',
  },
  {
    id: 'category',
    label: 'Site Category',
    description: 'Group tabs by category using domain rules and site signals.',
  },
];

const COLOR_MODES: Array<{ id: ColorMode; label: string }> = [
  { id: 'deterministic', label: 'Deterministic' },
  { id: 'round-robin', label: 'Round-robin' },
  { id: 'fixed', label: 'Fixed' },
];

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

export default function StrategySection() {
  const { settings, error, updateSettings } = useSettings();

  return (
    <section id="strategy" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">Strategy &amp; Parameters</h2>
          <p className="text-sm opacity-70">
            Choose how Tidy Tabs decides which tabs belong together.
          </p>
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
                    <span className="font-semibold">{strategy.label}</span>
                    {active ? <span className="badge badge-primary badge-sm">Active</span> : null}
                  </div>
                  <p className="text-xs opacity-70">{strategy.description}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium">Minimum tabs per group</span>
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
            <span className="text-xs opacity-60">
              A group needs at least this many tabs (2 or more).
            </span>
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Respect subdomains</span>
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="toggle toggle-primary"
                aria-label="Respect subdomains"
                checked={settings.respectSubdomains}
                onChange={(event) =>
                  void updateSettings({ respectSubdomains: event.target.checked })
                }
              />
              <span className="text-sm">
                {settings.respectSubdomains
                  ? 'Subdomains are grouped separately'
                  : 'Subdomains are merged into the base domain'}
              </span>
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="font-medium">Group color mode</h3>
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
                {mode.label}
              </button>
            ))}
          </div>

          {settings.colorMode === 'fixed' ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm opacity-70">Fixed color</span>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Fixed group color">
                {CHROME_GROUP_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`${color} color`}
                    title={color}
                    aria-pressed={settings.fixedColor === color}
                    className={`btn btn-circle btn-xs h-7 w-7 min-h-0 border-2 ${
                      settings.fixedColor === color ? 'border-base-content' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: COLOR_HEX[color] }}
                    onClick={() => void updateSettings({ fixedColor: color })}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
