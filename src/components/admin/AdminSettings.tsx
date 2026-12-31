import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  List,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { fetchAdminWithAuthRetry } from '../../lib/adminApi';
import { formatUserError, getErrorFields } from '../../lib/errors';
import { formatDateTime, slugify } from '../../lib/format';
import { DEFAULT_SOCIAL_LINKS } from '../../lib/seedData';
import { storefrontSettingsSchema, validateSafe } from '../../lib/validation';
import type {
  DeliveryZone,
  PesapalConfigStatus,
  PesapalIpnEntry,
  PesapalIpnEvent,
  SocialLinks,
  StorefrontSettings,
} from '../../lib/types';
import { StatusBadge } from '../StatusText';

interface AdminSettingsProps {
  settings: StorefrontSettings;
  onSaveSettings: (next: StorefrontSettings) => Promise<void>;
}

export function AdminSettings({ settings, onSaveSettings }: AdminSettingsProps) {
  const [draft, setDraft] = useState<StorefrontSettings>(() => ({
    ...settings,
    socialLinks: settings.socialLinks ?? DEFAULT_SOCIAL_LINKS,
  }));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const clearFieldError = (...keys: string[]) => {
    setFieldErrors((prev) => {
      if (keys.every((k) => !(k in prev))) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
  };

  const fieldRing = (key: string) =>
    fieldErrors[key]
      ? 'border-rose-500/70 focus:ring-rose-500/35 focus:border-rose-400'
      : 'border-zinc-300 dark:border-zinc-700 focus:ring-gold-500/35 focus:border-gold-500';

  const renderFieldError = (key: string) =>
    fieldErrors[key] ? (
      <p role="alert" className="mt-1 text-[11px] text-rose-700 dark:text-rose-300 leading-snug">
        {fieldErrors[key]}
      </p>
    ) : null;

  const [pesapalStatus, setPesapalStatus] = useState<PesapalConfigStatus | null>(null);
  const [ipnUrlInput, setIpnUrlInput] = useState('');
  const [ipnMethod, setIpnMethod] = useState<'GET' | 'POST'>('GET');
  const [registeringIpn, setRegisteringIpn] = useState(false);
  const [loadingIpnList, setLoadingIpnList] = useState(false);
  const [ipnList, setIpnList] = useState<PesapalIpnEntry[] | null>(null);
  const [latestRegisteredIpn, setLatestRegisteredIpn] = useState<PesapalIpnEntry | null>(null);
  const [ipnError, setIpnError] = useState('');
  const [ipnWarning, setIpnWarning] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ipnEvents, setIpnEvents] = useState<PesapalIpnEvent[] | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(false);

  useEffect(() => {
    setDraft({
      ...settings,
      socialLinks: settings.socialLinks ?? DEFAULT_SOCIAL_LINKS,
    });
  }, [settings]);

  const loadGatewayStatus = async () => {
    try {
      const resp = await fetchAdminWithAuthRetry(
        '/api/pesapal/config',
        { cache: 'no-store' },
        { timeoutMs: 8_000, retries: 1, fallbackMessage: 'Unable to load gateway status.' },
      );
      if (resp.ok) {
        const data = (await resp.json()) as PesapalConfigStatus;
        setPesapalStatus(data);
        setIpnUrlInput((prev) => prev || data.ipnUrl);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadGatewayStatus();
  }, []);

  const copyIpnId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // ignore
    }
  };

  const handleRegisterIpn = async () => {
    setRegisteringIpn(true);
    setIpnError('');
    setIpnWarning('');
    setLatestRegisteredIpn(null);
    try {
      const resp = await fetchAdminWithAuthRetry(
        '/api/pesapal/register-ipn',
        {
          method: 'POST',
          body: JSON.stringify({
            url: ipnUrlInput.trim() || undefined,
            notificationType: ipnMethod,
          }),
        },
        { timeoutMs: 15_000, retries: 0, fallbackMessage: 'IPN registration failed.' },
      );
      const data = (await resp.json()) as PesapalIpnEntry & { message?: string };
      if (!resp.ok || !data.ipn_id) {
        setIpnError(data.message || 'IPN registration failed.');
      } else {
        setLatestRegisteredIpn(data);
        if (data.warning) setIpnWarning(data.warning);
        await loadGatewayStatus();
        if (ipnList !== null) {
          setIpnList((prev) => {
            const existing = prev || [];
            if (existing.some((item) => item.ipn_id === data.ipn_id)) return existing;
            return [data, ...existing];
          });
        }
      }
    } catch (err) {
      setIpnError(formatUserError(err, 'Unable to reach server to register IPN URL.'));
    } finally {
      setRegisteringIpn(false);
    }
  };

  const handleLoadIpnList = async () => {
    setLoadingIpnList(true);
    setIpnError('');
    try {
      const resp = await fetchAdminWithAuthRetry(
        '/api/pesapal/register-ipn',
        { method: 'GET', cache: 'no-store' },
        { timeoutMs: 12_000, retries: 1, fallbackMessage: 'Unable to load registered IPN URLs.' },
      );
      const data = (await resp.json()) as {
        ipns?: PesapalIpnEntry[];
        message?: string;
      };
      if (!resp.ok) {
        setIpnError(data.message || 'Unable to load registered IPN URLs.');
      } else {
        setIpnList(data.ipns || []);
      }
    } catch (err) {
      setIpnError(formatUserError(err, 'Unable to reach server to fetch IPN list.'));
    } finally {
      setLoadingIpnList(false);
    }
  };

  const handleLoadIpnEvents = async () => {
    setLoadingEvents(true);
    setIpnError('');
    try {
      const resp = await fetchAdminWithAuthRetry(
        '/api/pesapal/ipn-events',
        { method: 'GET', cache: 'no-store' },
        { timeoutMs: 10_000, retries: 1, fallbackMessage: 'Unable to load recent IPN events.' },
      );
      const data = (await resp.json()) as {
        events?: PesapalIpnEvent[];
        message?: string;
      };
      if (!resp.ok) {
        setIpnError(data.message || 'Unable to load recent IPN events.');
      } else {
        setIpnEvents(data.events || []);
      }
    } catch (err) {
      setIpnError(formatUserError(err, 'Unable to reach server for recent IPN events.'));
    } finally {
      setLoadingEvents(false);
    }
  };

  const isPesapalReady = Boolean(
    pesapalStatus?.ready ??
      (pesapalStatus?.credentialsConfigured && pesapalStatus?.ipnConfigured),
  );

  const updateZone = (index: number, patch: Partial<DeliveryZone>) => {
    setDraft((prev) => ({
      ...prev,
      deliveryZones: prev.deliveryZones.map((z, i) => (i === index ? { ...z, ...patch } : z)),
    }));
    const clearedKeys: string[] = ['deliveryZones'];
    if ('name' in patch) clearedKeys.push(`deliveryZones.${index}.name`);
    if ('eta' in patch) clearedKeys.push(`deliveryZones.${index}.eta`);
    if ('feeKes' in patch) clearedKeys.push(`deliveryZones.${index}.feeKes`);
    clearFieldError(...clearedKeys);
  };

  const addZone = () => {
    if (draft.deliveryZones.length >= 20) return;
    setDraft((prev) => ({
      ...prev,
      deliveryZones: [
        ...prev.deliveryZones,
        { id: `zone-${Date.now()}`, name: 'New Zone', eta: '1–2 days', feeKes: 350, enabled: true },
      ],
    }));
    clearFieldError('deliveryZones');
  };

  const removeZone = (index: number) => {
    if (draft.deliveryZones.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      deliveryZones: prev.deliveryZones.filter((_, i) => i !== index),
    }));
    setFieldErrors((prev) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith('deliveryZones.')) next[k] = v;
      }
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    setSaveError('');
    setFieldErrors({});
    try {
      const sanitized: StorefrontSettings = {
        ...draft,
        deliveryZones: draft.deliveryZones.map((z) => ({
          ...z,
          id: slugify(z.name) || z.id,
        })),
        socialLinks: draft.socialLinks ?? DEFAULT_SOCIAL_LINKS,
      };
      const check = validateSafe(storefrontSettingsSchema, sanitized);
      if (!check.ok) {
        setFieldErrors(check.fieldErrors);
        setSaveError(check.message);
        return;
      }
      await onSaveSettings(sanitized);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      const serverFields = getErrorFields(err);
      if (Object.keys(serverFields).length > 0) {
        setFieldErrors(serverFields);
      }
      setSaveError(formatUserError(err, 'Unable to save storefront settings.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} noValidate className="space-y-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Storefront &amp; Settings
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Configure haibahair.co.ke delivery zones, banner copy, WhatsApp concierge, and Pesapal IPN.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {savedNotice ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Saving...' : savedNotice ? 'Saved' : 'Save Settings'}</span>
        </button>
      </div>

      {saveError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200"
        >
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Pesapal Gateway Status & IPN Manager */}
      <section className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-gold-400 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Pesapal API 3.0 Gateway &amp; IPN</h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                {isPesapalReady
                  ? 'Pesapal credentials and IPN ID are configured. Checkout validates totals server-side before redirecting to Pesapal.'
                  : 'Add missing secrets in Settings → Secrets, register your IPN URL below, and save the returned ID as PESAPAL_IPN_ID.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StatusBadge
              label={isPesapalReady ? 'Active' : 'Pending'}
              tone={isPesapalReady ? 'success' : 'warning'}
            />
            {pesapalStatus && (
              <StatusBadge
                label={pesapalStatus.mode}
                tone={pesapalStatus.mode === 'LIVE' ? 'success' : 'info'}
              />
            )}
          </div>
        </div>

        {pesapalStatus && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 rounded-lg bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <span className="text-zinc-600 dark:text-zinc-400">API Credentials</span>
              <StatusBadge
                label={pesapalStatus.credentialsConfigured ? 'Configured' : 'Missing'}
                tone={pesapalStatus.credentialsConfigured ? 'success' : 'warning'}
              />
            </div>
            <div className="p-3.5 rounded-lg bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <span className="text-zinc-600 dark:text-zinc-400">PESAPAL_IPN_ID</span>
              <StatusBadge
                label={pesapalStatus.ipnConfigured ? 'Configured' : 'Not Set'}
                tone={pesapalStatus.ipnConfigured ? 'success' : 'warning'}
              />
            </div>
            <div className="p-3.5 rounded-lg bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <span className="text-zinc-600 dark:text-zinc-400">APP_URL (HTTPS)</span>
              <StatusBadge
                label={pesapalStatus.appUrlConfigured ? 'Configured' : 'Needs Setup'}
                tone={pesapalStatus.appUrlConfigured ? 'success' : 'warning'}
              />
            </div>
            <div className="p-3.5 rounded-lg bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <span className="text-zinc-600 dark:text-zinc-400">Go-Live Status</span>
              <StatusBadge
                label={pesapalStatus.productionReady ? 'Live Ready' : pesapalStatus.mode === 'LIVE' ? 'Partial' : 'Sandbox'}
                tone={pesapalStatus.productionReady ? 'success' : 'warning'}
              />
            </div>
          </div>
        )}

        {pesapalStatus?.envWarnings && pesapalStatus.envWarnings.length > 0 && (
          <div className="p-3.5 rounded-lg bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 space-y-1.5">
            <p className="font-semibold text-zinc-100">Go-Live Environment Checklist</p>
            <ul className="list-disc list-inside space-y-1 text-zinc-600 dark:text-zinc-400">
              {pesapalStatus.envWarnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        {pesapalStatus?.ipnIssue && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-rose-900 dark:text-rose-100">Invalid PESAPAL_IPN_ID Format</p>
              <p>{pesapalStatus.ipnIssue}</p>
            </div>
          </div>
        )}

        {pesapalStatus?.missingSecrets && pesapalStatus.missingSecrets.length > 0 && (
          <div className="p-3.5 rounded-lg bg-gold-500/10 border border-gold-500/30 text-xs text-gold-200 space-y-1.5">
            <p className="font-semibold text-gold-300">Required server secrets still missing or invalid:</p>
            <p className="font-mono text-[11px] text-zinc-900 dark:text-white">
              {pesapalStatus.missingSecrets.join(', ')}
            </p>
            <p className="text-[11px] text-gold-200/90">
              Set <span className="font-mono">PESAPAL_BASE_URL</span> to{' '}
              <span className="font-mono">https://cybqa.pesapal.com/pesapalv3</span> (sandbox) or{' '}
              <span className="font-mono">https://pay.pesapal.com/v3</span> (live).
            </p>
          </div>
        )}

        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-9">
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                IPN Webhook URL
              </label>
              <input
                type="url"
                value={ipnUrlInput}
                onChange={(e) => setIpnUrlInput(e.target.value)}
                placeholder="https://haibahair.co.ke/api/pesapal/ipn"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-mono text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Notification Method
              </label>
              <select
                value={ipnMethod}
                onChange={(e) => setIpnMethod(e.target.value === 'POST' ? 'POST' : 'GET')}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
              >
                <option value="GET">GET (Recommended)</option>
                <option value="POST">POST</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={registeringIpn}
              onClick={handleRegisterIpn}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${registeringIpn ? 'animate-spin' : ''}`} />
              <span>{registeringIpn ? 'Registering...' : 'Register IPN URL'}</span>
            </button>

            <button
              type="button"
              disabled={loadingIpnList}
              onClick={handleLoadIpnList}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-medium text-zinc-900 dark:text-white hover:border-gold-500 disabled:opacity-50 cursor-pointer"
            >
              <List className="w-3.5 h-3.5" />
              <span>{loadingIpnList ? 'Loading List...' : 'Retrieve Registered IPNs'}</span>
            </button>

            <button
              type="button"
              disabled={loadingEvents}
              onClick={handleLoadIpnEvents}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-medium text-zinc-900 dark:text-white hover:border-gold-500 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingEvents ? 'animate-spin' : ''}`} />
              <span>{loadingEvents ? 'Checking...' : 'View Recent IPN Events'}</span>
            </button>
          </div>
        </div>

        {ipnError && (
          <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-800 dark:text-rose-200">
            {ipnError}
          </div>
        )}

        {ipnWarning && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-gold-500/10 border border-gold-500/35 text-xs text-gold-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-gold-400" />
            <span>{ipnWarning}</span>
          </div>
        )}

        {latestRegisteredIpn && (
          <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                IPN Registered ({latestRegisteredIpn.ipn_status_description})
              </span>
              <button
                type="button"
                onClick={() => copyIpnId(latestRegisteredIpn.ipn_id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-obsidian-950 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-medium hover:bg-emerald-500/15 cursor-pointer"
              >
                {copiedId === latestRegisteredIpn.ipn_id ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy PESAPAL_IPN_ID</span>
                  </>
                )}
              </button>
            </div>
            <p className="font-mono text-zinc-900 dark:text-white break-all">{latestRegisteredIpn.ipn_id}</p>
            <p className="text-[11px] text-emerald-800 dark:text-emerald-200">
              URL: {latestRegisteredIpn.url} · Save this ID as{' '}
              <span className="font-mono font-semibold">PESAPAL_IPN_ID</span> in Settings → Secrets.
            </p>
          </div>
        )}

        {ipnList !== null && (
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-obsidian-950 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-white">
                Registered IPN Endpoints ({ipnList.length})
              </h3>
            </div>
            {ipnList.length === 0 ? (
              <p className="p-4 text-xs text-zinc-600 dark:text-zinc-400">
                No IPN URLs have been registered with this Pesapal account yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-400">
                      <th className="py-2 px-3">IPN ID</th>
                      <th className="py-2 px-3">Webhook URL</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Created</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                    {ipnList.map((entry) => (
                      <tr key={entry.ipn_id} className="hover:bg-zinc-200/35 dark:hover:bg-zinc-800/35">
                        <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-900 dark:text-white whitespace-nowrap">
                          {entry.ipn_id}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-600 dark:text-zinc-400 max-w-[260px] truncate">
                          {entry.url}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusBadge
                            label={entry.ipn_status_description}
                            tone={entry.ipn_status_description === 'Active' ? 'success' : 'neutral'}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                          {formatDateTime(entry.created_date)}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => copyIpnId(entry.ipn_id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 cursor-pointer"
                          >
                            {copiedId === entry.ipn_id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy ID</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {ipnEvents !== null && (
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-obsidian-950 border-b border-zinc-200 dark:border-zinc-800">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-white">
                Recent IPN Notifications ({ipnEvents.length})
              </h3>
            </div>
            {ipnEvents.length === 0 ? (
              <p className="p-4 text-xs text-zinc-600 dark:text-zinc-400">
                No IPN webhook callbacks have been received since the last server restart.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-400">
                      <th className="py-2 px-3">Received</th>
                      <th className="py-2 px-3">Reference</th>
                      <th className="py-2 px-3">Tracking ID</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                    {ipnEvents.map((ev, idx) => (
                      <tr key={`${ev.orderTrackingId}-${idx}`} className="hover:bg-zinc-200/35 dark:hover:bg-zinc-800/35">
                        <td className="py-2 px-3 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                          {formatDateTime(ev.receivedAt)}
                        </td>
                        <td className="py-2 px-3 font-mono text-zinc-900 dark:text-white whitespace-nowrap">
                          {ev.merchantReference || '—'}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-zinc-600 dark:text-zinc-400 max-w-[180px] truncate">
                          {ev.orderTrackingId}
                        </td>
                        <td className="py-2 px-3">
                          {ev.verifiedStatus ? (
                            <StatusBadge
                              label={ev.verifiedStatus}
                              tone={ev.verifiedStatus === 'COMPLETED' ? 'success' : ev.verifiedStatus === 'FAILED' ? 'danger' : 'warning'}
                            />
                          ) : (
                            <span className="text-zinc-500">Unverified</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-gold-300 whitespace-nowrap">
                          {typeof ev.verifiedAmount === 'number'
                            ? `${ev.verifiedCurrency || 'KES'} ${ev.verifiedAmount.toLocaleString()}`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {pesapalStatus && (
          <div className="space-y-2">
            <p className="text-[11px] font-mono text-zinc-500">
              Checkout Callback URL: {pesapalStatus.callbackUrl}
            </p>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3.5 py-2.5 leading-relaxed">
              <span className="font-semibold text-zinc-800 dark:text-zinc-200">Inventory Reconciliation Note:</span>{' '}
              In this Starter-Tier environment (without server IAM credentials), incoming IPN events are logged and verified here while stock is deducted once when an admin confirms the payment as <span className="font-mono text-gold-300">COMPLETED</span> in <span className="font-medium text-zinc-900 dark:text-white">Orders</span>. Self-hosted deployments with service-account access can run automated background deduction directly on IPN receipt.
            </p>
          </div>
        )}
      </section>

      {/* Storefront Controls */}
      <section className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Store Controls &amp; Support</h2>

        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
            Announcement Banner Text
          </label>
          <input
            type="text"
            maxLength={160}
            aria-invalid={Boolean(fieldErrors.announcementText)}
            value={draft.announcementText}
            onChange={(e) => {
              setDraft((p) => ({ ...p, announcementText: e.target.value }));
              clearFieldError('announcementText');
            }}
            className={`w-full px-3.5 py-2 rounded-lg border bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('announcementText')}`}
          />
          {renderFieldError('announcementText')}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">WhatsApp Number</label>
            <input
              type="text"
              aria-invalid={Boolean(fieldErrors.whatsappPhone)}
              value={draft.whatsappPhone}
              onChange={(e) => {
                setDraft((p) => ({ ...p, whatsappPhone: e.target.value }));
                clearFieldError('whatsappPhone');
              }}
              className={`w-full px-3.5 py-2 rounded-lg border bg-obsidian-950 text-sm font-mono text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('whatsappPhone')}`}
            />
            {renderFieldError('whatsappPhone')}
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">Support Phone</label>
            <input
              type="text"
              aria-invalid={Boolean(fieldErrors.supportPhone)}
              value={draft.supportPhone}
              onChange={(e) => {
                setDraft((p) => ({ ...p, supportPhone: e.target.value }));
                clearFieldError('supportPhone');
              }}
              className={`w-full px-3.5 py-2 rounded-lg border bg-obsidian-950 text-sm font-mono text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('supportPhone')}`}
            />
            {renderFieldError('supportPhone')}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">Store Location</label>
          <input
            type="text"
            aria-invalid={Boolean(fieldErrors.storeLocation)}
            value={draft.storeLocation}
            onChange={(e) => {
              setDraft((p) => ({ ...p, storeLocation: e.target.value }));
              clearFieldError('storeLocation');
            }}
            className={`w-full px-3.5 py-2 rounded-lg border bg-obsidian-950 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing('storeLocation')}`}
          />
          {renderFieldError('storeLocation')}
        </div>

        <div className="flex flex-wrap gap-6 pt-2">
          <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.announcementEnabled}
              onChange={(e) => setDraft((p) => ({ ...p, announcementEnabled: e.target.checked }))}
              className="accent-gold-500"
            />
            <span>Show announcement banner</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.maintenanceMode}
              onChange={(e) => setDraft((p) => ({ ...p, maintenanceMode: e.target.checked }))}
              className="accent-rose-500"
            />
            <span>Enable maintenance mode</span>
          </label>
        </div>
      </section>

      {/* Social Media Links */}
      <section className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Social Media Links</h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            Enter full https:// profile URLs shown in the storefront footer. Leave a field blank to hide that channel.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {(
            [
              { key: 'tiktok', label: 'TikTok URL', placeholder: 'https://www.tiktok.com/@haibahair' },
              { key: 'instagram', label: 'Instagram URL', placeholder: 'https://www.instagram.com/haibahair' },
              { key: 'linkedin', label: 'LinkedIn URL', placeholder: 'https://www.linkedin.com/company/haibahair' },
              { key: 'facebook', label: 'Facebook URL', placeholder: 'https://www.facebook.com/haibahair' },
            ] as Array<{ key: keyof SocialLinks; label: string; placeholder: string }>
          ).map((field) => {
            const errorKey = `socialLinks.${field.key}`;
            const currentLinks = draft.socialLinks ?? DEFAULT_SOCIAL_LINKS;
            return (
              <div key={field.key}>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  {field.label}
                </label>
                <input
                  type="url"
                  maxLength={240}
                  aria-invalid={Boolean(fieldErrors[errorKey])}
                  value={currentLinks[field.key]}
                  onChange={(e) => {
                    const value = e.target.value;
                    setDraft((p) => ({
                      ...p,
                      socialLinks: {
                        ...(p.socialLinks ?? DEFAULT_SOCIAL_LINKS),
                        [field.key]: value,
                      },
                    }));
                    clearFieldError(errorKey);
                  }}
                  placeholder={field.placeholder}
                  className={`w-full px-3.5 py-2 rounded-lg border bg-obsidian-950 text-xs font-mono text-zinc-900 dark:text-white placeholder:text-zinc-600 focus:outline-none focus:ring-2 ${fieldRing(errorKey)}`}
                />
                {renderFieldError(errorKey)}
              </div>
            );
          })}
        </div>
      </section>

      {/* Delivery Zones Editor */}
      <section className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Delivery Fees &amp; Zones (KES)</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">Mombasa sub-counties, Nairobi, and nationwide courier rates.</p>
          </div>
          <button
            type="button"
            onClick={addZone}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Zone</span>
          </button>
        </div>

        {fieldErrors.deliveryZones && (
          <p role="alert" className="text-[11px] text-rose-700 dark:text-rose-300">
            {fieldErrors.deliveryZones}
          </p>
        )}

        <div className="space-y-2.5">
          {draft.deliveryZones.map((zone, idx) => {
            const nameErr = fieldErrors[`deliveryZones.${idx}.name`];
            const etaErr = fieldErrors[`deliveryZones.${idx}.eta`];
            const feeErr = fieldErrors[`deliveryZones.${idx}.feeKes`];
            const rowErr = nameErr || etaErr || feeErr;
            return (
              <div
                key={`${zone.id}-${idx}`}
                className={`p-3 rounded-lg bg-obsidian-950 border space-y-1.5 ${
                  rowErr ? 'border-rose-500/60' : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="grid grid-cols-12 gap-2.5 items-center">
                  <input
                    type="text"
                    aria-invalid={Boolean(nameErr)}
                    value={zone.name}
                    onChange={(e) => updateZone(idx, { name: e.target.value })}
                    aria-label="Zone name"
                    className={`col-span-12 sm:col-span-4 px-2.5 py-1.5 rounded border bg-obsidian-900 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing(`deliveryZones.${idx}.name`)}`}
                  />
                  <input
                    type="text"
                    aria-invalid={Boolean(etaErr)}
                    value={zone.eta}
                    onChange={(e) => updateZone(idx, { eta: e.target.value })}
                    aria-label="Estimated delivery time"
                    className={`col-span-6 sm:col-span-4 px-2.5 py-1.5 rounded border bg-obsidian-900 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 ${fieldRing(`deliveryZones.${idx}.eta`)}`}
                  />
                  <input
                    type="number"
                    min={0}
                    aria-invalid={Boolean(feeErr)}
                    value={zone.feeKes}
                    onChange={(e) =>
                      updateZone(idx, { feeKes: Math.max(0, Number(e.target.value) || 0) })
                    }
                    aria-label="Fee in KES"
                    className={`col-span-4 sm:col-span-2 px-2.5 py-1.5 rounded border bg-obsidian-900 text-xs font-mono tabular-nums text-gold-300 focus:outline-none focus:ring-2 ${fieldRing(`deliveryZones.${idx}.feeKes`)}`}
                  />
                  <div className="col-span-2 flex items-center justify-end gap-2">
                    <input
                      type="checkbox"
                      checked={zone.enabled}
                      onChange={(e) => updateZone(idx, { enabled: e.target.checked })}
                      aria-label="Enable zone"
                      className="accent-gold-500"
                    />
                    <button
                      type="button"
                      onClick={() => removeZone(idx)}
                      disabled={draft.deliveryZones.length <= 1}
                      className="text-zinc-500 hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                      aria-label="Remove zone"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {rowErr && (
                  <p role="alert" className="text-[11px] text-rose-700 dark:text-rose-300 leading-snug">
                    {rowErr}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </form>
  );
}
