import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  BUILTIN_CATEGORIES,
} from '../../src/shared/types';
import type { WindowGroupSnapshot } from '../../src/shared/messages';

let mockSettings: ExtensionSettings = DEFAULT_SETTINGS;

vi.mock('../../src/ui/useSettings', () => ({
  useSettings: () => ({
    settings: mockSettings,
    loading: false,
    error: null,
    updateSettings: async (patch: Partial<ExtensionSettings>) => {
      mockSettings = { ...mockSettings, ...patch };
      return mockSettings;
    },
  }),
  sendBackgroundRequest: async () => ({
    ok: false,
    error: { code: 'INTERNAL_ERROR', message: 'Extension messaging is unavailable.' },
  }),
}));

import DomainRulesSection from '../../src/options/sections/DomainRulesSection';
import GroupedTabsSection from '../../src/options/sections/GroupedTabsSection';

beforeEach(() => {
  mockSettings = DEFAULT_SETTINGS;
});

describe('GroupedTabsSection color indicators and badges', () => {
  it('renders one left-side ColorPicker and no Tidy Tabs badge for managed groups', () => {
    const snapshot: WindowGroupSnapshot = {
      windowId: 1,
      groups: [
        {
          groupId: 200,
          title: 'Example',
          color: 'blue',
          collapsed: false,
          managedByTidyTabs: true,
          groupKey: 'domain:example.com',
          defaultTitle: 'Example',
          tabs: [],
        },
      ],
      ungroupedEligibleCount: 0,
    };

    const html = renderToStaticMarkup(
      createElement(GroupedTabsSection, { initialSnapshot: snapshot }),
    );

    const colorPickers = html.match(/aria-expanded="false"/g) ?? [];
    expect(colorPickers).toHaveLength(1);
    expect(html).not.toContain('h-3 w-3 rounded-full');
    expect(html).not.toContain('>Tidy Tabs<');
    expect(html).not.toContain('badge-primary');

    const pickerIndex = html.indexOf('aria-expanded="false"');
    const titleIndex = html.indexOf('aria-label="Group title"');
    expect(pickerIndex).toBeGreaterThan(-1);
    expect(titleIndex).toBeGreaterThan(pickerIndex);
  });

  it('renders one static left color dot and a User group badge for user-created groups', () => {
    const snapshot: WindowGroupSnapshot = {
      windowId: 1,
      groups: [
        {
          groupId: 500,
          title: 'Manual',
          color: 'grey',
          collapsed: false,
          managedByTidyTabs: false,
          tabs: [],
        },
      ],
      ungroupedEligibleCount: 0,
    };

    const html = renderToStaticMarkup(
      createElement(GroupedTabsSection, { initialSnapshot: snapshot }),
    );

    expect(html.match(/h-3 w-3 rounded-full/g)).toHaveLength(1);
    expect(html).not.toContain('aria-expanded="false"');
    expect(html).toContain('User group');
    expect(html).not.toContain('>Tidy Tabs<');
    expect(html).not.toContain('badge-primary');
  });
});

describe('DomainRulesSection built-in category colors', () => {
  it('renders an interactive ColorPicker for all 12 built-in categories without Delete buttons', () => {
    const html = renderToStaticMarkup(createElement(DomainRulesSection));

    expect(BUILTIN_CATEGORIES).toHaveLength(12);
    const builtInRows = html.split('<tr>').filter((row) => row.includes('>Built-in<'));
    expect(builtInRows).toHaveLength(12);
    for (const row of builtInRows) {
      expect(row).toContain('aria-expanded="false"');
      expect(row).not.toContain('>Delete<');
      expect(row).not.toContain('>Reset<');
    }
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(13);
  });

  it('shows Reset only for modified built-in categories and not for custom categories', () => {
    mockSettings = {
      ...DEFAULT_SETTINGS,
      categories: [
        ...DEFAULT_SETTINGS.categories.map((category) =>
          category.id === 'development' ? { ...category, color: 'orange' as const } : category,
        ),
        { id: 'custom-gaming', builtIn: false, customLabel: 'Gaming', color: 'orange' },
      ],
    };
    const html = renderToStaticMarkup(createElement(DomainRulesSection));
    const rows = html.split('<tr>');
    const developmentRow =
      rows.find((row) => row.includes('>Development<') && row.includes('>Built-in<')) ?? '';
    const customRow = rows.find((row) => row.includes('value="Gaming"')) ?? '';

    expect(developmentRow).toContain('>Reset<');
    expect(developmentRow).toContain('flex items-center gap-2');
    expect(customRow).not.toContain('>Reset<');
    expect(html.match(/>Reset</g)).toHaveLength(1);
  });

  it('hides Reset for every built-in category once its canonical default color is stored', () => {
    mockSettings = {
      ...DEFAULT_SETTINGS,
      categories: DEFAULT_SETTINGS.categories.map((category) =>
        category.id === 'development' ? { ...category, color: 'purple' as const } : category,
      ),
    };
    const html = renderToStaticMarkup(createElement(DomainRulesSection));
    expect(html).not.toContain('>Reset<');
  });
});
