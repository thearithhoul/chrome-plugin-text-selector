import { resolveCurrentSiteUrl, sendSelectedText } from './api';
import { getSettings, onSettingsChanged } from './settings';
import {
  DEFAULT_SELECT_SHORTCUT,
  DEFAULT_SEND_SHORTCUT,
  formatShortcut,
  matchesShortcut,
} from './shortcuts';

const HOST_ID = 'chrome-text-selector-popup-host';
const VIEWPORT_PADDING = 10;
const POPUP_GAP = 10;

let attached = false;
let host: HTMLDivElement | null = null;
let popup: HTMLDivElement | null = null;
let badgeEl: HTMLSpanElement | null = null;
let countEl: HTMLSpanElement | null = null;
let textEl: HTMLDivElement | null = null;
let copyBtn: HTMLButtonElement | null = null;
let sendBtn: HTMLButtonElement | null = null;
let statusEl: HTMLDivElement | null = null;
let currentSelectedText = '';
let hideTimer: number | undefined;
let copyTimer: number | undefined;
let isSending = false;

let selectShortcut = DEFAULT_SELECT_SHORTCUT;
let sendShortcut = DEFAULT_SEND_SHORTCUT;
let lastMouseX = 0;
let lastMouseY = 0;

const COPY_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const CHECK_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
const SEND_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`;
const CLOSE_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

function formatWordCount(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return `${words} ${words === 1 ? 'word' : 'words'}`;
}

function renderSendButtonIdle(): void {
  if (!sendBtn) return;
  const kbd = sendShortcut ? `<kbd class="kbd">${formatShortcut(sendShortcut)}</kbd>` : '';
  sendBtn.innerHTML = `${SEND_ICON}<span>Send</span>${kbd}`;
  sendBtn.title = sendShortcut ? `Send (${formatShortcut(sendShortcut)})` : 'Send';
}

function ensurePopup(): {
  host: HTMLDivElement;
  popup: HTMLDivElement;
  badgeEl: HTMLSpanElement;
  countEl: HTMLSpanElement;
  textEl: HTMLDivElement;
  copyBtn: HTMLButtonElement;
  sendBtn: HTMLButtonElement;
  statusEl: HTMLDivElement;
} {
  if (
    host &&
    popup &&
    badgeEl &&
    countEl &&
    textEl &&
    copyBtn &&
    sendBtn &&
    statusEl &&
    host.isConnected
  ) {
    return { host, popup, badgeEl, countEl, textEl, copyBtn, sendBtn, statusEl };
  }

  const existing = document.getElementById(HOST_ID);
  if (existing) {
    existing.remove();
  }

  host = document.createElement('div');
  host.id = HOST_ID;
  host.style.all = 'initial';
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.zIndex = '2147483647';
  host.style.pointerEvents = 'none';

  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    .popup {
      position: fixed;
      top: 0;
      left: 0;
      display: none;
      flex-direction: column;
      gap: 10px;
      pointer-events: auto;
      padding: 10px 12px;
      border-radius: 12px;
      background: rgba(20, 20, 24, 0.96);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      color: #f4f4f5;
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', 'Segoe UI', Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
      font-size: 13px;
      line-height: 1.45;
      width: max-content;
      min-width: 220px;
      max-width: 360px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.42), 0 2px 6px rgba(0, 0, 0, 0.2);
      box-sizing: border-box;
      animation: popIn 0.12s cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes popIn {
      from {
        opacity: 0;
        transform: translateY(4px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .popup[data-open="true"] {
      display: flex;
    }

    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .meta {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .badge {
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      padding: 2px 6px;
      border-radius: 999px;
      background: rgba(59, 130, 246, 0.18);
      color: #93c5fd;
    }

    .count {
      font-size: 11.5px;
      color: #a1a1aa;
      font-variant-numeric: tabular-nums;
    }

    .close-btn {
      appearance: none;
      border: none;
      background: transparent;
      color: #a1a1aa;
      width: 22px;
      height: 22px;
      padding: 0;
      border-radius: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.12s ease, color 0.12s ease;
    }

    .close-btn:hover {
      background: rgba(255, 255, 255, 0.1);
      color: #fafafa;
    }

    .selected-text {
      max-height: 136px;
      overflow-y: auto;
      padding: 7px 10px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.05);
      border-left: 2.5px solid #3b82f6;
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
      color: #f4f4f5;
      font-size: 12.5px;
    }

    .selected-text::-webkit-scrollbar {
      width: 5px;
    }

    .selected-text::-webkit-scrollbar-thumb {
      background: rgba(255, 255, 255, 0.2);
      border-radius: 999px;
    }

    .status {
      font-size: 11.5px;
      line-height: 1.35;
      padding: 5px 8px;
      border-radius: 6px;
      display: none;
    }

    .status.ok {
      display: block;
      background: rgba(34, 197, 94, 0.14);
      color: #86efac;
    }

    .status.error {
      display: block;
      background: rgba(239, 68, 68, 0.16);
      color: #fca5a5;
    }

    .actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }

    .btn {
      appearance: none;
      border-radius: 7px;
      padding: 6px 11px;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: background 0.12s ease, transform 0.08s ease;
    }

    .btn:active:not(:disabled) {
      transform: scale(0.97);
    }

    .btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .btn-ghost {
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.06);
      color: #e4e4e7;
    }

    .btn-ghost:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.12);
    }

    .btn-primary {
      border: none;
      background: #3b82f6;
      color: #ffffff;
    }

    .btn-primary:hover:not(:disabled) {
      background: #2563eb;
    }

    .kbd {
      font-family: inherit;
      font-size: 10.5px;
      font-weight: 500;
      padding: 1px 5px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.18);
      color: rgba(255, 255, 255, 0.92);
      margin-left: 2px;
    }
  `;

  popup = document.createElement('div');
  popup.className = 'popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-label', 'Text selector dialog');

  const header = document.createElement('div');
  header.className = 'header';

  const meta = document.createElement('div');
  meta.className = 'meta';

  badgeEl = document.createElement('span');
  badgeEl.className = 'badge';

  countEl = document.createElement('span');
  countEl.className = 'count';

  meta.append(badgeEl, countEl);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'close-btn';
  closeBtn.title = 'Close (Esc)';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.innerHTML = CLOSE_ICON;
  closeBtn.addEventListener('mousedown', (e) => e.preventDefault());
  closeBtn.addEventListener('click', () => hidePopup());

  header.append(meta, closeBtn);

  textEl = document.createElement('div');
  textEl.className = 'selected-text';

  statusEl = document.createElement('div');
  statusEl.className = 'status';

  const actions = document.createElement('div');
  actions.className = 'actions';

  copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'btn btn-ghost';
  copyBtn.innerHTML = `${COPY_ICON}<span>Copy</span>`;
  copyBtn.addEventListener('mousedown', (e) => e.preventDefault());
  copyBtn.addEventListener('click', async () => {
    if (!currentSelectedText || !copyBtn) return;
    try {
      await navigator.clipboard.writeText(currentSelectedText);
      window.clearTimeout(copyTimer);
      copyBtn.innerHTML = `${CHECK_ICON}<span>Copied</span>`;
      copyTimer = window.setTimeout(() => {
        if (copyBtn) copyBtn.innerHTML = `${COPY_ICON}<span>Copy</span>`;
      }, 1400);
    } catch {
      // Ignore clipboard permission errors
    }
  });

  sendBtn = document.createElement('button');
  sendBtn.type = 'button';
  sendBtn.className = 'btn btn-primary';
  renderSendButtonIdle();
  sendBtn.addEventListener('mousedown', (e) => e.preventDefault());
  sendBtn.addEventListener('click', () => {
    void triggerSend();
  });

  actions.append(copyBtn, sendBtn);
  popup.append(header, textEl, statusEl, actions);
  shadow.append(style, popup);
  (document.body ?? document.documentElement).appendChild(host);

  return { host, popup, badgeEl, countEl, textEl, copyBtn, sendBtn, statusEl };
}

