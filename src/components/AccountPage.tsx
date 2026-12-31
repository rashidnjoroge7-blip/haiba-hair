import React, { useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Download,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  MailCheck,
  Package,
  ShieldCheck,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { saveCheckoutPrefs } from '../lib/checkoutPrefs';
import { auth, googleProvider } from '../lib/firebase';
import { formatDateTime, formatKes, isValidKenyanPhone, normalizeKenyanPhone } from '../lib/format';
import type { Order, StorefrontSettings, UserProfile } from '../lib/types';
import {
  deleteUserProfile,
  isSafeAvatarUrl,
  listCustomerOrders,
  mapAuthErrorMessage,
  saveUserProfile,
} from '../lib/userService';
import { userProfileSchema, validateSafe } from '../lib/validation';
import { GoogleSignInButton } from './GoogleSignInButton';
import { getFulfillmentTone, getPaymentTone, StatusBadge } from './StatusText';

type AuthMode = 'login' | 'signup' | 'reset';
type ProfileTab = 'profile' | 'orders' | 'security';

interface AccountPageProps {
  initialAuthMode: 'login' | 'signup';
  authUser: User | null;
  authReady: boolean;
  userProfile: UserProfile | null;
  settings: StorefrontSettings;
  onProfileUpdated: (profile: UserProfile | null) => void;
  onNavigate: (path: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function AccountPage({
  initialAuthMode,
  authUser,
  authReady,
  userProfile,
  settings,
  onProfileUpdated,
  onNavigate,
  onNotify,
}: AccountPageProps) {
  const [authMode, setAuthMode] = useState<AuthMode>(initialAuthMode);
  const [tab, setTab] = useState<ProfileTab>('profile');

  // Auth form fields
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  // Profile form fields
  const enabledZones = useMemo(
    () => settings.deliveryZones.filter((z) => z.enabled),
    [settings.deliveryZones],
  );
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [deliveryZoneId, setDeliveryZoneId] = useState(enabledZones[0]?.id || 'nyali');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileMessage, setProfileMessage] = useState('');

  // Orders tab state
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersLoadedForUid, setOrdersLoadedForUid] = useState<string | null>(null);
  const [ordersError, setOrdersError] = useState('');

  // Security & privacy actions
  const [sendingVerification, setSendingVerification] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    setAuthMode(initialAuthMode);
    setAuthError('');
    setAuthNotice('');
  }, [initialAuthMode]);

  useEffect(() => {
    if (!confirmDeleteOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleteBusy) setConfirmDeleteOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmDeleteOpen, deleteBusy]);

  // Sync profile form when user or stored profile changes
  useEffect(() => {
    if (!authUser) return;
    setDisplayName(userProfile?.displayName || authUser.displayName || '');
    setPhone(userProfile?.phone || '');
    const preferredZone = userProfile?.deliveryZoneId || '';
    if (preferredZone && enabledZones.some((z) => z.id === preferredZone)) {
      setDeliveryZoneId(preferredZone);
    } else if (enabledZones[0]?.id) {
      setDeliveryZoneId(enabledZones[0].id);
    }
    setDeliveryAddress(userProfile?.deliveryAddress || '');
    setMarketingOptIn(Boolean(userProfile?.marketingOptIn));
    setProfileErrors({});
    setProfileMessage('');
  }, [authUser, userProfile, enabledZones]);

  // Lazy-load customer orders when switching to the Orders tab
  useEffect(() => {
    if (!authUser || tab !== 'orders' || ordersLoadedForUid === authUser.uid) return;
    let active = true;
    setOrdersLoading(true);
    setOrdersError('');
    listCustomerOrders(authUser.uid)
      .then((list) => {
        if (!active) return;
        setOrders(list);
        setOrdersLoadedForUid(authUser.uid);
      })
      .catch(() => {
        if (!active) return;
        setOrdersError('Could not load your orders right now. Please try again.');
      })
      .finally(() => {
        if (active) setOrdersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authUser, tab, ordersLoadedForUid]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const u = cred.user;
      if (u.displayName && u.email && !userProfile) {
        try {
          const saved = await saveUserProfile(u.uid, {
            displayName: u.displayName.slice(0, 120),
            email: u.email,
            phone: '',
            deliveryZoneId: enabledZones[0]?.id || '',
            deliveryAddress: '',
            marketingOptIn: false,
          });
          onProfileUpdated(saved);
        } catch {
          // Non-fatal: user can still complete profile on the next screen
        }
      }
      onNotify(`Welcome back${u.displayName ? `, ${u.displayName.split(' ')[0]}` : ''}!`);
      onNavigate('/account');
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');

    const cleanEmail = authEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthError('Please enter a valid email address.');
      return;
    }

    if (authMode === 'reset') {
      setAuthBusy(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setAuthNotice('If an account exists for that email, a password reset link has been sent.');
      } catch (err) {
        setAuthError(mapAuthErrorMessage(err));
      } finally {
        setAuthBusy(false);
      }
      return;
    }

    if (authPassword.length < 6) {
      setAuthError('Password must be at least 6 characters long.');
      return;
    }

    if (authMode === 'signup') {
      const trimmedName = authName.trim();
      if (trimmedName.length < 2) {
        setAuthError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (authPassword !== authConfirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthBusy(true);
    try {
      if (authMode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, authPassword);
        const trimmedName = authName.trim().slice(0, 120);
        await updateProfile(cred.user, { displayName: trimmedName });
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Allow onboarding to continue even if verification email rate-limits
        }
        try {
          const profile = await saveUserProfile(cred.user.uid, {
            displayName: trimmedName,
            email: cleanEmail,
            phone: '',
            deliveryZoneId: enabledZones[0]?.id || '',
            deliveryAddress: '',
            marketingOptIn: false,
          });
          onProfileUpdated(profile);
        } catch {
          // User can retry saving from the profile screen
        }
        setAuthPassword('');
        setAuthConfirmPassword('');
        onNotify('Account created! Please check your email to verify your address.');
        onNavigate('/account');
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, authPassword);
        setAuthPassword('');
        onNotify('Signed in successfully.');
        onNavigate('/account');
      }
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;
    setProfileErrors({});
    setProfileMessage('');

    const rawPhone = phone.trim();
    const formattedPhone =
      rawPhone && isValidKenyanPhone(rawPhone) ? normalizeKenyanPhone(rawPhone) : rawPhone;

    const validation = validateSafe(userProfileSchema, {
      uid: authUser.uid,
      displayName: displayName.trim(),
      email: authUser.email || userProfile?.email || '',
      phone: formattedPhone,
      deliveryZoneId: deliveryZoneId.trim(),
      deliveryAddress: deliveryAddress.trim(),
      marketingOptIn,
    });

    if (!validation.ok) {
      setProfileErrors(validation.fieldErrors);
      return;
    }

    setProfileSaving(true);
    try {
      const saved = await saveUserProfile(authUser.uid, {
        displayName: validation.data.displayName,
        email: validation.data.email,
        phone: validation.data.phone,
        deliveryZoneId: validation.data.deliveryZoneId,
        deliveryAddress: validation.data.deliveryAddress,
        marketingOptIn: validation.data.marketingOptIn,
      });
      if (authUser.displayName !== validation.data.displayName) {
        await updateProfile(authUser, { displayName: validation.data.displayName }).catch(() => {
          // Non-fatal if Auth display name sync fails
        });
      }
      // Keep checkout autofill in sync locally
      saveCheckoutPrefs({
        fullName: saved.displayName,
        email: saved.email,
        phone: saved.phone,
        deliveryZoneId: saved.deliveryZoneId,
        deliveryAddress: saved.deliveryAddress,
      });
      onProfileUpdated(saved);
      setPhone(saved.phone);
      setProfileMessage('Your profile and delivery defaults have been saved.');
      onNotify('Profile saved.');
    } catch {
      onNotify('Could not save your profile right now. Please try again.', 'error');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleResendVerification = async () => {
    if (!authUser) return;
    setSendingVerification(true);
    try {
      await sendEmailVerification(authUser);
      onNotify('Verification email sent. Check your inbox and spam folder.');
    } catch (err) {
      onNotify(mapAuthErrorMessage(err), 'error');
    } finally {
      setSendingVerification(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!authUser?.email) return;
    setSendingReset(true);
    try {
      await sendPasswordResetEmail(auth, authUser.email);
      onNotify('Password reset link sent to your email.');
    } catch (err) {
      onNotify(mapAuthErrorMessage(err), 'error');
    } finally {
      setSendingReset(false);
    }
  };

  const handleExportMyData = () => {
    if (!authUser) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      account: {
        uid: authUser.uid,
        email: authUser.email,
        displayName: userProfile?.displayName || authUser.displayName || '',
        emailVerified: authUser.emailVerified,
        providers: authUser.providerData.map((p) => p.providerId),
      },
      profile: userProfile
        ? {
            phone: userProfile.phone,
            deliveryZoneId: userProfile.deliveryZoneId,
            deliveryAddress: userProfile.deliveryAddress,
            marketingOptIn: userProfile.marketingOptIn,
          }
        : null,
      ordersCount: orders.length,
      orders: orders.map((o) => ({
        merchantReference: o.merchantReference,
        totalKes: o.totalKes,
        paymentStatus: o.paymentStatus,
        fulfillmentStatus: o.fulfillmentStatus,
        deliveryZoneName: o.deliveryZoneName,
        itemCount: o.items.reduce((sum, item) => sum + item.quantity, 0),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `haibahair-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Profile data export downloaded.');
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      onProfileUpdated(null);
      setOrders([]);
      setOrdersLoadedForUid(null);
      onNotify('You have been signed out.');
      onNavigate('/');
    } catch (err) {
      onNotify(mapAuthErrorMessage(err), 'error');
    }
  };

  const handleDeleteAccount = async () => {
    if (!authUser) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      // Avoid deleting the Firestore profile if Firebase Auth would reject account deletion
      // due to a stale sign-in session.
      const lastSignInMs = authUser.metadata.lastSignInTime
        ? Date.parse(authUser.metadata.lastSignInTime)
        : 0;
      if (lastSignInMs && Date.now() - lastSignInMs > 4.5 * 60 * 1000) {
        setDeleteError(
          'For your security, please sign out and sign back in first, then delete your account.',
        );
        return;
      }
      await deleteUserProfile(authUser.uid);
      await deleteUser(authUser);
      onProfileUpdated(null);
      setConfirmDeleteOpen(false);
      onNotify('Your profile and account have been deleted.');
      onNavigate('/');
    } catch (err) {
      setDeleteError(mapAuthErrorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 flex flex-col items-center justify-center gap-3 text-sm text-zinc-600 dark:text-zinc-400">
        <Loader2 className="w-6 h-6 animate-spin text-gold-400" />
        <span>Loading your account...</span>
      </div>
    );
  }

  // Signed-out view: Sign In / Create Account / Reset Password
  if (!authUser) {
    return (
      <section className="max-w-md mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-6 sm:p-8 shadow-xl">
          <div className="text-center mb-6">
            <h1 className="font-display text-2xl sm:text-3xl text-zinc-900 dark:text-white">
              {authMode === 'signup'
                ? 'Create Your Account'
                : authMode === 'reset'
                  ? 'Reset Password'
                  : 'Welcome Back'}
            </h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              {authMode === 'signup'
                ? 'Save your Mombasa or Kenya delivery address and track orders easily.'
                : authMode === 'reset'
                  ? 'Enter your email and we will send a secure password reset link.'
                  : 'Sign in to access your saved delivery profile and order history.'}
            </p>
          </div>

          {authMode !== 'reset' && (
            <div
              role="tablist"
              aria-label="Account mode"
              className="grid grid-cols-2 p-1 rounded-xl bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 mb-6"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'login'}
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'login'
                    ? 'bg-gold-500 text-[#09090B]'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'signup'}
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'signup'
                    ? 'bg-gold-500 text-[#09090B]'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs text-rose-900 dark:text-rose-200 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {authNotice && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed"
            >
              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>{authNotice}</span>
            </div>
          )}

          {authMode !== 'reset' && (
            <>
              <div className="flex justify-center">
                <div className="w-full [&_button]:w-full">
                  <GoogleSignInButton
                    onClick={() => void handleGoogleSignIn()}
                    disabled={authBusy}
                    label={authMode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
                  />
                </div>
              </div>

              <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-zinc-500">
                <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
                <span>or with email</span>
                <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
              </div>
            </>
          )}

          <form onSubmit={handleEmailAuthSubmit} className="space-y-4">
            {authMode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-full-name"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="auth-full-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  placeholder="e.g. Amina Hassan"
                  className="w-full h-11 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-11 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
              />
            </div>

            {authMode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Password
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('reset');
                        setAuthError('');
                        setAuthNotice('');
                      }}
                      className="text-xs text-gold-400 hover:text-gold-300 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder={authMode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                    className="w-full h-11 pl-3.5 pr-10 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {authMode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={authConfirmPassword}
                  onChange={(e) => setAuthConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full h-11 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full h-11 rounded-lg bg-gold-500 text-[#09090B] text-sm font-semibold hover:bg-gold-400 active:scale-[0.99] transition-all disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {authMode === 'signup'
                  ? 'Create Account'
                  : authMode === 'reset'
                    ? 'Send Reset Link'
                    : 'Sign In'}
              </span>
            </button>

            {authMode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className="w-full py-2 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                Back to Sign In
              </button>
            )}
          </form>

          <p className="mt-6 text-center text-[11px] text-zinc-500 leading-relaxed">
            By continuing, you agree to our{' '}
            <button
              type="button"
              onClick={() => onNavigate('/terms')}
              className="underline hover:text-gold-300 cursor-pointer"
            >
              Terms
            </button>{' '}
            and{' '}
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="underline hover:text-gold-300 cursor-pointer"
            >
              Privacy Policy (KDPA 2019)
            </button>
            .
          </p>
        </div>
      </section>
    );
  }

  // Signed-in Customer Profile View
  const safeAvatar = isSafeAvatarUrl(authUser.photoURL);
  const resolvedName = userProfile?.displayName || authUser.displayName || authUser.email?.split('@')[0] || 'Customer';
  const initials = resolvedName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'HH';
  const hasPasswordProvider = authUser.providerData.some((p) => p.providerId === 'password');
  const providerLabels = authUser.providerData.map((p) =>
    p.providerId === 'google.com'
      ? 'Google'
      : p.providerId === 'password'
        ? 'Email & Password'
        : p.providerId,
  );

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      {/* Profile header card */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          {safeAvatar ? (
            <img
              src={safeAvatar}
              alt={resolvedName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full object-cover border border-gold-500/40 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-gold-500/15 border border-gold-500/40 text-gold-300 font-display text-xl flex items-center justify-center shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-2xl text-zinc-900 dark:text-white truncate">
              {resolvedName}
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 truncate">{authUser.email}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
              {authUser.emailVerified ? (
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                  <MailCheck className="w-3.5 h-3.5" />
                  Email verified
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleResendVerification()}
                  disabled={sendingVerification}
                  className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 hover:underline font-medium cursor-pointer disabled:opacity-60"
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>{sendingVerification ? 'Sending...' : 'Verify email — resend link'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-rose-500/50 hover:text-rose-600 dark:hover:text-rose-300 transition-colors shrink-0 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Profile sections"
        className="mt-6 flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-zinc-200 dark:border-zinc-800"
      >
        {(
          [
            { id: 'profile', label: 'Profile & Delivery', icon: UserIcon },
            { id: 'orders', label: 'My Orders', icon: Package },
            { id: 'security', label: 'Security & Privacy', icon: ShieldCheck },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'border-gold-400 text-zinc-900 dark:text-white'
                  : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab panels */}
      <div className="mt-6">
        {tab === 'profile' && (
          <form
            onSubmit={handleProfileSave}
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-6 sm:p-8 space-y-5"
          >
            <div>
              <h2 className="font-display text-xl text-zinc-900 dark:text-white">
                Contact &amp; Delivery Defaults
              </h2>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Save your details once to pre-fill checkout for Mombasa same-day delivery or nationwide Kenya courier.
              </p>
            </div>

            {profileMessage && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200"
              >
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{profileMessage}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="profile-name"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
                />
                {profileErrors.displayName && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{profileErrors.displayName}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="profile-phone"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Kenyan Phone Number (M-Pesa / WhatsApp)
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0712345678"
                  className="w-full h-11 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
                />
                {profileErrors.phone && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{profileErrors.phone}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="profile-zone"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Default Delivery Zone
                </label>
                <select
                  id="profile-zone"
                  value={deliveryZoneId}
                  onChange={(e) => setDeliveryZoneId(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
                >
                  {enabledZones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name} — {formatKes(zone.feeKes)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="profile-email-readonly"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Account Email
                </label>
                <input
                  id="profile-email-readonly"
                  type="email"
                  readOnly
                  value={authUser.email || ''}
                  className="w-full h-11 px-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-900/60 text-sm text-zinc-600 dark:text-zinc-400 cursor-not-allowed"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-address"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Building, Estate, or Landmark
              </label>
              <textarea
                id="profile-address"
                rows={2}
                maxLength={300}
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="e.g. Links Road, Nyali — Court Gate B, Apartment 4"
                className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 focus:border-gold-500"
              />
              {profileErrors.deliveryAddress && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{profileErrors.deliveryAddress}</p>
              )}
            </div>

            <label className="flex items-start gap-3 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#C8A24A]"
              />
              <span className="text-xs leading-relaxed">
                Receive restock alerts and private launch offers from HaibaHair (you can opt out anytime under KDPA 2019).
              </span>
            </label>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="submit"
                disabled={profileSaving}
                className="px-6 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
              >
                {profileSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{profileSaving ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        )}

        {tab === 'orders' && (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="font-display text-xl text-zinc-900 dark:text-white">My Orders</h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Orders placed while signed in appear here automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/track')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-gold-400 hover:text-gold-300 cursor-pointer"
              >
                Track guest order
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {ordersLoading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-gold-400" />
                Loading orders...
              </div>
            ) : ordersError ? (
              <p className="py-8 text-center text-sm text-rose-600 dark:text-rose-400">{ordersError}</p>
            ) : orders.length === 0 ? (
              <div className="py-12 text-center">
                <Package className="w-8 h-8 mx-auto text-zinc-400 mb-3" />
                <p className="text-sm text-zinc-700 dark:text-zinc-300 font-medium">
                  No orders linked to this account yet.
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Explore our 100% human hair wigs, bundles, and HD closures.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="mt-5 px-5 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 cursor-pointer"
                >
                  Shop Collection
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((order) => {
                  const unitCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
                  return (
                    <div
                      key={order.merchantReference}
                      className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-950 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-white">
                            {order.merchantReference}
                          </span>
                          <StatusBadge
                            label={order.paymentStatus}
                            tone={getPaymentTone(order.paymentStatus)}
                          />
                          <StatusBadge
                            label={order.fulfillmentStatus}
                            tone={getFulfillmentTone(order.fulfillmentStatus)}
                          />
                        </div>
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">
                          {unitCount} {unitCount === 1 ? 'unit' : 'units'} · {order.deliveryZoneName} ·{' '}
                          {formatDateTime(order.createdAt)}
                        </p>
                      </div>
                      <div className="sm:text-right shrink-0">
                        <p className="font-mono tabular-nums text-sm font-semibold text-gold-400">
                          {formatKes(order.totalKes)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'security' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-6 sm:p-8 space-y-4">
              <h2 className="font-display text-xl text-zinc-900 dark:text-white">Sign-In &amp; Security</h2>
              <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-zinc-200 dark:border-zinc-800 text-sm">
                <div>
                  <p className="font-medium text-zinc-900 dark:text-white">Sign-in method</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    {providerLabels.join(', ') || 'Firebase Auth'}
                  </p>
                </div>
                {hasPasswordProvider && authUser.email && (
                  <button
                    type="button"
                    disabled={sendingReset}
                    onClick={() => void handleSendPasswordReset()}
                    className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 hover:text-gold-300 cursor-pointer disabled:opacity-60"
                  >
                    {sendingReset ? 'Sending...' : 'Send password reset email'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <div>
                  <p className="font-medium text-zinc-900 dark:text-white">Your Data (KDPA 2019)</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Download a JSON copy of your saved profile and linked order summary.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportMyData}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 hover:text-gold-300 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export My Data
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-rose-500/30 bg-obsidian-900 p-6 sm:p-8 space-y-3">
              <h3 className="font-display text-lg text-rose-700 dark:text-rose-400">Delete Account</h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Permanently remove your saved profile and sign-in credentials. Completed order records required for tax and accounting remain securely archived.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDeleteError('');
                  setConfirmDeleteOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-rose-500/50 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete My Profile &amp; Account
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inline account deletion confirmation modal */}
      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteBusy) setConfirmDeleteOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-obsidian-900 p-6 shadow-2xl space-y-4"
          >
            <h3 id="delete-account-title" className="font-display text-lg text-zinc-900 dark:text-white">
              Delete your account?
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              This will permanently erase your HaibaHair profile, saved delivery address, and login access. This action cannot be undone.
            </p>
            {deleteError && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {deleteError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => void handleDeleteAccount()}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {deleteBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
