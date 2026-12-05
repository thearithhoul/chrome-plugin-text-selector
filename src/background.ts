import { postSelectedText, type SelectedTextPayload } from './api';
import { performGoogleSignIn, performSignOut } from './auth';

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (
    message?.type === 'OPEN_PDF_VIEWER' &&
    typeof message.url === 'string' &&
    sender.tab?.id !== undefined
  ) {
    const viewerUrl = `${chrome.runtime.getURL('pdf-viewer.html')}?file=${encodeURIComponent(message.url)}`;
    void chrome.tabs.update(sender.tab.id, { url: viewerUrl });
    return false;
  }

  if (message?.type === 'AUTH_SIGN_IN') {
    performGoogleSignIn()
      .then((session) => sendResponse({ ok: true, session }))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    return true;
  }

  if (message?.type === 'AUTH_SIGN_OUT') {
    performSignOut()
      .then(() => sendResponse({ ok: true }))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    return true;
  }

  if (message?.type === 'API_SEND_SELECTED_TEXT' && message.payload) {
    postSelectedText(message.payload as SelectedTextPayload)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    return true;
  }

  return false;
});
