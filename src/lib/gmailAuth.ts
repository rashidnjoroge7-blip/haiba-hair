import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import { auth } from './firebase';

/** Exact Gmail scopes configured via Google Workspace OAuth */
export const GMAIL_SCOPES = [
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
] as const;

// Strictly in-memory token cache (never stored in localStorage or sessionStorage)
let cachedGmailAccessToken: string | null = null;
let cachedGmailEmail: string | null = null;
let authListenerBound = false;

function ensureLogoutClearsToken(): void {
  if (authListenerBound) return;
  authListenerBound = true;
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedGmailAccessToken = null;
      cachedGmailEmail = null;
    }
  });
}

ensureLogoutClearsToken();

function createGmailProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'consent' });
  return provider;
}

export async function connectGmailWithGoogle(): Promise<{
  user: User;
  accessToken: string;
}> {
  ensureLogoutClearsToken();
  const provider = createGmailProvider();
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain a Gmail access token. Please try signing in again.');
  }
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
