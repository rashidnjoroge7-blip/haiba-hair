import { useEffect, useState } from 'react';
import { Check, MessageSquare, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { formatDateTime } from '../../lib/format';
import {
  deleteReviewAdmin,
  fetchAllReviewsAdmin,
  updateReviewModerationAdmin,
} from '../../lib/storeService';
import type { ProductReview } from '../../lib/types';
import { StatusBadge } from '../StatusText';

interface AdminReviewsProps {
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function AdminReviews({ onNotify }: AdminReviewsProps) {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED'>('PENDING');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReviews = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await fetchAllReviewsAdmin();
      setReviews(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer reviews.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReviews();
  }, []);

  const filtered = reviews.filter((r) => {
    if (filter === 'PENDING') return !r.approved;
    if (filter === 'APPROVED') return r.approved;
    return true;
  });

  const handleModerate = async (
    id: string,
    patch: { approved?: boolean; verifiedPurchase?: boolean },
    label: string,
  ) => {
    try {
      await updateReviewModerationAdmin(id, patch);
      onNotify(label);
      await loadReviews();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Moderation update failed.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteReviewAdmin(id);
      onNotify('Review deleted');
      await loadReviews();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete review.', 'error');
    }
  };

  const pendingCount = reviews.filter((r) => !r.approved).length;
  const approvedCount = reviews.filter((r) => r.approved).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Review Moderation
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Customer reviews stay hidden from the storefront until approved here.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-lg self-start sm:self-auto">
          {([
            { id: 'PENDING', label: `Pending (${pendingCount})` },
            { id: 'APPROVED', label: `Approved (${approvedCount})` },
            { id: 'ALL', label: `All (${reviews.length})` },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                filter === tab.id
                  ? 'bg-gold-500 text-[#09090B] font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Loading reviews...</p>
      ) : filtered.length === 0 ? (
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-10 text-center space-y-2">
          <MessageSquare className="w-7 h-7 text-gold-400/70 mx-auto" />
          <p className="text-sm font-medium text-zinc-900 dark:text-white">No reviews in this queue</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            New submissions from product pages appear in Pending for approval.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((rev) => (
            <article
              key={rev.id}
              className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 flex flex-col md:flex-row md:items-start justify-between gap-4"
            >
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    label={rev.approved ? 'Approved' : 'Pending'}
                    tone={rev.approved ? 'success' : 'warning'}
                  />
                  {rev.verifiedPurchase && (
                    <StatusBadge label="Verified Buyer" tone="info" />
                  )}
                  <span className="text-xs font-medium text-gold-300 truncate">
                    {rev.productTitle}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    · {formatDateTime(rev.createdAt)}
                  </span>
                </div>
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <Star
                      key={idx}
                      className={`w-3.5 h-3.5 ${
                        idx < rev.rating ? 'fill-gold-400 text-gold-400' : 'text-zinc-700'
                      }`}
                    />
                  ))}
                  <span className="ml-2 text-xs font-semibold text-zinc-900 dark:text-white">{rev.title}</span>
                </div>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-2xl">{rev.comment}</p>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">By {rev.authorName}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void handleModerate(
                      rev.id,
                      { approved: !rev.approved },
                      rev.approved ? 'Review hidden from storefront' : 'Review approved and published',
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    rev.approved
                      ? 'border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500'
                      : 'bg-gold-500 text-[#09090B] hover:bg-gold-400'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{rev.approved ? 'Hide' : 'Approve'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleModerate(
                      rev.id,
                      { verifiedPurchase: !rev.verifiedPurchase },
                      rev.verifiedPurchase ? 'Removed Verified Buyer badge' : 'Marked as Verified Buyer',
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-800 dark:text-zinc-200 hover:border-emerald-500/60 hover:text-emerald-300 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{rev.verifiedPurchase ? 'Unverify' : 'Verify Buyer'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(rev.id)}
                  aria-label="Delete review"
                  className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-rose-400 hover:border-rose-500/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
