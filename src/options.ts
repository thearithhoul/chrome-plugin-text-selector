import './options.css';
import {
  getAuthSession,
  getRedirectUri,
  onAuthSessionChanged,
  requestSignIn,
  requestSignOut,
  type AuthSession,
} from './auth';
import { getSettings, saveSettings } from './settings';
import {
  DEFAULT_SELECT_SHORTCUT,
  DEFAULT_SEND_SHORTCUT,
  eventToShortcut,
  formatShortcut,
} from './shortcuts';

const form = document.getElementById('settings-form') as HTMLFormElement;
const apiUrlInput = document.getElementById('api-url') as HTMLInputElement;
const clientIdInput = document.getElementById('google-client-id') as HTMLInputElement;
const redirectUriInput = document.getElementById('redirect-uri') as HTMLInputElement;
const copyRedirectBtn = document.getElementById('copy-redirect-btn') as HTMLButtonElement;
const selectShortcutInput = document.getElementById('select-shortcut') as HTMLInputElement;
const sendShortcutInput = document.getElementById('send-shortcut') as HTMLInputElement;
const resetShortcutsBtn = document.getElementById('reset-shortcuts-btn') as HTMLButtonElement;
const resetBtn = document.getElementById('reset-btn') as HTMLButtonElement;
const statusEl = document.getElementById('status') as HTMLSpanElement;
const accountCard = document.getElementById('account-card') as HTMLDivElement;
const authErrorEl = document.getElementById('auth-error') as HTMLParagraphElement;

let selectShortcutValue = DEFAULT_SELECT_SHORTCUT;
let sendShortcutValue = DEFAULT_SEND_SHORTCUT;

let statusTimer: number | undefined;

function showStatus(message: string, kind: 'ok' | 'error'): void {
  window.clearTimeout(statusTimer);
  statusEl.textContent = message;
  statusEl.className = `status ${kind}`;
  if (kind === 'ok') {
    statusTimer = window.setTimeout(() => {
      statusEl.textContent = '';
      statusEl.className = 'status';
    }, 2500);
  }
}

function showAuthError(message: string): void {
  authErrorEl.textContent = message;
  authErrorEl.hidden = message.length === 0;
}

function validateApiUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function renderAccount(session: AuthSession | null): void {
  accountCard.innerHTML = '';

  if (session) {
    const info = document.createElement('div');
    info.className = 'user-info';

    if (session.user.picture) {
      const img = document.createElement('img');
      img.className = 'avatar';
      img.src = session.user.picture;
      img.alt = session.user.name;
      img.referrerPolicy = 'no-referrer';
      info.appendChild(img);
    }

    const text = document.createElement('div');
    text.className = 'user-text';

    const nameEl = document.createElement('div');
    nameEl.className = 'user-name';
    nameEl.textContent = session.user.name;

    const emailEl = document.createElement('div');
    emailEl.className = 'user-email';
    emailEl.textContent = session.user.email;

    text.append(nameEl, emailEl);
    info.appendChild(text);

    const signOutBtn = document.createElement('button');
    signOutBtn.type = 'button';
    signOutBtn.className = 'btn-secondary';
    signOutBtn.textContent = 'Sign out';
    signOutBtn.addEventListener('click', async () => {
      signOutBtn.disabled = true;
      showAuthError('');
      try {
        await requestSignOut();
        renderAccount(null);
      } catch (err) {
        showAuthError(err instanceof Error ? err.message : String(err));
        signOutBtn.disabled = false;
      }
    });

    accountCard.append(info, signOutBtn);
    return;
  }

  const label = document.createElement('span');
  label.className = 'signed-out-text';
  label.textContent = 'Not signed in';

const GOOGLE_G_ICON = `<svg width="16" height="16" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>`;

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
      renderAccount(nextSession);
    } catch (err) {
      showAuthError(err instanceof Error ? err.message : String(err));
      signInBtn.disabled = false;
      signInBtn.innerHTML = `${GOOGLE_G_ICON}<span>Sign in with Google</span>`;
    }
  });

  accountCard.append(label, signInBtn);
}

function updateShortcutInputs(): void {
  selectShortcutInput.value = formatShortcut(selectShortcutValue);
  sendShortcutInput.value = formatShortcut(sendShortcutValue);
}

function bindShortcutRecorder(
  input: HTMLInputElement,
  getValue: () => string,
  setValue: (next: string) => void
): void {
  input.addEventListener('focus', () => {
    input.classList.add('recording');
    input.value = 'Press keys…';
  });

  input.addEventListener('blur', () => {
    input.classList.remove('recording');
    input.value = formatShortcut(getValue());
  });

  input.addEventListener('keydown', (event) => {
    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      input.blur();
      return;
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      setValue('');
      input.blur();
      return;
    }

    const combo = eventToShortcut(event);
    if (!combo) return;

    setValue(combo);
    input.blur();
  });
}

async function init(): Promise<void> {
  redirectUriInput.value = getRedirectUri();
  const [settings, session] = await Promise.all([getSettings(), getAuthSession()]);
  apiUrlInput.value = settings.apiUrl;
  clientIdInput.value = settings.googleClientId;
  selectShortcutValue = settings.selectShortcut;
  sendShortcutValue = settings.sendShortcut;
  updateShortcutInputs();
  renderAccount(session);
}

bindShortcutRecorder(
  selectShortcutInput,
  () => selectShortcutValue,
  (next) => {
    selectShortcutValue = next;
  }
);

bindShortcutRecorder(
  sendShortcutInput,
  () => sendShortcutValue,
  (next) => {
    sendShortcutValue = next;
  }
);

resetShortcutsBtn.addEventListener('click', () => {
  selectShortcutValue = DEFAULT_SELECT_SHORTCUT;
  sendShortcutValue = DEFAULT_SEND_SHORTCUT;
  updateShortcutInputs();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const validatedUrl = validateApiUrl(apiUrlInput.value);
  if (validatedUrl === null) {
    showStatus('Please enter a valid http:// or https:// URL.', 'error');
    apiUrlInput.focus();
    return;
  }

  const googleClientId = clientIdInput.value.trim();
  apiUrlInput.value = validatedUrl;
  clientIdInput.value = googleClientId;

  await saveSettings({
    apiUrl: validatedUrl,
    googleClientId,
    selectShortcut: selectShortcutValue,
    sendShortcut: sendShortcutValue,
  });
  showStatus('Saved', 'ok');
});

resetBtn.addEventListener('click', async () => {
  apiUrlInput.value = '';
  clientIdInput.value = '';
  selectShortcutValue = DEFAULT_SELECT_SHORTCUT;
  sendShortcutValue = DEFAULT_SEND_SHORTCUT;
  updateShortcutInputs();
  await saveSettings({
    apiUrl: '',
    googleClientId: '',
    selectShortcut: selectShortcutValue,
    sendShortcut: sendShortcutValue,
  });
  showStatus('Cleared', 'ok');
});

copyRedirectBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(redirectUriInput.value);
    copyRedirectBtn.textContent = 'Copied!';
    window.setTimeout(() => {
      copyRedirectBtn.textContent = 'Copy';
    }, 1500);
  } catch {
    redirectUriInput.select();
  }
});

onAuthSessionChanged((session) => renderAccount(session));

void init();
