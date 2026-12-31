import React, { useEffect, useState } from 'react';
import { Check, Plus, Tag, Trash2, X } from 'lucide-react';
import { formatKes } from '../../lib/format';
import type { PromoCodeRecord } from '../../lib/promo';
import {
  deletePromoCodeAdmin,
  fetchPromoCodesAdmin,
  savePromoCodeAdmin,
} from '../../lib/storeService';
import { StatusBadge } from '../StatusText';

interface AdminPromotionsProps {
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const EMPTY_FORM: PromoCodeRecord = {
  code: '',
  discountType: 'PERCENT',
  value: 10,
  minOrderKes: 0,
  maxUses: 0,
  usedCount: 0,
  expiresAt: '',
  active: true,
};

export function AdminPromotions({ onNotify }: AdminPromotionsProps) {
  const [promos, setPromos] = useState<PromoCodeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<PromoCodeRecord>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadPromos = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await fetchPromoCodesAdmin();
      setPromos(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load promo codes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPromos();
  }, []);

  const openNew = () => {
    setEditingCode(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (promo: PromoCodeRecord) => {
    setEditingCode(promo.code);
    setForm({ ...promo, expiresAt: promo.expiresAt ? promo.expiresAt.slice(0, 10) : '' });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await savePromoCodeAdmin(
        {
          ...form,
          code: form.code.trim().toUpperCase(),
          expiresAt: form.expiresAt ? `${form.expiresAt.slice(0, 10)}T23:59:59Z` : '',
        },
        !editingCode,
      );
      onNotify(
        editingCode
          ? `Updated promo code ${form.code.toUpperCase()}`
          : `Created promo code ${form.code.toUpperCase()}`,
      );
      setFormOpen(false);
      await loadPromos();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save promo code.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (promo: PromoCodeRecord) => {
    try {
      await savePromoCodeAdmin({ ...promo, active: !promo.active }, false);
      onNotify(`${promo.code} ${promo.active ? 'paused' : 'activated'}`);
      await loadPromos();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update promo code.', 'error');
    }
  };

  const handleDelete = async (code: string) => {
    try {
      await deletePromoCodeAdmin(code);
      onNotify(`Deleted promo code ${code}`);
      await loadPromos();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete promo code.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Promotions &amp; Discounts
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Server-validated coupon codes applied at bag, WhatsApp, and Pesapal checkout.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Promo Code</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSave}
          className="bg-obsidian-900 border border-gold-500/40 rounded-xl p-6 space-y-4 max-w-2xl"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
              {editingCode ? `Edit ${editingCode}` : 'Create Promo Code'}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">Code (uppercase)</label>
              <input
                type="text"
                required
                disabled={Boolean(editingCode)}
                value={form.code}
                onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                placeholder="HAIBA10"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 font-mono text-zinc-900 dark:text-white disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">Discount Type</label>
              <select
                value={form.discountType}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    discountType: e.target.value === 'FIXED' ? 'FIXED' : 'PERCENT',
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white"
              >
                <option value="PERCENT">Percentage (%)</option>
                <option value="FIXED">Fixed Amount (KES)</option>
              </select>
            </div>
            <div>
              <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                {form.discountType === 'PERCENT' ? 'Percent Off (1–100)' : 'Amount Off (KES)'}
              </label>
              <input
                type="number"
                required
                min={1}
                max={form.discountType === 'PERCENT' ? 100 : 10_000_000}
                value={form.value}
                onChange={(e) => setForm((p) => ({ ...p, value: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 font-mono text-zinc-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">Min Order (KES, 0 = none)</label>
              <input
                type="number"
                min={0}
                value={form.minOrderKes}
                onChange={(e) => setForm((p) => ({ ...p, minOrderKes: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 font-mono text-zinc-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">Max Uses (0 = unlimited)</label>
              <input
                type="number"
                min={0}
                value={form.maxUses}
                onChange={(e) => setForm((p) => ({ ...p, maxUses: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 font-mono text-zinc-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">Expiry Date (optional)</label>
              <input
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm((p) => ({ ...p, expiresAt: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm((p) => ({ ...p, active: e.target.checked }))}
              className="accent-gold-500"
            />
            <span>Active and redeemable immediately</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Code'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        {loading ? (
          <p className="p-8 text-sm text-zinc-600 dark:text-zinc-400">Loading promo codes...</p>
        ) : promos.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Tag className="w-7 h-7 text-gold-400/70 mx-auto" />
            <p className="text-sm font-medium text-zinc-900 dark:text-white">No promo codes yet</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Create your first discount code (for example HAIBA10 or VIP2000).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Discount</th>
                  <th className="py-3 px-4">Min Order</th>
                  <th className="py-3 px-4">Usage</th>
                  <th className="py-3 px-4">Expires</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                {promos.map((promo) => (
                  <tr key={promo.code} className="hover:bg-zinc-200/30 dark:hover:bg-zinc-800/30">
                    <td className="py-3 px-4 font-mono font-semibold text-gold-300">
                      {promo.code}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-zinc-900 dark:text-white">
                      {promo.discountType === 'PERCENT'
                        ? `${promo.value}% off`
                        : `${formatKes(promo.value)} off`}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                      {promo.minOrderKes > 0 ? formatKes(promo.minOrderKes) : 'None'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                      {promo.usedCount} / {promo.maxUses > 0 ? promo.maxUses : '∞'}
                    </td>
                    <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400">
                      {promo.expiresAt ? promo.expiresAt.slice(0, 10) : 'Never'}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge
                        label={promo.active ? 'Active' : 'Paused'}
                        tone={promo.active ? 'success' : 'neutral'}
                      />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => void handleToggle(promo)}
                        className="px-2.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-gold-500 cursor-pointer"
                      >
                        {promo.active ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(promo)}
                        className="px-2.5 py-1 rounded border border-gold-500/40 text-gold-300 hover:bg-gold-500/15 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(promo.code)}
                        aria-label={`Delete ${promo.code}`}
                        className="p-1.5 rounded border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-rose-400 hover:border-rose-500/40 cursor-pointer align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
