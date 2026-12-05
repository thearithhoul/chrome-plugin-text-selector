import { getSettings } from './settings';

export interface GoogleUser {
  sub: string;
  name: string;
  email: string;
  picture?: string;
}

export interface AuthSession {
  accessToken: string;
  expiresAt: number;
  user: GoogleUser;
}

const AUTH_STORAGE_KEY = 'googleAuthSession';
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const OAUTH_SCOPES = ['openid', 'email', 'profile'].join(' ');

function createStateToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getRedirectUri(): string {
  return chrome.identity.getRedirectURL();
}

export async function getAuthSession(): Promise<AuthSession | null> {
  const result = await chrome.storage.local.get(AUTH_STORAGE_KEY);
  const raw = result[AUTH_STORAGE_KEY] as AuthSession | undefined;
  if (!raw || typeof raw.accessToken !== 'string' || typeof raw.expiresAt !== 'number') {
    return null;
  }
  if (Date.now() >= raw.expiresAt - 60_000) {
    await chrome.storage.local.remove(AUTH_STORAGE_KEY);
    return null;
  }
  return raw;
}

export async function getValidAccessToken(): Promise<string | null> {
  const session = await getAuthSession();
  return session?.accessToken ?? null;
}

export function onAuthSessionChanged(callback: (session: AuthSession | null) => void): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ): void => {
    if (areaName !== 'local' || !(AUTH_STORAGE_KEY in changes)) return;
    void getAuthSession().then(callback);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export async function performGoogleSignIn(): Promise<AuthSession> {
  const { googleClientId } = await getSettings();
  const clientId = googleClientId.trim();
  if (!clientId) {
    throw new Error('Google OAuth Client ID is not configured. Add it in Extension Settings.');
  }

  const redirectUri = getRedirectUri();
  const state = createStateToken();

  const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set('scope', OAUTH_SCOPES);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'select_account');

  const responseUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl.toString(),
    interactive: true,
  });

  if (!responseUrl) {
    throw new Error('Sign-in was cancelled.');
  }

  const hash = new URL(responseUrl).hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);

  const oauthError = params.get('error');
  if (oauthError) {
    throw new Error(`Google OAuth error: ${oauthError}`);
  }

  const returnedState = params.get('state');
  if (returnedState !== state) {
    throw new Error('OAuth state mismatch. Please try signing in again.');
  }

  const accessToken = params.get('access_token');
  const expiresInSec = Number.parseInt(params.get('expires_in') ?? '3600', 10);
  if (!accessToken) {
    throw new Error('No access token returned by Google.');
  }

  const userRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!userRes.ok) {
    throw new Error(`Failed to fetch Google user profile (${userRes.status}).`);
  }

  const profile = (await userRes.json()) as {
    sub?: string;
    name?: string;
    email?: string;
    picture?: string;
  };

  const session: AuthSession = {
    accessToken,
    expiresAt: Date.now() + (Number.isNaN(expiresInSec) ? 3600 : expiresInSec) * 1000,
    user: {
      sub: profile.sub ?? '',
      name: profile.name ?? profile.email ?? 'Google User',
      email: profile.email ?? '',
      picture: profile.picture,
    },
  };

  await chrome.storage.local.set({ [AUTH_STORAGE_KEY]: session });
  return session;
}

export async function performSignOut(): Promise<void> {
  const session = await getAuthSession();
  await chrome.storage.local.remove(AUTH_STORAGE_KEY);
  if (session?.accessToken) {
    try {
      await fetch(`${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(session.accessToken)}`, {
        method: 'POST',
      });
    } catch {
      // Ignore network errors during token revocation
    }
  }
}

interface AuthMessageResponse {
  ok: boolean;
  session?: AuthSession;
  error?: string;
}

export async function requestSignIn(): Promise<AuthSession> {
  const res = (await chrome.runtime.sendMessage({ type: 'AUTH_SIGN_IN' })) as
    | AuthMessageResponse
    | undefined;
  if (!res?.ok || !res.session) {
    throw new Error(res?.error ?? 'Sign-in failed.');
  }
  return res.session;
}

export async function requestSignOut(): Promise<void> {
  const res = (await chrome.runtime.sendMessage({ type: 'AUTH_SIGN_OUT' })) as
    | AuthMessageResponse
    | undefined;
  if (res && !res.ok) {
    throw new Error(res.error ?? 'Sign-out failed.');
  }
}
