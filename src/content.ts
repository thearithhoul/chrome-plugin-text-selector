import { attachSelectionPopup } from './selection-popup';

function isPdfDocument(): boolean {
  if (document.contentType === 'application/pdf') return true;
  const embed = document.querySelector('embed[type="application/pdf"]');
  return Boolean(embed && document.body?.children.length === 1);
}

if (isPdfDocument()) {
  if (!window.location.hash.includes('native-pdf')) {
    chrome.runtime.sendMessage({
      type: 'OPEN_PDF_VIEWER',
      url: window.location.href,
    });
  }
} else {
  attachSelectionPopup();
}
