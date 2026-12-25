import type { BackgroundRequest, BackgroundResponse, ShortcutInfo } from '../shared/messages';
import type { AiAvailabilityStatus } from '../shared/messages';
import { CHROME_GROUP_COLORS, type ManagedGroupRecord } from '../shared/types';
import {
  clearAiCache,
  deleteAiCacheEntry,
  listAiCacheEntries,
  overrideAiCacheEntry,
} from './ai/cache';
import type { CategoryAiProvider } from './ai/provider';
import {
  dissolveSmallManagedGroups,
  getAiProvider,
  getWindowSnapshot,
  groupWindowNow,
  refreshManagedGroupTitles,
  resetAiProvider as resetExecutorAiProvider,
  resolveWindowId,
  setAiProvider as setExecutorAiProvider,
  withWindowLock,
} from './executor';
import { getManagedGroups, removeManagedGroup, updateManagedGroup } from './managedGroups';
import { getSettings, updateSettings } from './storage';

interface ActiveAiDownload {
  controller: AbortController;
  progress: number;
}

let activeAiDownload: ActiveAiDownload | null = null;

export function setAiProvider(provider: CategoryAiProvider): void {
  activeAiDownload?.controller.abort();
  activeAiDownload = null;
  setExecutorAiProvider(provider);
}

