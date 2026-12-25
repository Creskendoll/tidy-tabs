import type { AiCacheEntry } from '../../shared/types';

export const AI_CACHE_KEY = 'tt_ai_cache';

export function normalizeCacheDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/\.$/, '');
}

async function readAiCache(): Promise<Record<string, AiCacheEntry>> {
  const stored = await chrome.storage.local.get(AI_CACHE_KEY);
  const raw = stored[AI_CACHE_KEY];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {};

  const cache: Record<string, AiCacheEntry> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === null || typeof value !== 'object') continue;
    const entry = value as Partial<AiCacheEntry>;
    if (typeof entry.domain !== 'string') continue;
    if (entry.categoryId !== null && typeof entry.categoryId !== 'string') continue;
    if (entry.source !== 'ai' && entry.source !== 'user-override') continue;
    if (typeof entry.updatedAt !== 'number') continue;
    const domain = normalizeCacheDomain(entry.domain || key);
    if (!domain) continue;
    cache[normalizeCacheDomain(key) || domain] = {
      domain,
      categoryId: entry.categoryId,
      source: entry.source,
      updatedAt: entry.updatedAt,
    };
  }
  return cache;
}

async function writeAiCache(cache: Record<string, AiCacheEntry>): Promise<void> {
  await chrome.storage.local.set({ [AI_CACHE_KEY]: cache });
}

export async function getAiCacheEntry(domain: string): Promise<AiCacheEntry | undefined> {
  const key = normalizeCacheDomain(domain);
  if (!key) return undefined;
  const cache = await readAiCache();
  return cache[key];
}

export async function setAiCacheEntry(
  domain: string,
  categoryId: string | null,
  source: AiCacheEntry['source'] = 'ai',
): Promise<AiCacheEntry> {
  const key = normalizeCacheDomain(domain);
  if (!key) throw new Error('Domain must not be empty.');
  const cache = await readAiCache();
  const entry: AiCacheEntry = {
    domain: key,
    categoryId,
    source,
    updatedAt: Date.now(),
  };
  cache[key] = entry;
  await writeAiCache(cache);
  return entry;
}

export async function overrideAiCacheEntry(
  domain: string,
  categoryId: string | null,
): Promise<AiCacheEntry> {
  return setAiCacheEntry(domain, categoryId, 'user-override');
}

export async function deleteAiCacheEntry(domain: string): Promise<void> {
  const key = normalizeCacheDomain(domain);
  if (!key) return;
  const cache = await readAiCache();
  if (!(key in cache)) return;
  delete cache[key];
  await writeAiCache(cache);
}

export async function listAiCacheEntries(): Promise<AiCacheEntry[]> {
  const cache = await readAiCache();
  return Object.values(cache);
}

export async function clearAiCache(): Promise<void> {
  await writeAiCache({});
}
