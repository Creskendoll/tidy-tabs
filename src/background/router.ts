import type { BackgroundRequest, BackgroundResponse, ShortcutInfo } from '../shared/messages';
import { getWindowSnapshot, groupWindowNow, resolveWindowId } from './executor';
import { getSettings, updateSettings } from './storage';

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
