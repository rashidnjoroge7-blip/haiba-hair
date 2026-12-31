import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { sanitizeErrorText } from '../lib/errorReporting';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Optional display name for section-level boundaries (e.g. "Orders", "Gmail"). */
  sectionName?: string;
  /** "page" fills the viewport; "section" renders inside the current tab without locking navigation. */
  variant?: 'page' | 'section';
  /** Changing this key (for example, the active route) clears the caught error automatically. */
  resetKey?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: sanitizeErrorText(error?.message || 'An unexpected error occurred.'),
    };
  }

  componentDidCatch(error: Error) {
    const scope = this.props.sectionName ? `[${this.props.sectionName}] ` : '';
    console.error(`[ErrorBoundary] ${scope}${sanitizeErrorText(error)}`);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && this.props.resetKey !== prevProps.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    if (this.props.onReset) {
      this.props.onReset();
    } else if ((this.props.variant ?? 'page') === 'page') {
      window.location.href = '/';
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const variant = this.props.variant ?? 'page';
    const heading = this.props.sectionName
      ? `${this.props.sectionName} couldn't load`
      : 'Something went wrong';

    if (variant === 'section') {
      return (
        <div
          role="alert"
          className="bg-obsidian-900 border border-rose-500/35 rounded-xl p-6 sm:p-8 max-w-2xl"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-3 min-w-0">
              <div>
                <h2 className="font-display text-xl text-zinc-900 dark:text-white">{heading}</h2>
                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                  An error occurred in this section. Your other admin tabs remain available.
                </p>
              </div>
              {this.state.message && (
                <p className="text-xs font-mono text-rose-800 dark:text-rose-200/90 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2 break-words">
                  {this.state.message}
                </p>
              )}
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Try Again</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-obsidian-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 text-center">
          <h1 className="font-display text-2xl text-zinc-900 dark:text-white mb-3">{heading}</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-6 leading-relaxed">
            We hit a snag loading this view. Refresh the page or return to HaibaHair.
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-sm font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }
}
