import type { ExtensionSettings, GroupPlan, StrategyTab } from '../types';
import { planDomainGroups } from './domain';
import { planSubdirectoryGroups } from './subdirectory';

export function planGroups(tabs: StrategyTab[], settings: ExtensionSettings): GroupPlan {
  switch (settings.strategy) {
    case 'domain':
      return planDomainGroups(tabs, settings);
    case 'subdirectory':
      return planSubdirectoryGroups(tabs, settings);
    case 'category':
      // shortcut: category strategy is wired in CP4.3
      return { groups: [], ungroupedTabIds: tabs.map((tab) => tab.tabId) };
  }
}