async function triggerSend(): Promise<void> {
  if (isSending || !currentSelectedText || !sendBtn || !statusEl) return;
  isSending = true;
  window.clearTimeout(hideTimer);
  sendBtn.disabled = true;
  sendBtn.innerHTML = `<span>Sending…</span>`;
  statusEl.textContent = '';
  statusEl.className = 'status';

  try {
    await sendSelectedText({ selected_text: currentSelectedText });
    statusEl.textContent = 'Sent successfully';
    statusEl.className = 'status ok';
    sendBtn.innerHTML = `${CHECK_ICON}<span>Sent</span>`;
    sendBtn.disabled = false;
    hideTimer = window.setTimeout(hidePopup, 1400);
  } catch (err) {
    statusEl.textContent = err instanceof Error ? err.message : String(err);
    statusEl.className = 'status error';
    renderSendButtonIdle();
    sendBtn.disabled = false;
  } finally {
    isSending = false;
  }
}

function hidePopup(): void {
  window.clearTimeout(hideTimer);
  if (!popup) return;
  popup.dataset.open = 'false';
}

function getTightSelectionRect(range: Range): DOMRect {
  const clientRects = Array.from(range.getClientRects()).filter(
    (r) => r.width > 0.5 && r.height > 0.5
  );
  if (clientRects.length === 0) {
    return range.getBoundingClientRect();
  }
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const r of clientRects) {
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  return new DOMRect(left, top, right - left, bottom - top);
}

