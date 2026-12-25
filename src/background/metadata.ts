import { buildTabSignals } from '../shared/categories';
import type { TabSignals } from '../shared/types';

export type { TabSignals };
export { extractPathTokens, sanitizeTabTitle } from '../shared/categories';

/**
 * Extracts classification signals strictly from tab.url and tab.title.
 * Never runs chrome.scripting or injects content scripts; returns null for
 * missing, empty, or ineligible URLs (including runtime_blocked_hosts tabs).
 */
export function extractTabSignals(
  tab: Pick<chrome.tabs.Tab, 'url' | 'title'> | null | undefined,
): TabSignals | null {
  if (!tab || typeof tab !== 'object') return null;
  try {
    return buildTabSignals(tab.url, tab.title);
  } catch {
    return null;
  }
}
