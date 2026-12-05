# Text Selector — Chrome Extension

A Manifest V3 Chrome Extension built with **Vite**, **TypeScript**, **CRXJS**, and **PDF.js** that lets you highlight text on any web page or PDF and send it to your own API with Google OAuth authentication.

---

## Requirements

- **Node.js** `>= 18` (tested with Node 22)
- **npm** `>= 9`
- **Google Chrome** (or any Chromium-based browser such as Edge, Brave, or Arc)
- *(Optional for API sending)* A **Google Cloud OAuth 2.0 Client ID** (Web application) and a backend **HTTP POST API endpoint**

---

## Features

### On-Page & PDF Text Selection Popup
- Floating Shadow DOM dialog appears right next to any highlighted text on **web pages** and **PDFs**.
- Displays a **Web / PDF** source badge, word count, quoted text preview, **Copy** button, and **Send** button with inline status feedback.
- Configurable keyboard shortcuts (live-synced across all tabs):
  - **Select / Toggle Popup**: `Alt+S` (`⌥S` on macOS) — toggles the popup or selects the word under your cursor.
  - **Send Selected Text**: `Alt+Enter` (`⌥↵` on macOS) — immediately sends the highlighted text.

### Built-in Feature-Rich PDF Viewer
- Automatically opens PDF tabs inside a bundled **PDF.js** viewer so text selection works seamlessly on PDFs.
- Bundled `standard_fonts` and `cmaps` for crisp, accurate typography on HiDPI displays.
- Collapsible sidebar with **Page Thumbnails** and **Outline (Table of Contents)**.
- **Find in PDF** (`Ctrl/⌘ + F`), zoom presets (**Fit Width**, **Fit Page**, `50%`–`250%`), **90° rotation**, **Dark / Light / Sepia** reading themes, **Download**, **Print**, **Drag & Drop** local PDFs, and a **Default** fallback button to Chrome's native viewer.

### Google OAuth & Extension Settings
- Client-side Google OAuth 2.0 (`chrome.identity.launchWebAuthFlow`) running in the background service worker.
- Settings page (`chrome://extensions` → **Details** → **Extension options**, or popup → **Settings**) to configure:
  - **API URL**
  - **Google OAuth Client ID** (+ copyable Authorized Redirect URI)
  - **Keyboard Shortcuts** (interactive keybind recorder)

---

## How to Build & Load on Chrome

### 1. Install dependencies
```bash
npm install
```

### 2. Build the extension

**Production build (recommended):**
```bash
rm -rf dist && npm run build
```

**Development mode (with HMR):**
```bash
npm run dev
```
> Keep `npm run dev` running while testing in dev mode. Do not run `npm run dev` and `npm run build` at the same time, since both write to `dist/`.

### 3. Load unpacked in Chrome
1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the generated `dist/` folder.
4. *(Optional, for local `file:///*.pdf` files)* Click **Details** on **Text Selector** and enable **Allow access to file URLs** — or use **Open PDF** / drag-and-drop inside the PDF Viewer.
5. Refresh any already-open web page or PDF tab to start using the extension.

### 4. Package for Chrome Web Store
```bash
rm -rf dist && npm run build
cd dist && zip -r ../chrome-plugin-text-selector.zip .
```

---

## Integrating Google OAuth

The extension uses `chrome.identity.launchWebAuthFlow` with a Google **Web application** OAuth 2.0 Client ID (no client secret required on the client).

1. Load the extension in Chrome (`chrome://extensions`) and open **Settings** (click the extension icon → **Settings**).
2. Under **2. Google OAuth Client**, copy the **Authorized Redirect URI** shown in the read-only box:
   ```text
   https://<your-extension-id>.chromiumapp.org/
   ```
3. Go to [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **Credentials**:
   - Configure the **OAuth consent screen** (add your Google account under *Test users* if in Testing mode).
   - Click **Create Credentials** → **OAuth client ID**.
   - Application type: **Web application**.
   - Under **Authorized redirect URIs**, paste the URI copied from Step 2.
   - Click **Create** and copy the generated **Client ID** (`*.apps.googleusercontent.com`).
4. Paste the **Client ID** into **Google OAuth Client ID** in the extension's **Settings** page and click **Save Settings**.
5. Click **Sign in with Google** (in Settings or the toolbar popup).

The extension requests `openid email profile` scopes, fetches your Google profile, and stores the access token locally in `chrome.storage.local` until expiry or **Sign out**.

> **Note for Chrome Web Store releases:** Once published, Chrome assigns a permanent Extension ID. Add `https://<published-extension-id>.chromiumapp.org/` to your Authorized Redirect URIs in Google Cloud Console.

---

## Integrating Your Backend API

1. Open the extension's **Settings** page.
2. Under **1. API Endpoint**, enter your `http://` or `https://` endpoint URL (for example, `https://api.example.com/v1/selections` or `http://localhost:3000/api/selections`) and click **Save Settings**.

### Request Specification

When you click **Send** (or press your **Send** shortcut), the background service worker sends an authenticated `POST` request (bypassing host-page CORS/CSP restrictions):

```http
POST <your-configured-api-url> HTTP/1.1
Content-Type: application/json
Authorization: Bearer <google_oauth_access_token>
```

**JSON Request Body:**
```json
{
  "selected_text": "The highlighted text from the page or PDF",
  "site_url": "https://example.com/article-or-document.pdf",
  "page_title": "Document or Page Title",
  "source_type": "webpage",
  "selected_at": "2026-12-05T01:30:00.000Z"
}
```

| Field | Type | Description |
| --- | --- | --- |
| `selected_text` | `string` | Trimmed text highlighted by the user |
| `site_url` | `string` | Current page URL (or original PDF URL when inside the PDF viewer) |
| `page_title` | `string` | Title of the page or PDF |
| `source_type` | `"webpage" \| "pdf"` | Indicates whether the text came from a web page or the PDF viewer |
| `selected_at` | `string` | ISO-8601 UTC timestamp |

### Verifying the Token on Your Backend
Your API receives the Google OAuth access token in the `Authorization: Bearer <token>` header. To authenticate the user on your server, verify the token against Google's tokeninfo or userinfo endpoint:

```bash
curl -H "Authorization: Bearer <token>" https://www.googleapis.com/oauth2/v3/userinfo
```

### Expected Responses
- **2xx (`200 OK`, `201 Created`, etc.)**: The popup displays **Sent successfully** and closes automatically.
- **4xx / 5xx**: The popup displays the HTTP status and error message (reads JSON `{ "message": "..." }` or plain text body).
