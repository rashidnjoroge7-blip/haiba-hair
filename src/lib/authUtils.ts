/**
 * Shared authentication constants and user-friendly Firebase Auth error mapping.
 * Kept free of Firebase client SDK imports so both browser and server code can reuse it.
 */
export const BOOTSTRAP_ADMIN_EMAIL = 'rashidnjoroge7@gmail.com';

export function mapFirebaseAuthError(
  err: unknown,
  fallback = 'Google sign-in could not be completed. Please try again.',
  contextEmail?: string | null,
): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code || '');
    switch (code) {
      case 'auth/popup-blocked':
        return 'Sign-in popup was blocked by your browser. Allow popups for this site (or open this page in Chrome/Safari instead of an in-app browser) and try again.';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return 'Google sign-in was cancelled before finishing.';
      case 'auth/unauthorized-domain':
        return 'This domain is not authorized for Google Sign-In in Firebase Authentication. Contact the site administrator.';
      case 'auth/user-mismatch':
        return contextEmail
          ? `Please select the same Google account you signed in with (${contextEmail}) so your admin session stays active.`
          : 'Please select the same Google account you are currently signed in with so your admin session stays active.';
      case 'auth/account-exists-with-different-credential':
        return 'An account already exists with this email using a different sign-in method.';
      case 'auth/network-request-failed':
        return 'Network error during sign-in. Check your internet connection and try again.';
      case 'auth/too-many-requests':
        return 'Too many sign-in attempts. Please wait a moment and try again.';
      case 'auth/user-disabled':
        return 'This Google account has been disabled in Firebase Authentication.';
      case 'auth/internal-error':
        return 'Google Sign-In hit a temporary error. Please refresh and try again.';
      default:
        break;
    }
  }
  if (err instanceof Error && err.message && !err.message.startsWith('Firebase:')) {
    return err.message;
  }
  return fallback;
}