function selectWordUnderCursor(): boolean {
  const caretRange = document.caretRangeFromPoint?.(lastMouseX, lastMouseY);
  if (!caretRange || caretRange.startContainer.nodeType !== Node.TEXT_NODE) {
    return false;
  }
  const textNode = caretRange.startContainer as Text;
  const content = textNode.textContent ?? '';
  let start = caretRange.startOffset;
  let end = caretRange.startOffset;

  while (start > 0 && !/\s/.test(content[start - 1])) start--;
  while (end < content.length && !/\s/.test(content[end])) end++;
  if (start === end) return false;

  const range = document.createRange();
  range.setStart(textNode, start);
  range.setEnd(textNode, end);

  const selection = window.getSelection();
  if (!selection) return false;
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

function showPopupForSelection(): boolean {
  const selection = window.getSelection();
  const selectedText = (selection?.toString() ?? '').replace(/\s*\n\s*/g, '\n').trim();
  if (
    !selection ||
    selection.isCollapsed ||
    selection.rangeCount === 0 ||
    selectedText.length === 0
  ) {
    hidePopup();
    return false;
  }

  const range = selection.getRangeAt(0);
  const rect = getTightSelectionRect(range);
  if (rect.width === 0 && rect.height === 0) {
    hidePopup();
    return false;
  }

  window.clearTimeout(hideTimer);
  const {
    popup: el,
    badgeEl: badge,
    countEl: count,
    textEl: textNode,
    copyBtn: copy,
    sendBtn: send,
    statusEl: status,
  } = ensurePopup();

  if (currentSelectedText !== selectedText) {
    currentSelectedText = selectedText;
    const { source_type } = resolveCurrentSiteUrl();
    badge.textContent = source_type === 'pdf' ? 'PDF' : 'Web';
    count.textContent = formatWordCount(selectedText);
    textNode.textContent = selectedText;
    status.textContent = '';
    status.className = 'status';
    copy.innerHTML = `${COPY_ICON}<span>Copy</span>`;
    send.disabled = false;
    renderSendButtonIdle();
  }

  el.style.visibility = 'hidden';
  el.dataset.open = 'true';

  const { width: popupWidth, height: popupHeight } = el.getBoundingClientRect();

  const minLeft = VIEWPORT_PADDING;
  const maxLeft = Math.max(minLeft, window.innerWidth - popupWidth - VIEWPORT_PADDING);
  const idealLeft = rect.left + rect.width / 2 - popupWidth / 2;
  const left = Math.min(Math.max(idealLeft, minLeft), maxLeft);

  const placeAbove = rect.top >= popupHeight + POPUP_GAP + VIEWPORT_PADDING;
  const rawTop = placeAbove ? rect.top - popupHeight - POPUP_GAP : rect.bottom + POPUP_GAP;
  const maxTop = Math.max(VIEWPORT_PADDING, window.innerHeight - popupHeight - VIEWPORT_PADDING);
  const top = Math.min(Math.max(rawTop, VIEWPORT_PADDING), maxTop);

  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  el.style.visibility = 'visible';
  return true;
}

function isEventInsidePopup(event: Event): boolean {
  return Boolean(host && event.composedPath().includes(host));
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

export function attachSelectionPopup(): void {
  if (attached) return;
  attached = true;

  void getSettings().then((settings) => {
    selectShortcut = settings.selectShortcut;
    sendShortcut = settings.sendShortcut;
    renderSendButtonIdle();
  });

  onSettingsChanged((settings) => {
    selectShortcut = settings.selectShortcut;
    sendShortcut = settings.sendShortcut;
    renderSendButtonIdle();
  });

  document.addEventListener(
    'mousemove',
    (event) => {
      lastMouseX = event.clientX;
      lastMouseY = event.clientY;
    },
    { passive: true }
  );

  document.addEventListener('mouseup', (event) => {
    if (isEventInsidePopup(event)) return;
    window.setTimeout(showPopupForSelection, 0);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hidePopup();
      return;
    }
    if (isEditableTarget(event.target)) return;

    if (matchesShortcut(event, sendShortcut)) {
      event.preventDefault();
      if (showPopupForSelection()) {
        void triggerSend();
      }
      return;
    }

    if (matchesShortcut(event, selectShortcut)) {
      event.preventDefault();
      if (popup?.dataset.open === 'true') {
        hidePopup();
        return;
      }
      if (!showPopupForSelection()) {
        if (selectWordUnderCursor()) {
          showPopupForSelection();
        }
      }
    }
  });

  document.addEventListener('keyup', (event) => {
    if (event.key === 'Escape') {
      hidePopup();
      return;
    }
    if (isEventInsidePopup(event)) return;
    if (event.shiftKey && event.key.startsWith('Arrow')) {
      window.setTimeout(showPopupForSelection, 0);
    }
  });

  document.addEventListener('mousedown', (event) => {
    if (isEventInsidePopup(event)) return;
    hidePopup();
  });

  document.addEventListener('selectionchange', () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.toString().trim().length === 0) {
      hidePopup();
    }
  });

  window.addEventListener(
    'scroll',
    () => {
      if (popup?.dataset.open === 'true') {
        showPopupForSelection();
      }
    },
    { passive: true, capture: true }
  );
}
