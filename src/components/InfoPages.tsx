import { useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, MessageCircle, ShieldCheck } from 'lucide-react';
import { formatUserError } from '../lib/errors';
import { formatKes, getWhatsAppHref } from '../lib/format';
import { openPrivacyPreferences } from '../lib/privacy';
import { createDataRequestPublic } from '../lib/storeService';
import type { DataRequestType, StorefrontSettings } from '../lib/types';

export type InfoPageType = 'shipping' | 'returns' | 'privacy' | 'terms' | 'not-found';

interface InfoPagesProps {
  page: InfoPageType;
  settings: StorefrontSettings;
  onBackToShop: () => void;
}

const REQUEST_TYPE_OPTIONS: Array<{ value: DataRequestType; label: string; help: string }> = [
  { value: 'ACCESS', label: 'Access / Export My Data', help: 'Request a copy of order or alert records tied to your email or phone.' },
  { value: 'CORRECTION', label: 'Correct My Details', help: 'Fix an inaccurate name, phone number, email, or delivery address.' },
  { value: 'ERASURE', label: 'Delete / Anonymize Data', help: 'Remove restock alerts and redact personal details from past orders.' },
  { value: 'OPT_OUT', label: 'Opt Out of Alerts', help: 'Stop receiving back-in-stock notifications for your contact details.' },
];

