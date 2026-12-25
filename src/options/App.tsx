import DomainRulesSection from './sections/DomainRulesSection';
import GroupedTabsSection from './sections/GroupedTabsSection';
import LocalAiSection from './sections/LocalAiSection';
import NamingTemplatesSection from './sections/NamingTemplatesSection';
import StrategySection from './sections/StrategySection';

const NAV_ITEMS = [
  { href: '#strategy', label: 'Strategy & Parameters' },
  { href: '#naming', label: 'Naming Templates' },
  { href: '#domains', label: 'Categories by Domain' },
  { href: '#grouped-tabs', label: 'Currently Grouped Tabs' },
  { href: '#local-ai', label: 'Local AI' },
];

export default function App() {
  return (
    <div className="min-h-screen bg-base-200 text-base-content">
      <header className="border-b border-base-300 bg-base-100">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold">Tidy Tabs Settings</h1>
              <p className="text-sm opacity-70">
                Configure grouping strategies, naming, domain overrides, and live tab groups.
              </p>
            </div>
            <span className="badge badge-outline">Options</span>
          </div>
          <nav aria-label="Settings sections" className="flex flex-wrap gap-2">
            {NAV_ITEMS.map((item) => (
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
      </main>
    </div>
  );
}
