import { describe, expect, it } from 'vitest';
import { isEligibleUrl, normalizeUrl, parseTabUrl } from '../../src/shared/url';

describe('URL eligibility and normalization', () => {
  it('accepts only http and https URLs', () => {
    expect(isEligibleUrl('https://example.com')).toBe(true);
    expect(isEligibleUrl('http://example.com/a?b=1#c')).toBe(true);
    expect(isEligibleUrl('http://localhost:3000/x')).toBe(true);
    expect(isEligibleUrl('https://127.0.0.1:8080/x')).toBe(true);

    expect(isEligibleUrl(undefined)).toBe(false);
    expect(isEligibleUrl(null)).toBe(false);
    expect(isEligibleUrl('')).toBe(false);
    expect(isEligibleUrl('chrome://extensions')).toBe(false);
    expect(isEligibleUrl('chrome-extension://abc/page.html')).toBe(false);
    expect(isEligibleUrl('about:blank')).toBe(false);
    expect(isEligibleUrl('devtools://devtools/bundled/inspector.html')).toBe(false);
    expect(isEligibleUrl('file:///tmp/index.html')).toBe(false);
    expect(isEligibleUrl('edge://settings')).toBe(false);
    expect(isEligibleUrl('brave://settings')).toBe(false);
    expect(isEligibleUrl('view-source:https://example.com')).toBe(false);
    expect(isEligibleUrl('javascript:alert(1)')).toBe(false);
    expect(isEligibleUrl('not a url')).toBe(false);
    expect(isEligibleUrl('http://')).toBe(false);
  });

  it('strips query and hash during normalization', () => {
    expect(normalizeUrl('https://example.com/a?x=1#top')).toBe('https://example.com/a');
    expect(normalizeUrl('https://example.com/?x=1#top')).toBe('https://example.com/');
    expect(normalizeUrl('chrome://extensions')).toBeNull();
  });

  it('parses multi-part public suffixes with tldts and strips query/hash', () => {
    const parsed = parseTabUrl('https://www.bbc.co.uk/news/world?ref=1#top');
    expect(parsed).not.toBeNull();
    expect(parsed).toMatchObject({
      normalizedUrl: 'https://www.bbc.co.uk/news/world',
      hostname: 'www.bbc.co.uk',
      registrableDomain: 'bbc.co.uk',
      domainWithoutSuffix: 'bbc',
      publicSuffix: 'co.uk',
      subdomain: 'www',
      pathname: '/news/world',
    });
  });

  it('parses standard domains and subdomains', () => {
    expect(parseTabUrl('https://example.de/foo/baz?x=1')).toMatchObject({
      hostname: 'example.de',
      registrableDomain: 'example.de',
      domainWithoutSuffix: 'example',
      publicSuffix: 'de',
      subdomain: '',
      pathname: '/foo/baz',
    });
    expect(parseTabUrl('https://foo.example.de')).toMatchObject({
      hostname: 'foo.example.de',
      registrableDomain: 'example.de',
      domainWithoutSuffix: 'example',
      publicSuffix: 'de',
      subdomain: 'foo',
      pathname: '/',
    });
  });

  it('handles localhost and IP addresses without a public suffix', () => {
    expect(parseTabUrl('http://localhost:3000/path?x=1')).toMatchObject({
      hostname: 'localhost',
      registrableDomain: 'localhost',
      domainWithoutSuffix: 'localhost',
      publicSuffix: '',
      subdomain: '',
      pathname: '/path',
    });
    expect(parseTabUrl('http://127.0.0.1:8080/a')).toMatchObject({
      hostname: '127.0.0.1',
      registrableDomain: '127.0.0.1',
      domainWithoutSuffix: '127.0.0.1',
      publicSuffix: '',
      subdomain: '',
      pathname: '/a',
    });
  });

  it('returns null for missing or ineligible URLs', () => {
    expect(parseTabUrl(undefined)).toBeNull();
    expect(parseTabUrl('')).toBeNull();
    expect(parseTabUrl('chrome://extensions')).toBeNull();
    expect(parseTabUrl('file:///tmp/a')).toBeNull();
  });
});
