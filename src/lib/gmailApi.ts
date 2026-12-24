import { formatKes } from './format';
import type { Order } from './types';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GmailApiError';
    this.status = status;
  }
}

export interface GmailProfile {
  emailAddress: string;
  messagesTotal: number;
  threadsTotal: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  snippet: string;
  labelIds: string[];
  from: string;
  to: string;
  subject: string;
  date: string;
  unread: boolean;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
}

interface RawGmailHeader {
  name?: string;
  value?: string;
}

interface RawGmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: RawGmailPart[];
}

interface RawGmailMessage {
  id?: string;
  threadId?: string;
  snippet?: string;
  labelIds?: string[];
  payload?: {
    mimeType?: string;
    headers?: RawGmailHeader[];
    body?: { data?: string };
    parts?: RawGmailPart[];
  };
}

function getHeader(headers: RawGmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  return headers.find((h) => h.name?.toLowerCase() === target)?.value || '';
}

function decodeBase64Url(input: string): string {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .trim();
}

function extractPlainBody(payload: RawGmailMessage['payload']): string {
  if (!payload) return '';

  const findPart = (parts: RawGmailPart[] | undefined, mime: string): string => {
    if (!parts) return '';
    for (const part of parts) {
      if (part.mimeType === mime && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
      if (part.parts?.length) {
        const nested = findPart(part.parts, mime);
        if (nested) return nested;
      }
    }
    return '';
  };

  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }

  const plainPart = findPart(payload.parts, 'text/plain');
  if (plainPart) return plainPart;

  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtmlTags(decodeBase64Url(payload.body.data));
  }

  const htmlPart = findPart(payload.parts, 'text/html');
  if (htmlPart) return stripHtmlTags(htmlPart);

  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  return '';
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

async function gmailFetch<T>(
  token: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const resp = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!resp.ok) {
    let message = `Gmail request failed (${resp.status}).`;
    try {
      const body = (await resp.json()) as { error?: { message?: string } };
      if (body?.error?.message) message = body.error.message;
    } catch {
      // keep fallback message
    }
    throw new GmailApiError(message, resp.status);
  }

  if (resp.status === 204) return {} as T;
  return (await resp.json()) as T;
}

export async function fetchGmailProfile(token: string): Promise<GmailProfile> {
  return gmailFetch<GmailProfile>(token, '/profile');
}

export async function listGmailMessages(
  token: string,
  options: { query?: string; labelId?: string; maxResults?: number } = {},
): Promise<GmailMessageSummary[]> {
  const qs = new URLSearchParams();
  qs.set('maxResults', String(Math.min(Math.max(1, options.maxResults ?? 20), 40)));
  if (options.labelId && options.labelId !== 'ALL') {
    qs.set('labelIds', options.labelId);
  }
  if (options.query?.trim()) {
    qs.set('q', options.query.trim());
  }

  const list = await gmailFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    token,
    `/messages?${qs.toString()}`,
  );

  const refs = list.messages || [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.map((ref) =>
      gmailFetch<RawGmailMessage>(
        token,
        `/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
      ).catch(() => null),
    ),
  );

  return details
    .filter((m): m is RawGmailMessage => Boolean(m?.id))
    .map((m) => {
      const labelIds = m.labelIds || [];
      return {
        id: m.id!,
        threadId: m.threadId || '',
        snippet: m.snippet || '',
        labelIds,
        from: getHeader(m.payload?.headers, 'From') || 'Unknown sender',
        to: getHeader(m.payload?.headers, 'To'),
        subject: getHeader(m.payload?.headers, 'Subject') || '(No subject)',
        date: getHeader(m.payload?.headers, 'Date'),
        unread: labelIds.includes('UNREAD'),
      };
    });
}

export async function getGmailMessageDetail(
  token: string,
  messageId: string,
): Promise<GmailMessageDetail> {
  const msg = await gmailFetch<RawGmailMessage>(
    token,
    `/messages/${encodeURIComponent(messageId)}?format=full`,
  );
  const labelIds = msg.labelIds || [];
  return {
    id: msg.id || messageId,
    threadId: msg.threadId || '',
    snippet: msg.snippet || '',
    labelIds,
    from: getHeader(msg.payload?.headers, 'From') || 'Unknown sender',
    to: getHeader(msg.payload?.headers, 'To'),
    subject: getHeader(msg.payload?.headers, 'Subject') || '(No subject)',
    date: getHeader(msg.payload?.headers, 'Date'),
    unread: labelIds.includes('UNREAD'),
    bodyText: extractPlainBody(msg.payload) || msg.snippet || '(Empty message)',
  };
}

export async function sendGmailMessage(
  token: string,
  payload: { to: string; subject: string; body: string; threadId?: string },
): Promise<{ id: string; threadId: string }> {
  const safeTo = sanitizeHeaderValue(payload.to);
  const safeSubject = sanitizeHeaderValue(payload.subject);
  if (!safeTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeTo)) {
    throw new GmailApiError('Please enter a valid recipient email address.', 400);
  }
  if (!safeSubject) {
    throw new GmailApiError('Please enter an email subject.', 400);
  }

  const encodedSubject = /[^\x20-\x7E]/.test(safeSubject)
    ? `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(safeSubject)))}?=`
    : safeSubject;

  const mime = [
    `To: ${safeTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    payload.body.replace(/\r?\n/g, '\r\n'),
  ].join('\r\n');

  const raw = encodeBase64UrlUtf8(mime);
  return gmailFetch<{ id: string; threadId: string }>(token, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({
      raw,
      ...(payload.threadId ? { threadId: payload.threadId } : {}),
    }),
  });
}

export async function trashGmailMessage(token: string, messageId: string): Promise<void> {
  await gmailFetch(token, `/messages/${encodeURIComponent(messageId)}/trash`, {
    method: 'POST',
  });
}

export async function markGmailRead(token: string, messageId: string): Promise<void> {
  await gmailFetch(token, `/messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify({ removeLabelIds: ['UNREAD'] }),
  });
}

export function buildOrderEmailDraft(order: Order): {
  to: string;
  subject: string;
  body: string;
} {
  const lines = order.items
    .map((item) => `- ${item.title} × ${item.quantity} (${formatKes(item.lineTotalKes)})`)
    .join('\n');

  return {
    to: order.customerEmail,
    subject: `HaibaHair Order Update — ${order.merchantReference} (${order.fulfillmentStatus})`,
    body: [
      `Hello ${order.customerName},`,
      '',
      `Thank you for shopping with HaibaHair (haibahair.co.ke). Here is an update regarding your order ${order.merchantReference}:`,
      '',
      `Fulfillment Status: ${order.fulfillmentStatus}`,
      `Payment Status: ${order.paymentStatus}`,
      `Delivery Area: ${order.deliveryZoneName} — ${order.deliveryAddress}`,
      '',
      'Order Items:',
      lines,
      '',
      `Total: ${formatKes(order.totalKes)} (includes ${formatKes(order.deliveryFeeKes)} delivery)`,
      '',
      'Please reply to this email or message us on WhatsApp if you need any assistance.',
      '',
      'Warm regards,',
      'HaibaHair Concierge · Mombasa, Kenya',
    ].join('\n'),
  };
}
