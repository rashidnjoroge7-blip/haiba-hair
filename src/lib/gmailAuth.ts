import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { auth } from './firebase';

/** Minimal Gmail scopes needed for reading, sending, marking read, and trashing messages */
export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
] as const;

// Strictly in-memory token cache (never stored in localStorage or sessionStorage)
let cachedGmailAccessToken: string | null = null;
let cachedGmailEmail: string | null = null;
let lastBoundUid: string | null = null;
let authListenerBound = false;

function ensureLogoutClearsToken(): void {
  if (authListenerBound) return;
  authListenerBound = true;
  onAuthStateChanged(auth, (user) => {
    const nextUid = user?.uid ?? null;
    if (!nextUid || (lastBoundUid && nextUid !== lastBoundUid)) {
      cachedGmailAccessToken = null;
      cachedGmailEmail = null;
    }
    lastBoundUid = nextUid;
  });
}

ensureLogoutClearsToken();

function createGmailProvider(loginHint?: string | null): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = { prompt: 'consent' };
  if (loginHint) {
    params.login_hint = loginHint;
  }
  provider.setCustomParameters(params);
  return provider;
}

export async function connectGmailWithGoogle(): Promise<{
  user: User;
  accessToken: string;
}> {
  ensureLogoutClearsToken();
  const currentUser = auth.currentUser;
  const provider = createGmailProvider(currentUser?.email);

  // Reauthenticate the active admin user so selecting a different Google account
  // throws auth/user-mismatch instead of silently replacing the admin session.
  const result = currentUser
    ? await reauthenticateWithPopup(currentUser, provider)
    : await signInWithPopup(auth, provider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain a Gmail access token. Please try signing in again.');
  }
  lastBoundUid = result.user.uid;
  cachedGmailAccessToken = credential.accessToken;
  cachedGmailEmail = result.user.email || null;
  return { user: result.user, accessToken: credential.accessToken };
}

export function getGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function getConnectedGmailHint(): string | null {
  return cachedGmailEmail;
}

export function clearGmailAccessToken(): void {
  cachedGmailAccessToken = null;
  cachedGmailEmail = null;
}
