import { DEFAULT_SELECT_SHORTCUT, DEFAULT_SEND_SHORTCUT } from './shortcuts';

export interface ExtensionSettings {
  apiUrl: string;
  googleClientId: string;
  selectShortcut: string;
  sendShortcut: string;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  apiUrl: '',
  googleClientId: '',
  selectShortcut: DEFAULT_SELECT_SHORTCUT,
  sendShortcut: DEFAULT_SEND_SHORTCUT,
};

export async function getSettings(): Promise<ExtensionSettings> {
  const result = await chrome.storage.sync.get({
    apiUrl: DEFAULT_SETTINGS.apiUrl,
    googleClientId: DEFAULT_SETTINGS.googleClientId,
    selectShortcut: DEFAULT_SETTINGS.selectShortcut,
    sendShortcut: DEFAULT_SETTINGS.sendShortcut,
  });
  return {
    apiUrl: typeof result.apiUrl === 'string' ? result.apiUrl : DEFAULT_SETTINGS.apiUrl,
    googleClientId:
      typeof result.googleClientId === 'string'
        ? result.googleClientId
        : DEFAULT_SETTINGS.googleClientId,
    selectShortcut:
      typeof result.selectShortcut === 'string'
        ? result.selectShortcut
        : DEFAULT_SETTINGS.selectShortcut,
    sendShortcut:
      typeof result.sendShortcut === 'string'
        ? result.sendShortcut
        : DEFAULT_SETTINGS.sendShortcut,
  };
}

export async function saveSettings(partial: Partial<ExtensionSettings>): Promise<void> {
  await chrome.storage.sync.set(partial);
}

export function onSettingsChanged(
  callback: (settings: ExtensionSettings) => void
): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ): void => {
    if (areaName !== 'sync') return;
    const keys = ['apiUrl', 'googleClientId', 'selectShortcut', 'sendShortcut'];
    if (!keys.some((k) => k in changes)) return;
    void getSettings().then(callback);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
