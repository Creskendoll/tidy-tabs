import type { GroupingStrategy } from '../shared/types';
import { useI18n } from '../ui/useI18n';
import { useSettings } from '../ui/useSettings';
import { useTheme } from '../ui/theme';
import DomainRulesSection from './sections/DomainRulesSection';
import GroupedTabsSection from './sections/GroupedTabsSection';
import LocalAiSection from './sections/LocalAiSection';
import NamingTemplatesSection from './sections/NamingTemplatesSection';
import PreferencesSection from './sections/PreferencesSection';
import StrategySection from './sections/StrategySection';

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

function StrategyIcon({ strategy }: { strategy: GroupingStrategy }) {
  const iconProps = {
    className: 'h-4 w-4 shrink-0',
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  } as const;

  if (strategy === 'subdirectory') {
    return (
      <svg {...iconProps}>
        <path d="M2.5 4.5a1 1 0 0 1 1-1h2.8l1.4 1.6h4.8a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" />
        <path d="M6 9h4" />
      </svg>
    );
  }
  if (strategy === 'domain') {
    return (
      <svg {...iconProps}>
        <circle cx="8" cy="8" r="5.5" />
        <path d="M2.5 8h11" />
        <path d="M8 2.5c1.8 1.7 1.8 9.3 0 11" />
        <path d="M8 2.5c-1.8 1.7-1.8 9.3 0 11" />
      </svg>
    );
  }
  return (
    <svg {...iconProps}>
      <path d="M2.5 3.5a1 1 0 0 1 1-1h3.7l6.3 6.3a1 1 0 0 1 0 1.4l-3.3 3.3a1 1 0 0 1-1.4 0L2.5 7.2z" />
      <circle cx="5.5" cy="5.5" r="0.9" />
    </svg>
  );
}

export default function App() {
  const { settings, updateSettings } = useSettings();
  const { t } = useI18n();
  useTheme(settings.theme);

  const logoUrl =
    typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('icons/icon.svg')
      : '/icons/icon.svg';
  const showCategoryOnly = settings.strategy === 'category';

  const navItems = [
    { href: '#strategy', label: t('nav.strategy') },
    { href: '#naming', label: t('nav.naming') },
    ...(showCategoryOnly
      ? [
          { href: '#domains', label: t('nav.domains') },
          { href: '#local-ai', label: t('nav.localAi') },
        ]
      : []),
    { href: '#grouped-tabs', label: t('nav.groupedTabs') },
    { href: '#preferences', label: t('nav.preferences') },
  ];

  return (
    <div className="min-h-screen bg-base-200 text-base-content">
      <header className="sticky top-0 z-30 border-b border-base-300 bg-base-100/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <img src={logoUrl} alt="" width={32} height={32} className="h-8 w-8 shrink-0" />
            <div>
              <h1 className="text-2xl font-bold">{t('app.optionsTitle')}</h1>
              <p className="text-sm opacity-70">{t('app.optionsSubtitle')}</p>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label={t('strategy.title')}>
            {STRATEGIES.map((strategy) => {
              const active = settings.strategy === strategy.id;
              return (
                <button
                  key={strategy.id}
                  type="button"
                  aria-pressed={active}
                  title={t(strategy.descriptionKey)}
                  className={`card card-border flex-row cursor-pointer items-center justify-center gap-2 p-3 text-center text-sm font-semibold transition ${
                    active
                      ? 'border-primary bg-primary/10'
                      : 'hover:border-base-content/30 hover:bg-base-200'
                  }`}
                  onClick={() => void updateSettings({ strategy: strategy.id })}
                >
                  <StrategyIcon strategy={strategy.id} />
                  {t(strategy.labelKey)}
                </button>
              );
            })}
          </div>
          <nav aria-label={t('app.navAria')} className="flex flex-wrap gap-2">
            {navItems.map((item) => (
              <a key={item.href} href={item.href} className="btn btn-ghost btn-sm">
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-6 [&>section]:scroll-mt-44">
        <StrategySection />
        <NamingTemplatesSection />
        {showCategoryOnly ? <DomainRulesSection /> : null}
        {showCategoryOnly ? <LocalAiSection /> : null}
        <GroupedTabsSection />
        <PreferencesSection />
      </main>
    </div>
  );
}
