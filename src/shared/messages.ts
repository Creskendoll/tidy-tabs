import type { ChromeGroupColor, ExtensionSettings } from './types';

export interface WindowGroupSnapshot {
  windowId: number;
  groups: Array<{
    groupId: number;
    title: string;
    color: ChromeGroupColor;
    collapsed: boolean;
    managedByTidyTabs: boolean;
    groupKey?: string;
    defaultTitle?: string;
    tabs: Array<{
      tabId: number;
      title: string;
      url: string;
      favIconUrl?: string;
      active: boolean;
      pinned: boolean;
    }>;
  }>;
  ungroupedEligibleCount: number;
}

export interface AiAvailabilityStatus {
  state: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  reason?: string;
  downloadProgress?: number; // 0..1 when downloading
}

export interface GroupNowResult {
  windowId: number;
  groupCount: number;
  groupedTabCount: number;
}

export interface ShortcutInfo {
  name: string;
  description: string;
  shortcut: string;
}

export type BackgroundRequest =
  | { type: 'GET_SETTINGS' }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<ExtensionSettings> }
  | { type: 'GROUP_NOW'; windowId?: number }
  | { type: 'GET_WINDOW_SNAPSHOT'; windowId?: number }
  | { type: 'RENAME_MANAGED_GROUP'; groupId: number; title: string }
  | { type: 'RECOLOR_MANAGED_GROUP'; groupId: number; color: ChromeGroupColor }
  | { type: 'UNGROUP_TAB'; tabId: number }
  | { type: 'DISSOLVE_MANAGED_GROUP'; groupId: number }
  | { type: 'FOCUS_TAB'; tabId: number; windowId: number }
  | { type: 'GET_AI_STATUS' }
  | { type: 'ENABLE_AI_AND_DOWNLOAD' }
  | { type: 'CANCEL_AI_DOWNLOAD' }
  | { type: 'GET_AI_CACHE' }
  | { type: 'UPDATE_AI_CACHE_ENTRY'; domain: string; categoryId: string | null }
  | { type: 'DELETE_AI_CACHE_ENTRY'; domain: string }
  | { type: 'CLEAR_AI_CACHE' }
  | { type: 'GET_SHORTCUTS' };

export type BackgroundResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string } };

export type ErrorCode =
  | 'EXTENSION_DISABLED'
  | 'GROUP_NOT_MANAGED'
  | 'GROUP_NOT_FOUND'
  | 'TAB_NOT_FOUND'
  | 'INVALID_SETTINGS'
  | 'AI_UNAVAILABLE'
  | 'AI_DOWNLOAD_FAILED'
  | 'PERMISSION_DENIED'
  | 'INTERNAL_ERROR';
