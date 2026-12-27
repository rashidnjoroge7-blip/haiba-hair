import { useMemo, useState } from 'react';
import { Download, Mail, MessageCircle, Search, Users } from 'lucide-react';
import { escapeCsvCell } from '../../lib/adminApi';
import { formatDateTime, formatKes, getWhatsAppHref, normalizeKenyanPhone } from '../../lib/format';
import type { Order } from '../../lib/types';
import type { InventoryLogEntry } from '../../../types/commerce';

interface AdminCustomersProps {
  orders: Order[];
  inventoryLogs: InventoryLogEntry[];
  loading?: boolean;
  onEmailCustomer?: (email: string, name: string) => void;
}

interface CustomerProfile {
  key: string;
  name: string;
  email: string;
  phone: string;
  zone: string;
  orderCount: number;
  totalSpentKes: number;
  completedSpentKes: number;
  lastOrderAt: string;
  preferredItems: string[];
}

function getOrderTimestampMs(createdAt: unknown): { ms: number; iso: string } {
  if (!createdAt) return { ms: 0, iso: '' };
  if (typeof createdAt === 'object') {
    const obj = createdAt as {
      toMillis?: unknown;
      toDate?: unknown;
      seconds?: unknown;
    };
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)();
        if (d instanceof Date && !Number.isNaN(d.getTime())) {
          return { ms: d.getTime(), iso: d.toISOString() };
        }
      } catch {
        // ignore invalid Timestamp
      }
    }
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = Number((obj.toMillis as () => number)());
        if (Number.isFinite(ms) && ms > 0) {
          return { ms, iso: new Date(ms).toISOString() };
        }
      } catch {
        // ignore invalid Timestamp
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const ms = obj.seconds * 1000;
      return { ms, iso: new Date(ms).toISOString() };
    }
    return { ms: 0, iso: '' };
  }
  const str = String(createdAt);
  const parsed = Date.parse(str);
  return { ms: Number.isFinite(parsed) ? parsed : 0, iso: str };
}

