import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PopupApp from '../../src/popup/App';
import { DEFAULT_SETTINGS } from '../../src/shared/types';
import type { UseSettingsResult } from '../../src/ui/useSettings';

const mockSettings = vi.hoisted(() => ({
  current: null as unknown as UseSettingsResult,
}));

vi.mock('../../src/ui/useSettings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/ui/useSettings')>();
  return {
    ...actual,
    useSettings: () => mockSettings.current,
  };
});

function renderPopup() {
  return renderToStaticMarkup(createElement(PopupApp));
}

describe('CP2 popup UI', () => {
  beforeEach(() => {
    mockSettings.current = {
      settings: DEFAULT_SETTINGS,
      loading: false,
      error: null,
      updateSettings: async () => null,
    };
  });

  it('renders quick controls safely without a chrome global', () => {
    const html = renderPopup();
    expect(html).toContain('Tidy Tabs');
    expect(html).toContain('Enabled');
    expect(html).toContain('Auto-Grouping');
    expect(html).toContain('Group Tabs Now');
    expect(html).toContain('Subdirectory');
    expect(html).toContain('Advanced Settings');
  });

  it('renders strategy once as an interactive selector with no header badge', () => {
    const html = renderPopup();
    expect(html.match(/>Subdirectory</g)).toHaveLength(1);
    expect(html.match(/>Base Domain</g)).toHaveLength(1);
    expect(html.match(/>Site Category</g)).toHaveLength(1);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
    expect(html).toContain('cursor-pointer');
    expect(html).not.toContain('badge');
  });

  it('omits the Current window summary and renders keyboard shortcuts safely', () => {
    const html = renderPopup();
    expect(html).not.toContain('Current window');
    expect(html).toContain('Keyboard Shortcuts');
  });

  it('keeps strategy selector and Advanced Settings enabled when master is off', () => {
    mockSettings.current = {
      ...mockSettings.current,
      settings: { ...DEFAULT_SETTINGS, enabled: false, autoGrouping: false },
    };
    const html = renderPopup();
    expect(html).toContain('Disabled');
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    expect(html.match(/aria-pressed=/g)).toHaveLength(3);
    expect(html).toContain('Advanced Settings');
  });

  it('waits for settings hydration before mounting live toggle inputs', () => {
    mockSettings.current = {
      ...mockSettings.current,
      loading: true,
      settings: { ...DEFAULT_SETTINGS, autoGrouping: true },
    };
    const html = renderPopup();
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Loading');
    expect(html).not.toContain('type="checkbox"');
  });
});
