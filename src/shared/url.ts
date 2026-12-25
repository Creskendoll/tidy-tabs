import { parse } from 'tldts';

export interface ParsedTabUrl {
  normalizedUrl: string;
  hostname: string;
  registrableDomain: string;
  domainWithoutSuffix: string;
  publicSuffix: string;
  subdomain: string;
  pathname: string;
}

export function isEligibleUrl(url: string | undefined | null): url is string {
  if (typeof url !== 'string' || url.length === 0) return false;
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function normalizeUrl(url: string | undefined | null): string | null {
  if (!isEligibleUrl(url)) return null;
  const parsed = new URL(url);
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

export function parseTabUrl(url: string | undefined | null): ParsedTabUrl | null {
  if (!isEligibleUrl(url)) return null;
  const normalizedUrl = normalizeUrl(url);
  if (!normalizedUrl) return null;

  const urlObj = new URL(normalizedUrl);
  const hostname = urlObj.hostname.toLowerCase();
  const result = parse(normalizedUrl, { allowPrivateDomains: false });

  if (result.isIp === true || hostname === 'localhost' || !result.domain) {
    return {
      normalizedUrl,
      hostname,
      registrableDomain: hostname,
      domainWithoutSuffix: hostname,
      publicSuffix: '',
      subdomain: '',
      pathname: urlObj.pathname,
    };
  }

  return {
    normalizedUrl,
    hostname,
    registrableDomain: result.domain.toLowerCase(),
    domainWithoutSuffix: (result.domainWithoutSuffix ?? hostname).toLowerCase(),
    publicSuffix: (result.publicSuffix ?? '').toLowerCase(),
    subdomain: (result.subdomain ?? '').toLowerCase(),
    pathname: urlObj.pathname,
  };
}
