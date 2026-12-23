import { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { AlertCircle, ArrowLeft, Lock } from 'lucide-react';
import { auth, googleProvider } from '../../lib/firebase';
import { checkIsAuthorizedAdmin } from '../../lib/storeService';

interface AdminLoginProps {
  onSuccess: () => void;
  onBackToStore: () => void;
  unauthorizedEmail?: string | null;
}

export function AdminLogin({ onSuccess, onBackToStore, unauthorizedEmail }: AdminLoginProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(
    unauthorizedEmail
      ? `The account ${unauthorizedEmail} is not authorized to access the HaibaHair admin portal.`
      : '',
  );

  const handleGoogleLogin = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const ok = await checkIsAuthorizedAdmin(cred.user.uid, cred.user.email);
      if (!ok) {
        await signOut(auth);
        setErrorMsg(
          `Access denied for ${cred.user.email || 'this account'}. Sign in with the authorized store administrator account.`,
        );
        setLoading(false);
        return;
      }
      onSuccess();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Sign-in was cancelled or failed. Please try again.',
      );
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-obsidian-950 flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-obsidian-900 border border-zinc-800 rounded-xl p-8 space-y-6">
        <div className="space-y-2">
          <div className="w-10 h-10 rounded-lg bg-gold-500/15 border border-gold-500/35 flex items-center justify-center text-gold-400">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="font-display text-2xl font-medium text-white pt-1">
            Haiba<span className="text-gold-400">Hair</span> Admin
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Sign in with your verified administrator Google account to manage haibahair.co.ke inventory, orders, delivery rates, and Pesapal settings.
          </p>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading}
          className="w-full py-3 px-4 rounded-lg bg-gold-500 text-obsidian-950 text-sm font-semibold hover:bg-gold-400 disabled:opacity-60 transition-colors cursor-pointer"
        >
          {loading ? 'Verifying account...' : 'Sign in with Google'}
        </button>

        <div className="pt-4 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-500">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-gold-300 cursor-pointer"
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
