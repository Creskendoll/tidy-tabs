import { useI18n } from '../ui/useI18n';
import { useSettings } from '../ui/useSettings';
import { useTheme } from '../ui/theme';
import DomainRulesSection from './sections/DomainRulesSection';
import GroupedTabsSection from './sections/GroupedTabsSection';
import LocalAiSection from './sections/LocalAiSection';
import NamingTemplatesSection from './sections/NamingTemplatesSection';
import PreferencesSection from './sections/PreferencesSection';
import StrategySection from './sections/StrategySection';

export default function App() {
  const { settings } = useSettings();
  const { t } = useI18n();
  useTheme(settings.theme);

  const navItems = [
    { href: '#strategy', label: t('nav.strategy') },
    { href: '#naming', label: t('nav.naming') },
    { href: '#domains', label: t('nav.domains') },
    { href: '#grouped-tabs', label: t('nav.groupedTabs') },
    { href: '#local-ai', label: t('nav.localAi') },
    { href: '#preferences', label: t('nav.preferences') },
  ];

  return (
    <div className="min-h-screen bg-base-200 text-base-content">
      <header className="border-b border-base-300 bg-base-100">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold">{t('app.optionsTitle')}</h1>
              <p className="text-sm opacity-70">{t('app.optionsSubtitle')}</p>
            </div>
            <span className="badge badge-outline">{t('app.optionsBadge')}</span>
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
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-6">
        <StrategySection />
        <NamingTemplatesSection />
        <DomainRulesSection />
        <GroupedTabsSection />
        <LocalAiSection />
        <PreferencesSection />
      </main>
    </div>
  );
}