export function resetAiProvider(): void {
  activeAiDownload?.controller.abort();
  activeAiDownload = null;
  resetExecutorAiProvider();
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function sortCacheEntries(
  entries: Awaited<ReturnType<typeof listAiCacheEntries>>,
): Awaited<ReturnType<typeof listAiCacheEntries>> {
  return entries.sort(
    (left, right) => right.updatedAt - left.updatedAt || left.domain.localeCompare(right.domain),
  );
}

async function getManagedRecord(groupId: number): Promise<ManagedGroupRecord | undefined> {
  const records = await getManagedGroups();
  const key = String(groupId);
  if (!Object.prototype.hasOwnProperty.call(records, key)) return undefined;
  return records[key];
}

function groupNotManaged(groupId: number): BackgroundResponse {
  return {
    ok: false,
    error: {
      code: 'GROUP_NOT_MANAGED',
      message: `Group ${groupId} is not managed by Tidy Tabs.`,
    },
  };
}

function toTabIds(ids: number[]): number | [number, ...number[]] {
  return ids.length === 1 ? ids[0]! : (ids as [number, ...number[]]);
}

export async function handleMessage(request: BackgroundRequest): Promise<BackgroundResponse> {
  try {
    switch (request.type) {
      case 'GET_SETTINGS':
        return { ok: true, data: await getSettings() };
      case 'UPDATE_SETTINGS': {
        const patch = request.patch ?? {};
        if (
          patch.minTabsPerGroup !== undefined &&
          (!Number.isInteger(patch.minTabsPerGroup) || patch.minTabsPerGroup < 2)
        ) {
          return {
            ok: false,
            error: {
              code: 'INVALID_SETTINGS',
              message: 'minTabsPerGroup must be an integer >= 2.',
            },
          };
        }
        try {
          const settings = await updateSettings(patch);
          if (patch.naming !== undefined || patch.locale !== undefined) {
            await refreshManagedGroupTitles(settings);
          }
          return { ok: true, data: settings };
        } catch (error) {
          if (error instanceof RangeError) {
            return {
              ok: false,
              error: { code: 'INVALID_SETTINGS', message: error.message },
            };
          }
          throw error;
        }
      }
      case 'GROUP_NOW': {
        const windowId = await resolveWindowId(request.windowId);
        if (windowId === null) {
          return {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'No active window found.' },
          };
        }
        return groupWindowNow(windowId);
      }
      case 'GET_WINDOW_SNAPSHOT': {
        const windowId = await resolveWindowId(request.windowId);
        if (windowId === null) {
          return {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'No active window found.' },
          };
        }
        return { ok: true, data: await getWindowSnapshot(windowId) };
      }
      case 'RENAME_MANAGED_GROUP': {
        const record = await getManagedRecord(request.groupId);
        if (!record) return groupNotManaged(request.groupId);
        let defaultTitle = record.defaultTitle;
        if (defaultTitle === undefined) {
          const liveGroups = await chrome.tabGroups.query({ windowId: record.windowId });
          defaultTitle = liveGroups.find((group) => group.id === request.groupId)?.title ?? '';
        }
        const updated = await chrome.tabGroups.update(request.groupId, { title: request.title });
        const customTitle = request.title !== defaultTitle;
        await updateManagedGroup(request.groupId, { defaultTitle, customTitle });
        return { ok: true, data: updated };
      }
      case 'RECOLOR_MANAGED_GROUP': {
        if (!(CHROME_GROUP_COLORS as readonly string[]).includes(request.color)) {
          return {
            ok: false,
            error: { code: 'INVALID_SETTINGS', message: 'Invalid group color.' },
          };
        }
        const record = await getManagedRecord(request.groupId);
        if (!record) return groupNotManaged(request.groupId);
        const updated = await chrome.tabGroups.update(request.groupId, { color: request.color });
        return { ok: true, data: updated };
      }
      case 'UNGROUP_TAB': {
        let tab: chrome.tabs.Tab;
        try {
          tab = await chrome.tabs.get(request.tabId);
        } catch {
          return {
            ok: false,
            error: { code: 'TAB_NOT_FOUND', message: `Tab ${request.tabId} not found.` },
          };
        }
        const groupId = tab.groupId ?? -1;
        if (groupId < 0) return { ok: true, data: null };
        const record = await getManagedRecord(groupId);
        if (!record) return groupNotManaged(groupId);
        const settings = await getSettings();
        const windowId = tab.windowId ?? record.windowId;
        return withWindowLock(windowId, async () => {
          await chrome.tabs.ungroup(request.tabId);
          await dissolveSmallManagedGroups(windowId, settings.minTabsPerGroup, [groupId]);
          return { ok: true, data: null };
        });
      }
      case 'DISSOLVE_MANAGED_GROUP': {
        const record = await getManagedRecord(request.groupId);
        if (!record) return groupNotManaged(request.groupId);
        return withWindowLock(record.windowId, async () => {
          const current = await getManagedRecord(request.groupId);
          if (!current) return groupNotManaged(request.groupId);
          const groupTabs = await chrome.tabs.query({ groupId: request.groupId });
          const ids = groupTabs
            .map((tab) => tab.id)
            .filter((id): id is number => typeof id === 'number');
          if (ids.length > 0) await chrome.tabs.ungroup(toTabIds(ids));
          await removeManagedGroup(request.groupId);
          return { ok: true, data: null };
        });
      }
      case 'FOCUS_TAB': {
        try {
          await chrome.tabs.update(request.tabId, { active: true });
        } catch {
          return {
            ok: false,
            error: { code: 'TAB_NOT_FOUND', message: `Tab ${request.tabId} not found.` },
          };
        }
        await chrome.windows.update(request.windowId, { focused: true });
        return { ok: true, data: null };
      }
      case 'GET_AI_STATUS': {
        if (activeAiDownload) {
          const status: AiAvailabilityStatus = {
            state: 'downloading',
            downloadProgress: activeAiDownload.progress,
          };
          return { ok: true, data: status };
        }
        return { ok: true, data: await getAiProvider().getAvailability() };
      }
      case 'ENABLE_AI_AND_DOWNLOAD': {
        const provider = getAiProvider();
        if (activeAiDownload) {
          const status: AiAvailabilityStatus = {
            state: 'downloading',
            downloadProgress: activeAiDownload.progress,
          };
          return { ok: true, data: status };
        }
        const status = await provider.getAvailability();
        if (status.state === 'unavailable') {
          await updateSettings({ ai: { enabled: false } });
          return {
            ok: false,
            error: {
              code: 'AI_UNAVAILABLE',
              message: status.reason ?? 'Chrome Built-in AI is unavailable.',
            },
          };
        }
        if (status.state === 'available') {
          await updateSettings({ ai: { enabled: true } });
          return { ok: true, data: { state: 'available' } };
        }

        const download: ActiveAiDownload = { controller: new AbortController(), progress: 0 };
        activeAiDownload = download;
        try {
          await provider.ensureModelReady((progress) => {
            if (activeAiDownload === download) download.progress = clampProgress(progress);
          }, download.controller.signal);
          if (download.controller.signal.aborted) {
            throw new Error('AI model download cancelled.');
          }
          if (activeAiDownload === download) activeAiDownload = null;
          await updateSettings({ ai: { enabled: true } });
          return { ok: true, data: { state: 'available' } };
        } catch (error) {
          if (activeAiDownload === download) activeAiDownload = null;
          await updateSettings({ ai: { enabled: false } });
          const message = download.controller.signal.aborted
            ? 'AI model download cancelled.'
            : error instanceof Error
              ? error.message
              : 'AI model download failed.';
          return { ok: false, error: { code: 'AI_DOWNLOAD_FAILED', message } };
        }
      }
      case 'CANCEL_AI_DOWNLOAD': {
        const download = activeAiDownload;
        activeAiDownload = null;
        download?.controller.abort();
        await updateSettings({ ai: { enabled: false } });
        const status = await getAiProvider().getAvailability();
        return { ok: true, data: status };
      }
      case 'GET_AI_CACHE': {
        return { ok: true, data: sortCacheEntries(await listAiCacheEntries()) };
      }
      case 'UPDATE_AI_CACHE_ENTRY': {
        const domain = request.domain.trim().toLowerCase();
        if (!domain) {
          return {
            ok: false,
            error: { code: 'INVALID_SETTINGS', message: 'Domain must not be empty.' },
          };
        }
        const settings = await getSettings();
        if (
          request.categoryId !== null &&
          !settings.categories.some((category) => category.id === request.categoryId)
        ) {
          return {
            ok: false,
            error: {
              code: 'INVALID_SETTINGS',
              message: `Unknown category: ${request.categoryId}`,
            },
          };
        }
        const entry = await overrideAiCacheEntry(domain, request.categoryId);
        return { ok: true, data: entry };
      }
      case 'DELETE_AI_CACHE_ENTRY': {
        await deleteAiCacheEntry(request.domain);
        return { ok: true, data: null };
      }
      case 'CLEAR_AI_CACHE': {
        await clearAiCache();
        return { ok: true, data: null };
      }
      case 'GET_SHORTCUTS': {
        const commands = await chrome.commands.getAll();
        const shortcuts: ShortcutInfo[] = commands.map((command) => ({
          name: command.name ?? '',
          description: command.description ?? '',
          shortcut: command.shortcut ?? '',
        }));
        return { ok: true, data: shortcuts };
      }
      default:
        return {
          ok: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: `Unsupported request type: ${(request as { type: string }).type}`,
          },
        };
    }
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'Unexpected error.',
      },
    };
  }
}

export function registerRouter(): void {
  chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (
      message === null ||
      typeof message !== 'object' ||
      typeof (message as { type?: unknown }).type !== 'string'
    ) {
      return false;
    }
    void handleMessage(message as BackgroundRequest).then(sendResponse);
    return true;
  });
}
