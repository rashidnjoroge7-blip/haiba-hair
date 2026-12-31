import { useState } from 'react';
import { ArrowRight, CheckCircle2, Database, Plus, RefreshCw } from 'lucide-react';
import { formatDateTime, formatKes } from '../../lib/format';
import type { Order } from '../../lib/types';
import type { DatabaseStatus, Product as CommerceProduct } from '../../../types/commerce';
import { StatusBadge, getFulfillmentTone, getPaymentTone } from '../StatusText';

interface AdminOverviewProps {
  products: CommerceProduct[];
  orders: Order[];
  databaseStatus: DatabaseStatus | null;
  loading: boolean;
  onNavigate: (path: string) => void;
  onQuickRestock: (productId: string, delta: number) => Promise<void>;
  onSeedCatalog: () => Promise<void>;
}

export function AdminOverview({
  products,
  orders,
  databaseStatus,
  loading,
  onNavigate,
  onQuickRestock,
  onSeedCatalog,
}: AdminOverviewProps) {
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const needsSeed =
    !loading &&
    (!databaseStatus ||
      databaseStatus.usingFallback ||
      databaseStatus.firestoreCount === 0 ||
      !databaseStatus.settingsInitialized);

  const activeProducts = products.filter((p) => p.status === 'ACTIVE');
  const outOfStockCount = products.filter(
    (p) => p.status !== 'ARCHIVED' && p.stock <= 0,
  ).length;
  const lowStockCount = products.filter(
    (p) => p.status !== 'ARCHIVED' && p.stock > 0 && p.stock <= p.lowStockThreshold,
  ).length;
  const lowStockItems = products
    .filter((p) => p.status !== 'ARCHIVED' && p.stock <= p.lowStockThreshold)
    .sort((a, b) => a.stock - b.stock);

  const totalSalesKes = orders
    .filter((o) => o.paymentStatus === 'COMPLETED')
    .reduce((sum, o) => sum + o.totalKes, 0);

  const pendingOrdersCount = orders.filter(
    (o) => o.fulfillmentStatus === 'Processing' || o.fulfillmentStatus === 'Packed',
  ).length;

  const nonArchived = products.filter((p) => p.status !== 'ARCHIVED');
  const productsWithCost = nonArchived.filter((p) => (p.costPriceKes ?? 0) > 0);
  const inventoryCostKes = productsWithCost.reduce(
    (sum, p) => sum + p.stock * (p.costPriceKes ?? 0),
    0,
  );
  const inventoryRetailForCostedKes = productsWithCost.reduce(
    (sum, p) => sum + p.stock * p.price,
    0,
  );
  const potentialProfitKes = Math.max(0, inventoryRetailForCostedKes - inventoryCostKes);
  const grossMarginPct =
    inventoryRetailForCostedKes > 0
      ? Math.round((potentialProfitKes / inventoryRetailForCostedKes) * 100)
      : 0;
  const reorderCostKes = lowStockItems.reduce((sum, p) => {
    const unitCost = p.costPriceKes ?? 0;
    if (unitCost <= 0) return sum;
    const needed = Math.max(5, p.lowStockThreshold * 2 - p.stock);
    return sum + needed * unitCost;
  }, 0);

  const recentOrders = orders.slice(0, 5);

  const handleRestock = async (product: CommerceProduct) => {
    setRestockingId(product.id);
    try {
      await onQuickRestock(product.id, 5);
    } finally {
      setRestockingId(null);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedCatalog();
    } finally {
      setSeeding(false);
    }
  };

  const isFullyInitialized =
    Boolean(databaseStatus) &&
    !databaseStatus?.usingFallback &&
    (databaseStatus?.firestoreCount ?? 0) > 0 &&
    Boolean(databaseStatus?.settingsInitialized);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Dashboard Overview
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            haibahair.co.ke revenue, live inventory alerts, and customer orders.
          </p>
        </div>

        {needsSeed && (
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-4 h-4" />
            <span>{seeding ? 'Initializing Database...' : 'Initialize & Seed Database'}</span>
          </button>
        )}
      </div>

      {/* Products Database Status Card */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 rounded-xl border ${
          isFullyInitialized
            ? 'bg-obsidian-900 border-emerald-500/30'
            : 'bg-gold-500/10 border-gold-500/35'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          {isFullyInitialized ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <Database className="w-4 h-4 text-gold-300 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">Firestore Database Status</p>
              <StatusBadge
                label={isFullyInitialized ? 'Connected' : 'Empty / Needs Seed'}
                tone={isFullyInitialized ? 'success' : 'warning'}
              />
            </div>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 mt-1 tabular-nums">
              {databaseStatus
                ? `${databaseStatus.firestoreCount} products · ${databaseStatus.inventoryLogsCount} audit logs · storefront settings ${databaseStatus.settingsInitialized ? 'configured' : 'missing'}`
                : 'Checking Firestore collections...'}
            </p>
            {databaseStatus && (databaseStatus.usingFallback || databaseStatus.firestoreCount === 0) && (
              <p className="text-[11px] text-gold-200 mt-1">
                Click <span className="font-semibold text-zinc-900 dark:text-white">Initialize &amp; Seed Database</span> to write the 6 starter HaibaHair products, opening stock logs, and delivery zone settings into Firestore.
              </p>
            )}
            {databaseStatus?.lastError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 mt-1 break-words">{databaseStatus.lastError}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding || loading}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold disabled:opacity-60 whitespace-nowrap cursor-pointer ${
              needsSeed
                ? 'bg-gold-500 text-[#09090B] hover:bg-gold-400'
                : 'border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-800 dark:text-zinc-200 hover:border-gold-500/60 hover:text-gold-300'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${seeding ? 'animate-spin' : ''}`} />
            <span>
              {seeding
                ? 'Seeding...'
                : needsSeed
                ? 'Initialize & Seed Database'
                : 'Sync Starter Items'}
            </span>
          </button>
        </div>
      </div>

      {/* Pesapal Integration Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 rounded-xl bg-obsidian-900 border border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <StatusBadge label="Pending" tone="warning" />
          <p className="text-xs text-zinc-700 dark:text-zinc-300">
            <span className="font-semibold text-gold-300">Pesapal Integration:</span> Awaiting final API credentials and IPN activation. Orders saved at checkout remain Pending; WhatsApp checkout is active.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/admin/settings')}
          className="text-xs font-medium text-gold-300 underline underline-offset-4 hover:text-gold-200 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
        >
          Configure in Settings
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Total Revenue</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-gold-300 mt-2">
            {formatKes(totalSalesKes)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Verified Pesapal payments</p>
        </div>

        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Pending Orders</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-zinc-900 dark:text-white mt-2">
            {pendingOrdersCount}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Processing or packed orders</p>
        </div>

        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Low-Stock Products</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-gold-400 mt-2">
            {lowStockCount}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {outOfStockCount > 0
              ? `${outOfStockCount} out of stock`
              : 'At or below alert threshold'}
          </p>
        </div>

        <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Total Active Products</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-zinc-900 dark:text-white mt-2">
            {activeProducts.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1">{products.length} total records</p>
        </div>
      </div>

      {/* Private Wholesale Cost & Margin Snapshot */}
      {productsWithCost.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
            <p className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Inventory Cost (Private)</p>
            <p className="text-xl font-mono tabular-nums font-semibold text-zinc-900 dark:text-white mt-2">
              {formatKes(inventoryCostKes)}
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">
              {productsWithCost.length} of {nonArchived.length} SKUs have cost set
            </p>
          </div>
          <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
            <p className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Potential Revenue</p>
            <p className="text-xl font-mono tabular-nums font-semibold text-gold-300 mt-2">
              {formatKes(inventoryRetailForCostedKes)}
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">Retail value of costed units</p>
          </div>
          <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
            <p className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Estimated Gross Margin</p>
            <p className="text-xl font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-300 mt-2">
              {grossMarginPct}%
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">
              {formatKes(potentialProfitKes)} projected profit
            </p>
          </div>
          <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
            <p className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Low-Stock Reorder Est.</p>
            <p className="text-xl font-mono tabular-nums font-semibold text-gold-400 mt-2">
              {formatKes(reorderCostKes)}
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">To replenish flagged SKUs</p>
          </div>
        </div>
      )}

      {/* Main Split: Recent Orders + Low Stock Action Widget */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Recent Orders</h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/orders')}
              className="inline-flex items-center gap-1 text-xs font-medium text-gold-300 hover:text-gold-200 cursor-pointer"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentOrders.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-600 dark:text-zinc-400">
              No orders placed yet. Completed checkouts will appear here automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                    <th className="py-2.5 px-4">Reference</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Payment</th>
                    <th className="py-2.5 px-4">Fulfillment</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80 text-xs">
                  {recentOrders.map((order) => (
                    <tr
                      key={order.merchantReference}
                      onClick={() => onNavigate('/admin/orders')}
                      className="hover:bg-zinc-200/40 dark:hover:bg-zinc-800/40 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-zinc-900 dark:text-white whitespace-nowrap">
                        <div>{order.merchantReference}</div>
                        <div className="text-[11px] text-zinc-500 font-sans">
                          {formatDateTime(order.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-zinc-900 dark:text-white">{order.customerName}</div>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{order.deliveryZoneName}</div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          label={order.paymentStatus}
                          tone={getPaymentTone(order.paymentStatus)}
                        />
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          label={order.fulfillmentStatus}
                          tone={getFulfillmentTone(order.fulfillmentStatus)}
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-gold-300 whitespace-nowrap">
                        {formatKes(order.totalKes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="xl:col-span-5 bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Low-Stock Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/inventory')}
              className="text-xs font-medium text-gold-300 hover:text-gold-200 cursor-pointer"
            >
              Manage stock
            </button>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-600 dark:text-zinc-400">
              All active products are comfortably above their restock threshold.
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
              {lowStockItems.map((product) => (
                <li
                  key={product.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 dark:text-white truncate">{product.title}</p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                      <span className="font-mono text-zinc-500">{product.sku}</span> ·{' '}
                      <span
                        className={
                          product.stock <= 0
                            ? 'text-rose-600 dark:text-rose-400 font-medium'
                            : 'text-gold-300 font-medium'
                        }
                      >
                        {product.stock} left
                      </span>{' '}
                      (alert ≤ {product.lowStockThreshold})
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={restockingId === product.id}
                    onClick={() => handleRestock(product)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-gold-500/40 bg-obsidian-950 text-xs font-medium text-gold-300 hover:bg-gold-500/15 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{restockingId === product.id ? 'Saving...' : 'Restock +5'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
