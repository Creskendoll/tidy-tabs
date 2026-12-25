import { useCallback, useEffect, useState } from 'react';
import type { BackgroundRequest, BackgroundResponse } from '../shared/messages';
import { DEFAULT_SETTINGS, type ExtensionSettings } from '../shared/types';

export const SETTINGS_STORAGE_KEY = 'tt_settings';

function mergeSettings(raw: unknown): ExtensionSettings {
  if (raw === null || typeof raw !== 'object') return DEFAULT_SETTINGS;
  const input = raw as Partial<ExtensionSettings>;
  return {
    ...DEFAULT_SETTINGS,
    ...input,
    naming: { ...DEFAULT_SETTINGS.naming, ...(input.naming ?? {}) },
    ai: { ...DEFAULT_SETTINGS.ai, ...(input.ai ?? {}) },
  };
}

export async function sendBackgroundRequest<T>(
  request: BackgroundRequest,
): Promise<BackgroundResponse<T>> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    return {
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Extension messaging is unavailable.' },
    };
  }
  try {
    return (await chrome.runtime.sendMessage(request)) as BackgroundResponse<T>;
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'Background request failed.',
      },
    };
  }
}

export interface UseSettingsResult {
  settings: ExtensionSettings;
  loading: boolean;
  error: string | null;
  updateSettings: (patch: Partial<ExtensionSettings>) => Promise<ExtensionSettings | null>;
}

function hasChromeRuntime(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.sendMessage);
}

export function useSettings(): UseSettingsResult {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState<boolean>(() => hasChromeRuntime());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasChromeRuntime()) return;
    let active = true;
    void (async () => {
      const response = await sendBackgroundRequest<ExtensionSettings>({ type: 'GET_SETTINGS' });
      if (!active) return;
      if (response.ok) {
        setSettings(mergeSettings(response.data));
      } else {
        setError(response.error.message);
      }
      setLoading(false);
    })();

    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName !== 'local') return;
      const change = changes[SETTINGS_STORAGE_KEY];
      if (!change) return;
      setSettings(mergeSettings(change.newValue));
      setLoading(false);
    };
    chrome.storage?.onChanged?.addListener(onChanged);

    return () => {
      active = false;
      chrome.storage?.onChanged?.removeListener(onChanged);
    };
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<ExtensionSettings>): Promise<ExtensionSettings | null> => {
      setError(null);
      const response = await sendBackgroundRequest<ExtensionSettings>({
        type: 'UPDATE_SETTINGS',
        patch,
      });
      if (response.ok) {
        const next = mergeSettings(response.data);
        setSettings(next);
        return next;
      }
      setError(response.error.message);
      return null;
    },
    [],
  );

  return { settings, loading, error, updateSettings };
}
