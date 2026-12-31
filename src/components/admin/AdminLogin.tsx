import { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { AlertCircle, ArrowLeft, Lock } from 'lucide-react';
import { mapFirebaseAuthError } from '../../lib/authUtils';
import { auth, googleProvider } from '../../lib/firebase';
import { checkAdminAccess } from '../../lib/storeService';
import { GoogleSignInButton } from '../GoogleSignInButton';
import { ThemeToggle } from '../ThemeToggle';

interface AdminLoginProps {
  onSuccess: () => void;
  onBackToStore: () => void;
  unauthorizedEmail?: string | null;
  unverifiedEmail?: string | null;
}

export function AdminLogin({
  onSuccess,
  onBackToStore,
  unauthorizedEmail,
  unverifiedEmail,
}: AdminLoginProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(
    unverifiedEmail
      ? `The Google account ${unverifiedEmail} does not have a verified email address.`
      : unauthorizedEmail
        ? `The account ${unauthorizedEmail} is not authorized to access the HaibaHair admin portal.`
        : '',
  );

  const handleGoogleLogin = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const access = await checkAdminAccess(
        cred.user.uid,
        cred.user.email,
        cred.user.emailVerified,
      );

      if (access.status === 'error') {
        setErrorMsg(access.message);
        setLoading(false);
        return;
      }

      if (access.status === 'denied') {
        const deniedEmail = cred.user.email || 'this account';
        const verified = cred.user.emailVerified;
        try {
          await signOut(auth);
        } catch {
          // ignore sign-out error; still display denial message
        }
        setErrorMsg(
          !verified
            ? `Access denied for ${deniedEmail}. Please sign in with a verified Google account.`
            : `Access denied for ${deniedEmail}. Sign in with an authorized store administrator account.`,
        );
        setLoading(false);
        return;
      }

      onSuccess();
    } catch (err) {
      setErrorMsg(
        mapFirebaseAuthError(err, 'Sign-in was cancelled or failed. Please try again.'),
      );
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-obsidian-950 flex flex-col items-center justify-center px-4 py-12">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 space-y-6">
        <div className="space-y-2">
          <div className="w-10 h-10 rounded-lg bg-gold-500/15 border border-gold-500/35 flex items-center justify-center text-gold-400">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="font-display text-2xl font-medium text-zinc-900 dark:text-white pt-1">
            Haiba<span className="text-gold-400">Hair</span> Admin
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Sign in with your verified administrator Google account to manage haibahair.co.ke inventory, orders, delivery rates, and Pesapal settings.
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-800 dark:text-rose-200 leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-col items-stretch [&>button]:w-full">
          <GoogleSignInButton
            onClick={handleGoogleLogin}
            disabled={loading}
            label={loading ? 'Verifying account...' : 'Sign in with Google'}
          />
        </div>

        <p className="text-[11px] text-zinc-500 leading-relaxed">
          On mobile, open this page in Chrome or Safari if an in-app browser blocks the Google sign-in popup.
        </p>

        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs text-zinc-500">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 hover:text-gold-300 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Storefront</span>
          </button>
          <span>Role-verified via Firebase</span>
        </div>
      </div>
    </div>
  );
}

