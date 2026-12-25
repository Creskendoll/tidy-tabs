import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import manifest from '../../public/manifest.json';
import OptionsApp from '../../src/options/App';
import PopupApp from '../../src/popup/App';

describe('CP0 loadable shell', () => {
  it('defines the MV3 manifest', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['tabs', 'tabGroups', 'storage', 'scripting']);
    expect(manifest.optional_host_permissions).toEqual(['<all_urls>']);
    expect(manifest.background).toEqual({ service_worker: 'background.js', type: 'module' });
    expect(manifest.action.default_popup).toBe('src/popup/index.html');
    expect(manifest.options_page).toBe('src/options/index.html');
    expect(manifest.commands['group-tabs-now'].suggested_key.default).toBe('Alt+Shift+G');
    expect(manifest.commands['toggle-auto-grouping'].suggested_key.default).toBe('Alt+Shift+A');
  });

  it('renders popup and options placeholders', () => {
    const popup = renderToStaticMarkup(createElement(PopupApp));
    expect(popup).toContain('Tidy Tabs');
    expect(popup).toContain('Advanced Settings');

    const options = renderToStaticMarkup(createElement(OptionsApp));
    expect(options).toContain('Tidy Tabs Settings');
  });
});
