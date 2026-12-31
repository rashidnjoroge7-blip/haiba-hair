import React from 'react';
import { AlertTriangle, ExternalLink, LogIn, X } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import type { SystemNotice } from '../lib/errors';

interface SystemNoticeBannerProps {
  notice: SystemNotice;
  onSignInAgain: () => void;
  onDismiss: () => void;
  compact?: boolean;
}

const FIRESTORE_CONSOLE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
const FIRESTORE_PRICING_URL = 'https://firebase.google.com/pricing#cloud-firestore';

export function SystemNoticeBanner({
  notice,
  onSignInAgain,
  onDismiss,
  compact = false,
}: SystemNoticeBannerProps) {
  const isAuth = notice.type === 'AUTH_REQUIRED';

  return (
    <div
      role="alert"
      className={`rounded-xl border text-xs sm:text-sm ${
        isAuth
          ? 'bg-rose-50/70 dark:bg-rose-950/70 border-rose-500/45 text-rose-900 dark:text-rose-100'
          : 'bg-obsidian-900 border-gold-500/45 text-gold-100'
      } ${compact ? 'px-4 py-3 mb-5' : 'px-4 sm:px-6 lg:px-8 py-3 border-x-0 border-t-0 rounded-none'}`}
    >
      <div className={`${compact ? '' : 'max-w-7xl mx-auto'} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {isAuth ? (
            <LogIn className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-zinc-900 dark:text-white">
              {isAuth ? 'Session expired' : 'Daily Firestore quota reached'}
            </p>
            <p className={`text-xs leading-relaxed ${isAuth ? 'text-rose-800 dark:text-rose-200/90' : 'text-gold-100/85'}`}>
              {isAuth
                ? notice.message ||
                  'Your admin sign-in token has expired. Sign in again to keep making changes.'
                : 'Live reads and writes have paused for today and reset automatically tomorrow at midnight Pacific.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAuth ? (
            <button
              type="button"
              onClick={onSignInAgain}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Session expired — Sign in again</span>
            </button>
          ) : (
            <>
              <a
                href={FIRESTORE_CONSOLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 transition-colors"
              >
                <span>Open Database</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={FIRESTORE_PRICING_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gold-500/45 text-gold-200 text-xs font-medium hover:bg-gold-500/15 transition-colors"
              >
                <span>Quota Details</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </>
          )}

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notice"
            className="p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-900/10 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
