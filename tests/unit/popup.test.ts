import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PopupApp from '../../src/popup/App';

describe('CP2 popup UI', () => {
  it('renders quick controls safely without a chrome global', () => {
    const html = renderToStaticMarkup(createElement(PopupApp));
    expect(html).toContain('Tidy Tabs');
    expect(html).toContain('Enabled');
    expect(html).toContain('Auto-Grouping');
    expect(html).toContain('Group Tabs Now');
    expect(html).toContain('Subdirectory');
    expect(html).toContain('Advanced Settings');
  });
});
