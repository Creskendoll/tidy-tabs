import {
  groupWindowNow,
  handleGroupRemoved,
  handleTabDetached,
  handleTabNavigation,
  handleTabRemoved,
  resolveWindowId,
} from './executor';
import { getSettings, updateSettings } from './storage';

function reportError(context: string, error: unknown): void {
  console.error(`Tidy Tabs: ${context} failed.`, error);
}

export async function handleCommand(command: string): Promise<void> {
  if (command === 'group-tabs-now') {
    const settings = await getSettings();
    if (!settings.enabled) return;
    const windowId = await resolveWindowId();
    if (windowId !== null) await groupWindowNow(windowId);
    return;
  }
  if (command === 'toggle-auto-grouping') {
    const settings = await getSettings();
    if (!settings.enabled) return;
    await updateSettings({ autoGrouping: !settings.autoGrouping });
  }
}

export function registerLifecycleListeners(): void {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.url === undefined && changeInfo.status !== 'complete') return;
    if (typeof tab.windowId !== 'number') return;
    void handleTabNavigation(tab.windowId, tabId).catch((error) =>
      reportError('tab update handler', error),
    );
  });

  chrome.tabs.onRemoved.addListener((_tabId, removeInfo) => {
    void handleTabRemoved(removeInfo.windowId, removeInfo.isWindowClosing).catch((error) =>
      reportError('tab removal handler', error),
    );
  });

  chrome.tabs.onDetached.addListener((_tabId, detachInfo) => {
    void handleTabDetached(detachInfo.oldWindowId).catch((error) =>
      reportError('tab detach handler', error),
    );
  });

  chrome.tabGroups.onRemoved.addListener((group) => {
    void handleGroupRemoved(group).catch((error) => reportError('group removal handler', error));
  });

  chrome.commands.onCommand.addListener((command) => {
    void handleCommand(command).catch((error) => reportError('command handler', error));
  });
}
