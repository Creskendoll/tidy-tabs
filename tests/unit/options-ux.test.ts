import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import NamingTemplatesSection, {
  NamingTemplateEditor,
} from '../../src/options/sections/NamingTemplatesSection';
import GroupedTabsSection, {
  normalizeGroupTitle,
  shouldShowReset,
} from '../../src/options/sections/GroupedTabsSection';
import type { WindowGroupSnapshot } from '../../src/shared/messages';
import { CHROME_GROUP_COLORS, DEFAULT_SETTINGS } from '../../src/shared/types';
import { CHROME_COLOR_HEX, ColorPicker, ColorPickerPalette } from '../../src/ui/ColorPicker';

describe('shared ColorPicker', () => {
  it('exposes hex values for all nine Chrome group colors', () => {
    expect(Object.keys(CHROME_COLOR_HEX).sort()).toEqual([...CHROME_GROUP_COLORS].sort());
  });

  it('renders an accessible compact trigger with the selected color', () => {
    const html = renderToStaticMarkup(
      createElement(ColorPicker, {
        value: 'blue',
        ariaLabel: 'Fixed group color',
        showLabel: true,
        onChange: () => undefined,
      }),
    );
    expect(html).toContain('aria-label="Fixed group color"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(CHROME_COLOR_HEX.blue);
    expect(html).toContain('blue');
  });

  it('renders a w-max 3x3 popover with all nine non-overlapping swatches', () => {
    const html = renderToStaticMarkup(
      createElement(ColorPickerPalette, {
        value: 'blue',
        onChange: () => undefined,
      }),
    );
    expect(html).toContain('w-max');
    expect(html).toContain('grid-cols-3');
    expect(html).not.toContain('btn-circle');
    expect(html).toContain('aria-label="Choose color"');
    expect(html.match(/<button/g)).toHaveLength(9);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    for (const color of CHROME_GROUP_COLORS) {
      expect(html).toContain(`aria-label="${color}"`);
      expect(html).toContain(`title="${color}"`);
    }
  });
});

describe('NamingTemplatesSection dirty-only reset controls', () => {
  it('hides reset buttons when naming values match defaults', () => {
    const html = renderToStaticMarkup(
      createElement(NamingTemplateEditor, {
        initialNaming: DEFAULT_SETTINGS.naming,
        updateSettings: async () => null,
        strategy: 'subdirectory',
      }),
    );
    expect(html).not.toContain('Reset separator');
    expect(html).not.toContain('Reset to default');
  });

  it('shows reset buttons only for changed naming values', () => {
    const html = renderToStaticMarkup(
      createElement(NamingTemplateEditor, {
        initialNaming: {
          ...DEFAULT_SETTINGS.naming,
          separator: ' | ',
          domain: '{domain}.{tld}',
        },
        updateSettings: async () => null,
        strategy: 'domain',
      }),
    );
    expect(html).toContain('Reset separator');
    expect(html.match(/Reset to default/g)).toHaveLength(1);
    expect(html).toContain('YouTube.com');
  });

  it('previews relatable YouTube sample data for subdirectory and domain templates', () => {
    const subdirectoryHtml = renderToStaticMarkup(
      createElement(NamingTemplateEditor, {
        initialNaming: DEFAULT_SETTINGS.naming,
        updateSettings: async () => null,
        strategy: 'subdirectory',
      }),
    );
    expect(subdirectoryHtml).toContain('YouTube • Watch');
    expect(subdirectoryHtml).not.toContain('Example • Api');

    const domainHtml = renderToStaticMarkup(
      createElement(NamingTemplateEditor, {
        initialNaming: DEFAULT_SETTINGS.naming,
        updateSettings: async () => null,
        strategy: 'domain',
      }),
    );
    expect(domainHtml).toContain('<span class="font-semibold">YouTube</span>');
  });

  it('describes immediate updates to existing managed group titles', () => {
    const html = renderToStaticMarkup(createElement(NamingTemplatesSection));
    expect(html).toContain('existing managed group titles');
    expect(html).not.toContain('Changes apply to future groupings');
  });
});

describe('GroupedTabsSection inline rename and reset', () => {
  const snapshot: WindowGroupSnapshot = {
    windowId: 1,
    groups: [
      {
        groupId: 200,
        title: 'Custom Title',
        color: 'blue',
        collapsed: false,
        managedByTidyTabs: true,
        groupKey: 'domain:example.com',
        defaultTitle: 'Example',
        tabs: [],
      },
      {
        groupId: 201,
        title: 'Example',
        color: 'green',
        collapsed: false,
        managedByTidyTabs: true,
        groupKey: 'domain:example.org',
        defaultTitle: 'Example',
        tabs: [],
      },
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

  it('removes the Rename button and shows Reset only for changed titles', () => {
    const html = renderToStaticMarkup(
      createElement(GroupedTabsSection, { initialSnapshot: snapshot }),
    );
    expect(html).not.toContain('Rename');
    expect(html.match(/>Reset</g)).toHaveLength(1);
    expect(html).toContain('value="Custom Title"');
    expect(html).toContain('Group color for Custom Title');
  });

  it('normalizes typed titles and ignores whitespace-only titles', () => {
    expect(normalizeGroupTitle('  Custom  ')).toBe('Custom');
    expect(normalizeGroupTitle('   ')).toBeNull();
    expect(normalizeGroupTitle('')).toBeNull();
  });

  it('decides reset visibility from displayed and default titles', () => {
    expect(shouldShowReset('Custom', 'Example')).toBe(true);
    expect(shouldShowReset('Example', 'Example')).toBe(false);
    expect(shouldShowReset('Custom', undefined)).toBe(false);
    expect(shouldShowReset('Custom', '')).toBe(false);
  });
});