export function AdminCustomers({
  orders = [],
  inventoryLogs = [],
  loading = false,
  onEmailCustomer,
}: AdminCustomersProps) {
  const [search, setSearch] = useState('');

  const customers = useMemo<CustomerProfile[]>(() => {
    const safeOrders = Array.isArray(orders) ? orders : [];
    const map = new Map<string, CustomerProfile & { itemCounts: Map<string, number>; lastTs: number }>();

    for (const order of safeOrders) {
      if (!order) continue;
      const normPhone = normalizeKenyanPhone(String(order.customerPhone || ''));
      const normEmail = String(order.customerEmail || '').trim().toLowerCase();
      const key = normPhone || normEmail || String(order.merchantReference || 'unknown');
      const { ms: ts, iso: orderIso } = getOrderTimestampMs(order.createdAt);

      const existing = map.get(key) || {
        key,
        name: String(order.customerName || 'Customer'),
        email: String(order.customerEmail || ''),
        phone: String(order.customerPhone || ''),
        zone: String(order.deliveryZoneName || ''),
        orderCount: 0,
        totalSpentKes: 0,
        completedSpentKes: 0,
        lastOrderAt: orderIso,
        preferredItems: [],
        itemCounts: new Map<string, number>(),
        lastTs: 0,
      };

      existing.orderCount += 1;
      existing.totalSpentKes += Number(order.totalKes) || 0;
      if (order.paymentStatus === 'COMPLETED') {
        existing.completedSpentKes += Number(order.totalKes) || 0;
      }
      if (ts >= existing.lastTs) {
        existing.lastTs = ts;
        if (orderIso) existing.lastOrderAt = orderIso;
        if (order.customerName) existing.name = String(order.customerName);
        if (order.deliveryZoneName) existing.zone = String(order.deliveryZoneName);
      }
      if (!existing.email && order.customerEmail) existing.email = String(order.customerEmail);
      if (!existing.phone && order.customerPhone) existing.phone = String(order.customerPhone);

      const items = Array.isArray(order.items) ? order.items : [];
      for (const item of items) {
        if (!item) continue;
        const label = String(item.title || 'Hair Unit').split('(')[0].trim();
        const qty = Number(item.quantity) || 1;
        existing.itemCounts.set(label, (existing.itemCounts.get(label) || 0) + qty);
      }
      map.set(key, existing);
    }

    return Array.from(map.values())
      .map(({ itemCounts, lastTs: _lt, ...rest }) => ({
        ...rest,
        preferredItems: Array.from(itemCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 2)
          .map(([title]) => title),
      }))
      .sort((a, b) => b.totalSpentKes - a.totalSpentKes);
  }, [orders]);

  const whatsappSalesCount = useMemo(() => {
    const safeLogs = Array.isArray(inventoryLogs) ? inventoryLogs : [];
    return safeLogs.filter(
      (l) => l && l.adjustmentType === 'SALE' && String(l.reason || '').includes('[WHATSAPP]'),
    ).length;
  }, [inventoryLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q) ||
        String(c.email || '').toLowerCase().includes(q) ||
        String(c.zone || '').toLowerCase().includes(q),
    );
  }, [customers, search]);

  const handleExportCsv = () => {
    const headers = ['Name', 'Phone', 'Email', 'Zone', 'Orders', 'Total Spend (KES)', 'Verified Spend (KES)', 'Preferred Pieces'];
    const rows = filtered.map((c) => [
      c.name,
      c.phone,
      c.email,
      c.zone,
      c.orderCount,
      c.totalSpentKes,
      c.completedSpentKes,
      c.preferredItems.join('; '),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `haibahair-customers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-white">
            Customers &amp; CRM
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Repeat buyer profiles, lifetime spend, and one-click follow-ups built from your orders.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0 || loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700 bg-obsidian-900 text-xs font-semibold text-white hover:border-gold-500 hover:text-gold-300 disabled:opacity-40 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Unique Checkout Buyers</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-white mt-1.5">
            {customers.length}
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Repeat Buyers (2+ Orders)</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-gold-300 mt-1.5">
            {customers.filter((c) => c.orderCount >= 2).length}
          </p>
        </div>
        <div className="bg-obsidian-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Logged WhatsApp Sales</p>
          <p className="text-2xl font-mono tabular-nums font-semibold text-emerald-300 mt-1.5">
            {whatsappSalesCount}
          </p>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, phone, email, or zone..."
          className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-700 bg-obsidian-900 text-white placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
        />
      </div>

      <div className="bg-obsidian-900 border border-zinc-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-7 h-7 text-gold-400/70 mx-auto" />
            <p className="text-sm font-medium text-white">No customer profiles found</p>
            <p className="text-xs text-zinc-400">
              Completed and pending checkout orders appear here grouped by phone or email.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-obsidian-950 text-[11px] font-semibold text-zinc-400">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Zone</th>
                  <th className="py-3 px-4">Preferred Units</th>
                  <th className="py-3 px-4 text-center">Orders</th>
                  <th className="py-3 px-4 text-right">Lifetime Spend</th>
                  <th className="py-3 px-4">Last Order</th>
                  <th className="py-3 px-4 text-right">Contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {filtered.map((customer) => (
                  <tr key={customer.key} className="hover:bg-zinc-800/30">
                    <td className="py-3 px-4">
                      <p className="font-medium text-white">{customer.name}</p>
                      <p className="text-[11px] font-mono text-zinc-400">{customer.phone || customer.email}</p>
                    </td>
                    <td className="py-3 px-4 text-zinc-300">{customer.zone || '—'}</td>
                    <td className="py-3 px-4 text-zinc-400 max-w-[220px] truncate">
                      {customer.preferredItems.join(', ') || '—'}
                    </td>
                    <td className="py-3 px-4 text-center font-mono tabular-nums text-white">
                      {customer.orderCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-gold-300 whitespace-nowrap">
                      {formatKes(customer.totalSpentKes)}
                    </td>
                    <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">
                      {formatDateTime(customer.lastOrderAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      {customer.phone && (
                        <a
                          href={getWhatsAppHref(
                            customer.phone,
                            `Hello ${customer.name}, thank you for shopping with HaibaHair! Let us know if we can help with your next unit.`,
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      {customer.email && onEmailCustomer && (
                        <button
                          type="button"
                          onClick={() => onEmailCustomer(customer.email, customer.name)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-700 text-zinc-200 hover:border-gold-500 hover:text-gold-300 cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Email</span>
                        </button>
                      )}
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