export function InfoPages({ page, settings, onBackToShop }: InfoPagesProps) {
  const [requestType, setRequestType] = useState<DataRequestType>('ACCESS');
  const [contact, setContact] = useState('');
  const [orderReference, setOrderReference] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedRef, setSubmittedRef] = useState('');

  const handleSubmitDataRequest = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const refId = await createDataRequestPublic({
        requestType,
        contact,
        orderReference,
        details,
      });
      setSubmittedRef(refId);
      setContact('');
      setOrderReference('');
      setDetails('');
    } catch (err) {
      setFormError(formatUserError(err, 'Could not submit your request. Please check your details and try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (page === 'not-found') {
    return (
      <main className="max-w-xl mx-auto px-4 sm:px-6 lg:px-8 py-28 text-center">
        <p className="font-mono text-xs text-gold-400 tracking-widest uppercase mb-3">Error 404</p>
        <h1 className="font-display text-4xl font-medium text-zinc-900 dark:text-white mb-3">Page not found</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mb-7">
          The page you are looking for may have moved, been archived, or no longer exists.
        </p>
        <button
          type="button"
          onClick={onBackToShop}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-sm font-semibold hover:bg-gold-400 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Collection</span>
        </button>
      </main>
    );
  }

  const contentMap: Record<
    Exclude<InfoPageType, 'not-found'>,
    { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }
  > = {
    shipping: {
      title: 'Shipping & Delivery',
      subtitle: `Dispatched discreetly from ${settings.storeLocation}.`,
      sections: [
        {
          heading: 'Same-Day Mombasa Dispatch',
          body: 'Orders placed before 4:00 PM EAT (Mon–Sat) qualify for same-day executive delivery across Mombasa Island, Nyali, Bamburi, Shanzu, and Changamwe in unbranded matte-black packaging.',
        },
        {
          heading: 'Nationwide Kenya Courier',
          body: 'Deliveries to Nairobi, Kisumu, Nakuru, Eldoret, and major Kenyan towns ship via tracked G4S or Wells Fargo courier (typically next business day to 2 business days). Tracking details are shared on WhatsApp and email once dispatched.',
        },
        {
          heading: 'Order Confirmation',
          body: 'Our concierge verifies every unit before sealing—checking lace integrity, density, and length—so your order arrives ready to wear.',
        },
      ],
    },
    returns: {
      title: 'Returns & Exchanges',
      subtitle: 'Quality inspected before dispatch with fair 48-hour exchange support.',
      sections: [
        {
          heading: '48-Hour Exchange Window',
          body: 'Unworn human hair units, bundles, and closures may be exchanged within 48 hours of delivery if the lace is uncut, seals remain intact, and the hair has not been washed, dyed, or heat-styled.',
        },
        {
          heading: 'Hygiene & Non-Returnable Items',
          body: 'For hygiene reasons, worn wigs, units with cut lace or adhesive residue, opened hair care serums, and custom-colored orders cannot be returned or refunded.',
        },
        {
          heading: 'How to Request an Exchange',
          body: `Message our Mombasa concierge on WhatsApp at ${settings.whatsappPhone} with your order reference and clear photos within 48 hours of receipt. Approved exchanges are processed promptly once the original item is inspected.`,
        },
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      subtitle: 'How HaibaHair (haibahair.co.ke) protects your personal information.',
      sections: [
        {
          heading: 'Information We Collect',
          body: 'When you place an order, we collect only the details needed to fulfill it: your name, phone number, email address, delivery zone, and delivery address. Online card and M-Pesa payments are processed securely through Pesapal—we never store card numbers or M-Pesa PINs.',
        },
        {
          heading: 'How We Use Your Data',
          body: 'Your contact details are used solely for order confirmation, courier dispatch updates, exchange support, and receipts. We never sell or rent customer data to third parties.',
        },
        {
          heading: 'Your Rights Under Kenya’s Data Protection Act (KDPA, 2019)',
          body: 'You may request access to, correction of, or deletion of your personal data and restock-alert contact details at any time. Order records are retained only as long as required for delivery support, warranty/exchange handling, and statutory accounting obligations.',
        },
        {
          heading: 'Discreet Packaging & Requests',
          body: `All parcels ship without product descriptions on the exterior label. To update, export, opt out of restock alerts, or request deletion of your contact details, use the request form below, reach us via WhatsApp at ${settings.whatsappPhone}, or call ${settings.supportPhone}.`,
        },
      ],
    },
    terms: {
      title: 'Terms of Service',
      subtitle: 'Terms governing purchases from HaibaHair (haibahair.co.ke).',
      sections: [
        {
          heading: 'Pricing & Currency',
          body: 'All prices are listed in Kenyan Shillings (KES). Delivery fees are calculated by zone at checkout before payment confirmation. Promotional prices and availability are subject to live inventory.',
        },
        {
          heading: 'Orders & Payment',
          body: 'Orders may be placed via direct WhatsApp concierge or online checkout (Pesapal M-Pesa, Visa, Mastercard when active). Online orders are dispatched only after server-verified payment confirmation.',
        },
        {
          heading: 'Product Authenticity & Care',
          body: 'All wigs, bundles, and closures are 100% human hair. Natural hair requires gentle sulfate-free maintenance and moderate heat (below 190°C). HaibaHair is not responsible for damage caused by improper bleaching, chemical processing, or high-heat styling.',
        },
      ],
    },
  };

  const pageData = contentMap[page];

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
      <button
        type="button"
        onClick={onBackToShop}
        className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-gold-300 mb-8 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Collection</span>
      </button>

      <h1 className="font-display text-3xl sm:text-4xl font-medium text-zinc-900 dark:text-white">{pageData.title}</h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2">{pageData.subtitle}</p>

      <div className="mt-10 space-y-8 border-t border-zinc-200 dark:border-zinc-800 pt-8">
        {pageData.sections.map((section) => (
          <section key={section.heading} className="space-y-2">
            <h2 className="text-base font-semibold text-gold-300">{section.heading}</h2>
            <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">{section.body}</p>
          </section>
        ))}

        {page === 'privacy' && (
          <section className="space-y-4 pt-6 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-gold-400 shrink-0" />
                <h2 className="text-base font-semibold text-zinc-900 dark:text-white">Submit a Data Rights Request</h2>
              </div>
              <button
                type="button"
                onClick={() => openPrivacyPreferences()}
                className="text-xs font-medium text-gold-300 hover:text-gold-200 underline underline-offset-4 cursor-pointer"
              >
                Manage browser storage
              </button>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Exercise your rights under the Kenya Data Protection Act (2019). Requests are reviewed privately by our team—we will verify your contact details before sharing or modifying any record.
            </p>

            {submittedRef ? (
              <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-2">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <p className="text-sm font-semibold">Request received</p>
                </div>
                <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed">
                  Reference ID: <span className="font-mono text-gold-300">{submittedRef}</span>. Please keep this reference for follow-up via WhatsApp or phone.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmittedRef('')}
                  className="mt-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white underline cursor-pointer"
                >
                  Submit another request
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSubmitDataRequest}
                className="rounded-xl bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
              >
                <div className="space-y-1.5">
                  <label htmlFor="dsar-type" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Request Type
                  </label>
                  <select
                    id="dsar-type"
                    value={requestType}
                    onChange={(e) => setRequestType(e.target.value as DataRequestType)}
                    className="w-full px-3 py-2.5 rounded-lg bg-obsidian-950 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-gold-500"
                  >
                    {REQUEST_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-zinc-500">
                    {REQUEST_TYPE_OPTIONS.find((opt) => opt.value === requestType)?.help}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="dsar-contact" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Email or Kenyan Phone *
                    </label>
                    <input
                      id="dsar-contact"
                      type="text"
                      required
                      maxLength={160}
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      placeholder="0712345678 or name@example.com"
                      className="w-full px-3 py-2.5 rounded-lg bg-obsidian-950 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="dsar-ref" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Order Reference (optional)
                    </label>
                    <input
                      id="dsar-ref"
                      type="text"
                      maxLength={64}
                      value={orderReference}
                      onChange={(e) => setOrderReference(e.target.value.toUpperCase())}
                      placeholder="e.g. HBH-..."
                      className="w-full px-3 py-2.5 rounded-lg bg-obsidian-950 border border-zinc-300 dark:border-zinc-700 text-sm font-mono text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="dsar-details" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Additional Details (optional)
                  </label>
                  <textarea
                    id="dsar-details"
                    rows={3}
                    maxLength={500}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="Tell us what you would like updated, exported, or removed..."
                    className="w-full px-3 py-2.5 rounded-lg bg-obsidian-950 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-gold-500 resize-y"
                  />
                  <p className="text-[11px] text-zinc-500 text-right tabular-nums">
                    {details.length}/500
                  </p>
                </div>

                {formError && (
                  <p role="alert" className="text-xs text-rose-700 dark:text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                    {formError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-[11px] text-zinc-500">
                    Records are never publicly searchable.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Submitting...' : 'Submit Request'}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        {page === 'shipping' && (
          <section className="space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
            <h2 className="text-base font-semibold text-gold-300">Current Delivery Zones &amp; Fees</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {settings.deliveryZones
                .filter((z) => z.enabled)
                .map((zone) => (
                  <div
                    key={zone.id}
                    className="p-3.5 rounded-lg bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 flex items-baseline justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-zinc-900 dark:text-white">{zone.name}</p>
                      <p className="text-xs text-zinc-500 mt-0.5">{zone.eta}</p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-gold-300 shrink-0">
                      {formatKes(zone.feeKes)}
                    </span>
                  </div>
                ))}
            </div>
          </section>
        )}

        <div className="pt-6 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-zinc-500">Questions about your order or fit?</p>
          <a
            href={getWhatsAppHref(
              settings.whatsappPhone,
              `Hello HaibaHair, I have a question regarding ${pageData.title}.`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300"
          >
            <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-[#4ade80]" />
            <span>Chat on WhatsApp</span>
          </a>
        </div>
      </div>
    </main>
  );
}
