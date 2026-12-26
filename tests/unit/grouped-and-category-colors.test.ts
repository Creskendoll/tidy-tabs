import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import DomainRulesSection from '../../src/options/sections/DomainRulesSection';
import GroupedTabsSection from '../../src/options/sections/GroupedTabsSection';
import { BUILTIN_CATEGORIES } from '../../src/shared/categories';
import type { WindowGroupSnapshot } from '../../src/shared/messages';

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
    }
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(13);
  });
});
