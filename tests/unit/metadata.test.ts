import { describe, expect, it, vi } from 'vitest';
import { extractPathTokens, extractTabSignals } from '../../src/background/metadata';

describe('CP4.1 script-free tab signal extractor', () => {
  it('extracts normalized domain, path tokens, and sanitized title from a tab', () => {
    const signals = extractTabSignals({
      url: 'https://docs.example.co.uk/api/v2?token=1#top',
      title: '  API\u0000\tDocs   &   Reference  ',
    });
    expect(signals).toEqual({
      normalizedUrl: 'https://docs.example.co.uk/api/v2',
      hostname: 'docs.example.co.uk',
      registrableDomain: 'example.co.uk',
      domainWithoutSuffix: 'example',
      publicSuffix: 'co.uk',
      subdomain: 'docs',
      pathTokens: ['api', 'v2'],
      title: 'API Docs & Reference',
    });
  });

  it('handles encoded path segments and missing titles', () => {
    expect(
      extractTabSignals({ url: 'https://example.com/my%20page/next', title: undefined }),
    ).toMatchObject({
      pathTokens: ['my page', 'next'],
      title: '',
    });
    expect(extractPathTokens('/a//b/')).toEqual(['a', 'b']);
  });

  it('returns null cleanly for missing, empty, or ineligible URLs', () => {
    const executeScript = vi.fn<() => void>();
    vi.stubGlobal('chrome', { scripting: { executeScript } });

    expect(extractTabSignals(undefined)).toBeNull();
    expect(extractTabSignals(null)).toBeNull();
    expect(extractTabSignals({ url: undefined, title: 'Restricted host' })).toBeNull();
    expect(extractTabSignals({ url: '', title: '' })).toBeNull();
    expect(extractTabSignals({ url: 'chrome://extensions', title: 'Extensions' })).toBeNull();
    expect(extractTabSignals({ url: 'about:blank', title: 'New Tab' })).toBeNull();
    expect(extractTabSignals({ url: 'file:///tmp/index.html', title: 'Local' })).toBeNull();
    expect(
      extractTabSignals({ url: 'chrome-extension://abc/popup.html', title: 'Popup' }),
    ).toBeNull();
    expect(extractTabSignals({ url: 'not a url', title: 'Broken' })).toBeNull();
    expect(executeScript).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});
