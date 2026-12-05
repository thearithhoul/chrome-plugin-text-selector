const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta']);

export const DEFAULT_SELECT_SHORTCUT = 'Alt+S';
export const DEFAULT_SEND_SHORTCUT = 'Alt+Enter';

function isMacPlatform(): boolean {
  return typeof navigator !== 'undefined' && /mac|iphone|ipad|ipod/i.test(navigator.platform);
}

function normalizeMainKey(event: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null;

  // Use event.code for letter/digit keys so Option/Alt on macOS doesn't produce special chars like "ß"
  if (/^Key[A-Z]$/.test(event.code)) {
    return event.code.slice(3);
  }
  if (/^Digit[0-9]$/.test(event.code)) {
    return event.code.slice(5);
  }
  if (event.code === 'Space' || event.key === ' ') {
    return 'Space';
  }
  if (event.key === 'Enter' || event.code === 'Enter') {
    return 'Enter';
  }
  if (event.key.length === 1) {
    return event.key.toUpperCase();
  }
  return event.key;
}

/**
 * Converts a KeyboardEvent into a canonical shortcut string like "Alt+Enter" or "Ctrl+Shift+S".
 * Returns null if only modifier keys were pressed.
 */
export function eventToShortcut(event: KeyboardEvent): string | null {
  const mainKey = normalizeMainKey(event);
  if (!mainKey) return null;

  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey) parts.push('Meta');

  // Require at least one modifier key so normal typing never triggers actions
  if (parts.length === 0) return null;

  parts.push(mainKey);
  return parts.join('+');
}

/**
 * Checks whether a KeyboardEvent matches a stored shortcut string.
 */
export function matchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const normalized = shortcut.trim();
  if (!normalized) return false;
  const pressed = eventToShortcut(event);
  if (!pressed) return false;
  return pressed.toLowerCase() === normalized.toLowerCase();
}

/**
 * Formats a canonical shortcut string for display (e.g. "⌥↵" on macOS, "Alt+Enter" elsewhere).
 */
export function formatShortcut(shortcut: string): string {
  const normalized = shortcut.trim();
  if (!normalized) return 'Not set';

  const mac = isMacPlatform();
  const tokens = normalized.split('+');
  const mapped = tokens.map((token) => {
    switch (token.toLowerCase()) {
      case 'ctrl':
        return mac ? '⌃' : 'Ctrl';
      case 'alt':
        return mac ? '⌥' : 'Alt';
      case 'shift':
        return mac ? '⇧' : 'Shift';
      case 'meta':
        return mac ? '⌘' : 'Win';
      case 'enter':
        return mac ? '↵' : 'Enter';
      case 'space':
        return mac ? 'Space' : 'Space';
      default:
        return token.length === 1 ? token.toUpperCase() : token;
    }
  });

  return mac ? mapped.join('') : mapped.join('+');
}
