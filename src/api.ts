import { getValidAccessToken } from './auth';
import { getSettings } from './settings';

export type SourceType = 'webpage' | 'pdf';

export interface SelectedTextPayload {
  selected_text: string;
  site_url: string;
  page_title: string;
  source_type: SourceType;
  selected_at: string;
}

export interface SendSelectedTextInput {
  selected_text: string;
  site_url?: string;
  page_title?: string;
  source_type?: SourceType;
}

export interface SendSelectedTextResult {
  status: number;
  data: unknown;
}

export function resolveCurrentSiteUrl(): { site_url: string; source_type: SourceType } {
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'chrome-extension:' &&
    window.location.pathname.endsWith('/pdf-viewer.html')
  ) {
    const fileParam = new URLSearchParams(window.location.search).get('file');
    return {
      site_url: fileParam || window.location.href,
      source_type: 'pdf',
    };
  }
  return {
    site_url: typeof window !== 'undefined' ? window.location.href : '',
    source_type: 'webpage',
  };
}

/**
 * Executes the authenticated POST request directly (intended to run in the
 * background service worker so host-page CORS/CSP never blocks the request).
 */
export async function postSelectedText(
  payload: SelectedTextPayload
): Promise<SendSelectedTextResult> {
  const { apiUrl } = await getSettings();
  const endpoint = apiUrl.trim();
  if (!endpoint) {
    throw new Error('API URL is not configured. Set it in Extension Settings.');
  }

  const token = await getValidAccessToken();
  if (!token) {
    throw new Error('Not signed in. Please sign in with Google first.');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const contentType = response.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => '');

  if (!response.ok) {
    const detail =
      typeof data === 'object' && data !== null && 'message' in data
        ? String((data as { message: unknown }).message)
        : typeof data === 'string' && data.trim()
          ? data.trim()
          : response.statusText;
    throw new Error(`API error (${response.status}): ${detail || 'Request failed'}`);
  }

  return { status: response.status, data };
}

interface SendMessageResponse {
  ok: boolean;
  result?: SendSelectedTextResult;
  error?: string;
}

/**
 * Sends the selected text to the configured API URL with the Google OAuth
 * Bearer token via the background service worker.
 */
export async function sendSelectedText(
  input: SendSelectedTextInput
): Promise<SendSelectedTextResult> {
  const text = input.selected_text.trim();
  if (!text) {
    throw new Error('Selected text is empty.');
  }

  const current = resolveCurrentSiteUrl();
  const payload: SelectedTextPayload = {
    selected_text: text,
    site_url: input.site_url ?? current.site_url,
    page_title: input.page_title ?? (typeof document !== 'undefined' ? document.title : ''),
    source_type: input.source_type ?? current.source_type,
    selected_at: new Date().toISOString(),
  };

  const res = (await chrome.runtime.sendMessage({
    type: 'API_SEND_SELECTED_TEXT',
    payload,
  })) as SendMessageResponse | undefined;

  if (!res?.ok || !res.result) {
    throw new Error(res?.error ?? 'Failed to send selected text.');
  }

  return res.result;
}
