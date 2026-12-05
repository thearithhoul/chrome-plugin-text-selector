import './style.css';
import {
  getAuthSession,
  onAuthSessionChanged,
  requestSignIn,
  requestSignOut,
  type AuthSession,
} from './auth';
import { getSettings } from './settings';

const GOOGLE_G_ICON = `<svg width="16" height="16" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>`;
const PDF_ICON = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;
const SETTINGS_ICON = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;

const app = document.querySelector<HTMLDivElement>('#app');
if (app) {
  app.innerHTML = `
    <main class="popup-main">
      <header class="brand">
        <div class="brand-left">
          <img class="brand-logo" src="/icons/logo.svg" alt="Text Selector logo" width="32" height="32" />
          <div>
            <h1>Text Selector</h1>
            <p class="tagline">Highlight text on web pages &amp; PDFs</p>
          </div>
        </div>
        <span id="ready-pill" class="pill pill-warn">Setup</span>
      </header>

      <section class="card">
        <div class="card-label">Account</div>
        <div id="auth-box"></div>
        <p class="auth-error" id="auth-error" hidden></p>
      </section>

      <section class="card">
        <div class="card-head">
          <span class="card-label">API Endpoint</span>
          <button id="edit-api-link" type="button" class="link-btn">Edit</button>
        </div>
        <div class="api-row">
          <span id="api-dot" class="dot dot-warn"></span>
          <span id="api-status" class="api-text">Loading…</span>
        </div>
      </section>

      <div class="btn-row">
        <button id="open-pdf-viewer" type="button" class="btn-primary">
          ${PDF_ICON}<span>PDF Viewer</span>
        </button>
        <button id="open-settings" type="button" class="btn-secondary">
          ${SETTINGS_ICON}<span>Settings</span>
        </button>
      </div>
    </main>
  `;

  const authBox = document.querySelector<HTMLDivElement>('#auth-box')!;
  const authError = document.querySelector<HTMLParagraphElement>('#auth-error')!;
  const apiStatus = document.querySelector<HTMLSpanElement>('#api-status')!;
  const apiDot = document.querySelector<HTMLSpanElement>('#api-dot')!;
  const readyPill = document.querySelector<HTMLSpanElement>('#ready-pill')!;

  let hasApiUrl = false;
  let currentSession: AuthSession | null = null;

  function updateReadyState(): void {
    const ready = hasApiUrl && Boolean(currentSession);
    readyPill.textContent = ready ? 'Ready' : 'Setup';
    readyPill.className = ready ? 'pill pill-ok' : 'pill pill-warn';
  }

  function showAuthError(msg: string): void {
    authError.textContent = msg;
    authError.hidden = msg.length === 0;
  }

  function renderAuth(session: AuthSession | null): void {
    currentSession = session;
    updateReadyState();
    authBox.innerHTML = '';

    if (session) {
      const row = document.createElement('div');
      row.className = 'user-row';

      if (session.user.picture) {
        const img = document.createElement('img');
        img.className = 'user-avatar';
        img.src = session.user.picture;
        img.alt = session.user.name;
        img.referrerPolicy = 'no-referrer';
        row.appendChild(img);
      }

      const meta = document.createElement('div');
      meta.className = 'user-meta';

      const name = document.createElement('div');
      name.className = 'user-name';
      name.textContent = session.user.name;

      const email = document.createElement('div');
      email.className = 'user-email';
      email.textContent = session.user.email;

      meta.append(name, email);
      row.appendChild(meta);

      const signOutBtn = document.createElement('button');
      signOutBtn.type = 'button';
      signOutBtn.className = 'btn-secondary compact';
      signOutBtn.textContent = 'Sign out';
      signOutBtn.addEventListener('click', async () => {
        signOutBtn.disabled = true;
        showAuthError('');
        try {
          await requestSignOut();
          renderAuth(null);
        } catch (err) {
          showAuthError(err instanceof Error ? err.message : String(err));
          signOutBtn.disabled = false;
        }
      });

      row.appendChild(signOutBtn);
      authBox.appendChild(row);
      return;
    }

    const signInBtn = document.createElement('button');
    signInBtn.type = 'button';
    signInBtn.className = 'google-btn';
    signInBtn.innerHTML = `${GOOGLE_G_ICON}<span>Sign in with Google</span>`;
    signInBtn.addEventListener('click', async () => {
      signInBtn.disabled = true;
      signInBtn.textContent = 'Signing in…';
      showAuthError('');
      try {
        const nextSession = await requestSignIn();
        renderAuth(nextSession);
      } catch (err) {
        showAuthError(err instanceof Error ? err.message : String(err));
        signInBtn.disabled = false;
        signInBtn.innerHTML = `${GOOGLE_G_ICON}<span>Sign in with Google</span>`;
      }
    });

    authBox.appendChild(signInBtn);
  }

  void Promise.all([getSettings(), getAuthSession()]).then(([{ apiUrl }, session]) => {
    hasApiUrl = Boolean(apiUrl);
    apiStatus.textContent = apiUrl || 'Not configured yet';
    apiStatus.title = apiUrl;
    apiDot.className = hasApiUrl ? 'dot dot-ok' : 'dot dot-warn';
    renderAuth(session);
  });

  onAuthSessionChanged((session) => renderAuth(session));

  document.querySelector<HTMLButtonElement>('#open-pdf-viewer')?.addEventListener('click', () => {
    const url = chrome.runtime.getURL('pdf-viewer.html');
    void chrome.tabs.create({ url });
  });

  const openSettings = (): void => {
    void chrome.runtime.openOptionsPage();
  };

  document.querySelector<HTMLButtonElement>('#open-settings')?.addEventListener('click', openSettings);
  document.querySelector<HTMLButtonElement>('#edit-api-link')?.addEventListener('click', openSettings);
}
