import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCheck,
  Inbox,
  Mail,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Unplug,
  Upload,
  X,
} from 'lucide-react';
import {
  buildOrderEmailDraft,
  fetchGmailProfile,
  formatAttachmentSize,
  getGmailMessageDetail,
  GmailApiError,
  listGmailMessages,
  markGmailRead,
  MAX_GMAIL_ATTACHMENT_BYTES,
  MAX_GMAIL_ATTACHMENTS,
  readFileAsAttachment,
  sendGmailMessage,
  trashGmailMessage,
  type GmailAttachmentPayload,
  type GmailMessageDetail,
  type GmailMessageSummary,
  type GmailProfile,
} from '../../lib/gmailApi';
import {
  clearGmailAccessToken,
  connectGmailWithGoogle,
  getConnectedGmailHint,
  getGmailAccessToken,
} from '../../lib/gmailAuth';
import { mapFirebaseAuthError } from '../../lib/authUtils';
import { auth } from '../../lib/firebase';
import type { Order } from '../../lib/types';
import { GoogleSignInButton } from '../GoogleSignInButton';

export interface GmailDraft {
  to: string;
  subject: string;
  body: string;
  threadId?: string;
  attachments?: GmailAttachmentPayload[];
}

interface AdminGmailProps {
  orders: Order[];
  initialDraft?: GmailDraft | null;
  onConsumeDraft?: () => void;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}

type MailboxTab = 'INBOX' | 'UNREAD' | 'SENT' | 'ALL';

const MAILBOX_TABS: Array<{ id: MailboxTab; label: string }> = [
  { id: 'INBOX', label: 'Inbox' },
  { id: 'UNREAD', label: 'Unread' },
  { id: 'SENT', label: 'Sent' },
  { id: 'ALL', label: 'All' },
];

const EMPTY_DRAFT: GmailDraft = { to: '', subject: '', body: '' };

function extractSenderName(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*<[^>]+>/);
  if (match?.[1]?.trim()) return match[1].trim();
  return from.replace(/[<>]/g, '').trim() || 'Unknown sender';
}

function extractEmailAddress(header: string): string {
  const match = header.match(/<([^>]+)>/);
  if (match?.[1]?.trim()) return match[1].trim();
  const bare = header.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bare) ? bare : '';
}

function formatMailDate(raw: string): string {
  if (!raw) return '';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  const now = new Date();
  const sameDay =
    parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate();
  if (sameDay) {
    return parsed.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });
  }
  return parsed.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
}

function formatFullMailDate(raw: string): string {
  if (!raw) return '';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function mapConnectError(err: unknown): string {
  return mapFirebaseAuthError(
    err,
    'Unable to connect Gmail right now. Please try again.',
    auth.currentUser?.email,
  );
}

export function AdminGmail({
  orders,
  initialDraft,
  onConsumeDraft,
  onNotify,
}: AdminGmailProps) {
  const [accessToken, setAccessToken] = useState<string | null>(() => getGmailAccessToken());
  const [connecting, setConnecting] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [profile, setProfile] = useState<GmailProfile | null>(null);

  const [activeTab, setActiveTab] = useState<MailboxTab>('INBOX');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<GmailMessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');

  const [composeOpen, setComposeOpen] = useState(false);
  const [draft, setDraft] = useState<GmailDraft>(EMPTY_DRAFT);
  const [draftError, setDraftError] = useState('');
  const [selectedOrderRef, setSelectedOrderRef] = useState('');
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [readingFiles, setReadingFiles] = useState(false);

  const [pendingSend, setPendingSend] = useState<GmailDraft | null>(null);
  const [sending, setSending] = useState(false);

  const [pendingTrash, setPendingTrash] = useState<GmailMessageSummary | null>(null);
  const [trashing, setTrashing] = useState(false);

  const [markingRead, setMarkingRead] = useState(false);

  const listReqId = useRef(0);
  const detailReqId = useRef(0);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const handleApiError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof GmailApiError && err.status === 401) {
      clearGmailAccessToken();
      setAccessToken(null);
      setProfile(null);
      setMessages([]);
      setSelectedId(null);
      setSelectedDetail(null);
      setNeedsReauth(true);
      setErrorMsg('Your Gmail session expired. Please sign in with Google again to continue.');
      return;
    }
    const msg = err instanceof Error ? err.message : fallback;
    setErrorMsg(msg);
  }, []);

  const loadMessages = useCallback(
    async (token: string, tab: MailboxTab, search: string) => {
      const req = ++listReqId.current;
      setLoadingList(true);
      setErrorMsg('');

      const labelId = tab === 'SENT' ? 'SENT' : tab === 'ALL' ? 'ALL' : 'INBOX';
      const queryParts: string[] = [];
      if (tab === 'UNREAD') queryParts.push('is:unread');
      if (search.trim()) queryParts.push(search.trim());

      try {
        const list = await listGmailMessages(token, {
          labelId,
          query: queryParts.join(' '),
          maxResults: 25,
        });
        if (req !== listReqId.current) return;
        setMessages(list);
        setSelectedId((prev) => {
          if (prev && list.some((m) => m.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
        if (list.length === 0) {
          setSelectedDetail(null);
        }
      } catch (err) {
        if (req !== listReqId.current) return;
        handleApiError(err, 'Could not load Gmail messages.');
      } finally {
        if (req === listReqId.current) setLoadingList(false);
      }
    },
    [handleApiError],
  );

  // Load profile when token becomes available
  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    fetchGmailProfile(accessToken)
      .then((prof) => {
        if (active) setProfile(prof);
      })
      .catch((err) => {
        if (active) handleApiError(err, 'Could not load Gmail profile.');
      });
    return () => {
      active = false;
    };
  }, [accessToken, handleApiError]);

  // Load messages when token, tab, or search changes
  useEffect(() => {
    if (!accessToken) return;
    loadMessages(accessToken, activeTab, appliedSearch);
  }, [accessToken, activeTab, appliedSearch, loadMessages]);

  // Load selected message detail
  useEffect(() => {
    if (!accessToken || !selectedId) {
      setSelectedDetail(null);
      return;
    }
    const req = ++detailReqId.current;
    setLoadingDetail(true);
    getGmailMessageDetail(accessToken, selectedId)
      .then((detail) => {
        if (req === detailReqId.current) setSelectedDetail(detail);
      })
      .catch((err) => {
        if (req === detailReqId.current) handleApiError(err, 'Could not load message details.');
      })
      .finally(() => {
        if (req === detailReqId.current) setLoadingDetail(false);
      });
  }, [accessToken, selectedId, handleApiError]);

  // Open pre-filled compose draft when routed from Admin -> Orders
  useEffect(() => {
    if (!initialDraft) return;
    setDraft(initialDraft);
    setDraftError('');
    setSelectedOrderRef('');
    if (accessToken) {
      setComposeOpen(true);
      onConsumeDraft?.();
    }
  }, [initialDraft, accessToken, onConsumeDraft]);

  const handleConnect = async () => {
    setConnecting(true);
    setErrorMsg('');
    try {
      const { accessToken: token } = await connectGmailWithGoogle();
      setAccessToken(token);
      setNeedsReauth(false);
      onNotify?.('Gmail connected');
    } catch (err) {
      setErrorMsg(mapConnectError(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    clearGmailAccessToken();
    setAccessToken(null);
    setProfile(null);
    setMessages([]);
    setSelectedId(null);
    setSelectedDetail(null);
    setNeedsReauth(false);
    setErrorMsg('');
    setComposeOpen(false);
    setDraft(EMPTY_DRAFT);
    setDraftError('');
    setIsDraggingFiles(false);
    setReadingFiles(false);
    if (attachmentInputRef.current) attachmentInputRef.current.value = '';
    setPendingSend(null);
    setPendingTrash(null);
    onNotify?.('Gmail disconnected');
  };

  const handleRefresh = () => {
    if (!accessToken) return;
    loadMessages(accessToken, activeTab, appliedSearch);
    fetchGmailProfile(accessToken)
      .then((prof) => setProfile(prof))
      .catch((err) => handleApiError(err, 'Could not refresh Gmail profile.'));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch(searchInput);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedSearch('');
  };

  const openCompose = (prefill: GmailDraft = EMPTY_DRAFT) => {
    setDraft({ ...prefill, attachments: prefill.attachments || [] });
    setDraftError('');
    setSelectedOrderRef('');
    setIsDraggingFiles(false);
    setReadingFiles(false);
    if (attachmentInputRef.current) attachmentInputRef.current.value = '';
    setComposeOpen(true);
  };

  const closeCompose = () => {
    setComposeOpen(false);
    setIsDraggingFiles(false);
    setReadingFiles(false);
    setDraftError('');
    if (attachmentInputRef.current) attachmentInputRef.current.value = '';
  };

  const handleAddFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const current = draft.attachments || [];
    const remainingSlots = MAX_GMAIL_ATTACHMENTS - current.length;
    if (remainingSlots <= 0) {
      setDraftError(`Maximum of ${MAX_GMAIL_ATTACHMENTS} attachments per email reached.`);
      return;
    }

    let runningBytes = current.reduce((sum, att) => sum + att.size, 0);
    const errors: string[] = [];
    const toProcess = incoming.slice(0, remainingSlots);
    if (incoming.length > remainingSlots) {
      errors.push(`Only the first ${remainingSlots} file(s) were added (max ${MAX_GMAIL_ATTACHMENTS} attachments).`);
    }

    setReadingFiles(true);
    setDraftError('');
    const added: GmailAttachmentPayload[] = [];

    try {
      for (const file of toProcess) {
        if (file.size <= 0) {
          errors.push(`"${file.name}" is empty and was skipped.`);
          continue;
        }
        if (runningBytes + file.size > MAX_GMAIL_ATTACHMENT_BYTES) {
          errors.push(
            `"${file.name}" would exceed the ${formatAttachmentSize(MAX_GMAIL_ATTACHMENT_BYTES)} total attachment limit.`,
          );
          continue;
        }
        try {
          const encoded = await readFileAsAttachment(file);
          runningBytes += encoded.size;
          added.push(encoded);
        } catch (err) {
          errors.push(err instanceof Error ? err.message : `Could not read "${file.name}".`);
        }
      }

      if (added.length > 0) {
        setDraft((prev) => ({
          ...prev,
          attachments: [...(prev.attachments || []), ...added],
        }));
      }
      if (errors.length > 0) {
        setDraftError(errors[0]);
      }
    } finally {
      setReadingFiles(false);
      if (attachmentInputRef.current) attachmentInputRef.current.value = '';
    }
  };

  const handleRemoveAttachment = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      attachments: (prev.attachments || []).filter((_, i) => i !== index),
    }));
    setDraftError('');
  };

  const handleReply = () => {
    if (!selectedDetail) return;
    const replyTo = extractEmailAddress(selectedDetail.from);
    const subject = selectedDetail.subject.toLowerCase().startsWith('re:')
      ? selectedDetail.subject
      : `Re: ${selectedDetail.subject}`;
    const quoted = selectedDetail.bodyText
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
    openCompose({
      to: replyTo,
      subject,
      threadId: selectedDetail.threadId || undefined,
      body: `\n\nOn ${formatFullMailDate(selectedDetail.date)}, ${extractSenderName(selectedDetail.from)} wrote:\n${quoted}`,
    });
  };

  const handleOrderTemplateChange = (merchantRef: string) => {
    setSelectedOrderRef(merchantRef);
    if (!merchantRef) return;
    const order = orders.find((o) => o.merchantReference === merchantRef);
    if (!order) return;
    const built = buildOrderEmailDraft(order);
    setDraft((prev) => ({
      to: built.to,
      subject: built.subject,
      body: built.body,
      attachments: prev.attachments || [],
    }));
    setDraftError('');
  };

  const handleReviewSend = (e: React.FormEvent) => {
    e.preventDefault();
    const to = draft.to.trim();
    const subject = draft.subject.trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      setDraftError('Please enter a valid recipient email address.');
      return;
    }
    if (!subject) {
      setDraftError('Please enter an email subject.');
      return;
    }
    if (!draft.body.trim()) {
      setDraftError('Please enter a message before sending.');
      return;
    }
    setDraftError('');
    setPendingSend({ ...draft, to, subject });
  };

  const handleConfirmSend = async () => {
    if (!accessToken || !pendingSend) return;
    setSending(true);
    setErrorMsg('');
    try {
      await sendGmailMessage(accessToken, pendingSend);
      onNotify?.(`Email sent to ${pendingSend.to}`);
      setPendingSend(null);
      setComposeOpen(false);
      setDraft(EMPTY_DRAFT);
      setSelectedOrderRef('');
      setIsDraggingFiles(false);
      if (attachmentInputRef.current) attachmentInputRef.current.value = '';
      if (activeTab === 'SENT' || activeTab === 'ALL') {
        loadMessages(accessToken, activeTab, appliedSearch);
      }
      fetchGmailProfile(accessToken)
        .then((prof) => setProfile(prof))
        .catch(() => {
          // ignore profile refresh failure
        });
    } catch (err) {
      handleApiError(err, 'Failed to send email.');
      setPendingSend(null);
    } finally {
      setSending(false);
    }
  };

  const handleConfirmTrash = async () => {
    if (!accessToken || !pendingTrash) return;
    setTrashing(true);
    setErrorMsg('');
    try {
      await trashGmailMessage(accessToken, pendingTrash.id);
      const removedId = pendingTrash.id;
      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== removedId);
        if (selectedId === removedId) {
          setSelectedId(next[0]?.id ?? null);
          if (next.length === 0) setSelectedDetail(null);
        }
        return next;
      });
      setPendingTrash(null);
      onNotify?.('Moved message to Gmail Trash');
    } catch (err) {
      handleApiError(err, 'Could not move message to Trash.');
      setPendingTrash(null);
    } finally {
      setTrashing(false);
    }
  };

  const handleMarkRead = async () => {
    if (!accessToken || !selectedDetail || !selectedDetail.unread) return;
    setMarkingRead(true);
    try {
      await markGmailRead(accessToken, selectedDetail.id);
      setMessages((prev) =>
        prev.map((m) => (m.id === selectedDetail.id ? { ...m, unread: false } : m)),
      );
      setSelectedDetail((prev) => (prev ? { ...prev, unread: false } : null));
      onNotify?.('Marked as read');
    } catch (err) {
      handleApiError(err, 'Could not mark message as read.');
    } finally {
      setMarkingRead(false);
    }
  };

  const connectedEmail = profile?.emailAddress || getConnectedGmailHint();

  // Signed-out / expired state
  if (!accessToken) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Customer Email (Gmail)
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Connect your HaibaHair Gmail inbox to handle customer inquiries and order updates without leaving Admin.
          </p>
        </div>

        <div className="max-w-xl bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-gold-500/15 border border-gold-500/35 flex items-center justify-center shrink-0">
              <Mail className="w-6 h-6 text-gold-400" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                {needsReauth ? 'Reconnect Your Gmail Account' : 'Connect Gmail Inbox'}
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Sign in with the Google account you use for HaibaHair support to read customer messages,
                search order threads, send replies and dispatch updates, and organize your inbox.
              </p>
            </div>
          </div>

          {initialDraft && (
            <div className="p-3.5 rounded-xl bg-gold-500/10 border border-gold-500/30 text-xs text-gold-200">
              Order email draft ready for <span className="font-semibold text-zinc-900 dark:text-white">{initialDraft.to}</span>.
              Sign in with Google below to review and send it.
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="pt-1">
            <GoogleSignInButton
              onClick={handleConnect}
              disabled={connecting}
              label={connecting ? 'Connecting Gmail...' : 'Sign in with Google'}
            />
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-start gap-2.5 text-xs text-zinc-600 dark:text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Your Gmail access token stays strictly in browser memory for this session and clears when you disconnect or log out. Every email send and trash action asks for confirmation first.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-medium text-zinc-900 dark:text-white">
            Customer Email (Gmail)
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-zinc-800 dark:text-zinc-200 font-medium truncate">{connectedEmail}</span>
            {profile && (
              <>
                <span className="text-zinc-600">·</span>
                <span className="font-mono tabular-nums text-gold-300">
                  {profile.messagesTotal.toLocaleString()} messages
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => openCompose()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
          >
            <PenSquare className="w-3.5 h-3.5" />
            <span>Compose</span>
          </button>
          <button
            type="button"
            onClick={handleDisconnect}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-rose-300 hover:border-rose-500/40 transition-colors cursor-pointer"
          >
            <Unplug className="w-3.5 h-3.5" />
            <span>Disconnect</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <span className="flex-1">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-rose-700 dark:text-rose-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search sender, subject, or order reference..."
              className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 transition-colors cursor-pointer shrink-0"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {MAILBOX_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-gold-500 text-[#09090B] font-semibold'
                    : 'bg-obsidian-950 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-600 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Two-Column Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(300px,380px)_1fr] gap-4 min-h-[540px]">
        {/* Message List */}
        <section className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden flex flex-col max-h-[70vh] lg:max-h-[72vh]">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              {MAILBOX_TABS.find((t) => t.id === activeTab)?.label}
              {appliedSearch.trim() ? ` · "${appliedSearch.trim()}"` : ''}
            </span>
            <span className="font-mono tabular-nums">{messages.length}</span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
            {loadingList ? (
              <div className="p-4 space-y-3" aria-busy="true">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="space-y-2 animate-pulse">
                    <div className="flex justify-between gap-4">
                      <div className="h-3.5 w-32 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="h-3 w-12 rounded bg-zinc-200 dark:bg-zinc-800" />
                    </div>
                    <div className="h-3.5 w-3/4 rounded bg-zinc-200/80 dark:bg-zinc-800/80" />
                    <div className="h-3 w-full rounded bg-zinc-200/50 dark:bg-zinc-800/50" />
                  </div>
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Inbox className="w-8 h-8 text-zinc-600 mx-auto" />
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No messages found</p>
                <p className="text-xs text-zinc-500">
                  {appliedSearch.trim()
                    ? 'Try another search term or clear your filter.'
                    : 'This Gmail view currently has no messages.'}
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isSelected = msg.id === selectedId;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => setSelectedId(msg.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer block ${
                      isSelected
                        ? 'bg-gold-500/12 border-l-2 border-gold-500'
                        : 'hover:bg-zinc-200/40 dark:hover:bg-zinc-800/40 border-l-2 border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {msg.unread && (
                          <span
                            className="w-2 h-2 rounded-full bg-gold-400 shrink-0"
                            aria-label="Unread"
                          />
                        )}
                        <span
                          className={`text-xs truncate ${
                            msg.unread ? 'font-semibold text-zinc-900 dark:text-white' : 'font-medium text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {activeTab === 'SENT' ? `To: ${extractSenderName(msg.to)}` : extractSenderName(msg.from)}
                        </span>
                      </div>
                      <span className="text-[11px] text-zinc-500 whitespace-nowrap shrink-0 tabular-nums">
                        {formatMailDate(msg.date)}
                      </span>
                    </div>
                    <p
                      className={`text-xs mt-1 truncate ${
                        msg.unread ? 'font-semibold text-gold-200' : 'text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {msg.subject}
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5 line-clamp-2">
                      {msg.snippet}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Message Reader */}
        <section className="bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex flex-col max-h-[70vh] lg:max-h-[72vh] overflow-hidden">
          {loadingDetail ? (
            <div className="p-6 space-y-4 animate-pulse" aria-busy="true">
              <div className="h-6 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-4 w-1/2 rounded bg-zinc-200/70 dark:bg-zinc-800/70" />
              <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-2.5">
                <div className="h-3.5 w-full rounded bg-zinc-200/60 dark:bg-zinc-800/60" />
                <div className="h-3.5 w-11/12 rounded bg-zinc-200/60 dark:bg-zinc-800/60" />
                <div className="h-3.5 w-4/5 rounded bg-zinc-200/60 dark:bg-zinc-800/60" />
              </div>
            </div>
          ) : !selectedDetail ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2">
              <Mail className="w-9 h-9 text-zinc-700" />
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Select an email to read</p>
              <p className="text-xs text-zinc-500 max-w-xs">
                Choose any message from the list to view the full text, reply, mark as read, or move to Trash.
              </p>
            </div>
          ) : (
            <>
              <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <h2 className="text-lg font-semibold text-zinc-900 dark:text-white leading-snug break-words">
                    {selectedDetail.subject}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleReply}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 transition-colors cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      <span>Reply</span>
                    </button>
                    {selectedDetail.unread && (
                      <button
                        type="button"
                        onClick={handleMarkRead}
                        disabled={markingRead}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-gold-500 hover:text-gold-300 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>{markingRead ? 'Updating...' : 'Mark Read'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingTrash(selectedDetail)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Trash</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                  <p className="truncate">
                    <span className="text-zinc-500">From: </span>
                    <span className="text-zinc-800 dark:text-zinc-200">{selectedDetail.from}</span>
                  </p>
                  <p className="sm:text-right tabular-nums text-zinc-500">
                    {formatFullMailDate(selectedDetail.date)}
                  </p>
                  {selectedDetail.to && (
                    <p className="truncate sm:col-span-2">
                      <span className="text-zinc-500">To: </span>
                      <span className="text-zinc-700 dark:text-zinc-300">{selectedDetail.to}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5">
                <div className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap break-words font-sans">
                  {selectedDetail.bodyText}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Compose Modal */}
      {composeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="compose-modal-title"
        >
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-[1px]"
            onClick={closeCompose}
          />
          <form
            onSubmit={handleReviewSend}
            className="relative z-10 w-full max-w-2xl bg-obsidian-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h2 id="compose-modal-title" className="text-base font-semibold text-zinc-900 dark:text-white">
                  {draft.threadId ? 'Reply to Thread' : 'Compose Email'}
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Sending as {connectedEmail || 'connected Gmail account'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeCompose}
                aria-label="Close composer"
                className="p-2 rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              {!draft.threadId && orders.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Quick-fill from Order (optional)
                  </label>
                  <select
                    value={selectedOrderRef}
                    onChange={(e) => handleOrderTemplateChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                  >
                    <option value="">Choose an order to pre-fill update email...</option>
                    {orders.slice(0, 30).map((order) => (
                      <option key={order.merchantReference} value={order.merchantReference}>
                        {order.merchantReference} — {order.customerName} ({order.fulfillmentStatus})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">To</label>
                <input
                  type="email"
                  required
                  value={draft.to}
                  onChange={(e) => setDraft((prev) => ({ ...prev, to: e.target.value }))}
                  placeholder="customer@example.com"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">Subject</label>
                <input
                  type="text"
                  required
                  value={draft.subject}
                  onChange={(e) => setDraft((prev) => ({ ...prev, subject: e.target.value }))}
                  placeholder="HaibaHair Order Update"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">Message</label>
                <textarea
                  rows={8}
                  required
                  value={draft.body}
                  onChange={(e) => setDraft((prev) => ({ ...prev, body: e.target.value }))}
                  placeholder="Write your message..."
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-obsidian-900 text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-gold-500/35 leading-relaxed"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Attachments (optional)
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                    {(draft.attachments || []).length}/{MAX_GMAIL_ATTACHMENTS} ·{' '}
                    {formatAttachmentSize(
                      (draft.attachments || []).reduce((sum, att) => sum + att.size, 0),
                    )}{' '}
                    / {formatAttachmentSize(MAX_GMAIL_ATTACHMENT_BYTES)}
                  </span>
                </div>

                <input
                  ref={attachmentInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void handleAddFiles(e.target.files);
                    }
                  }}
                />

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!readingFiles && (draft.attachments || []).length < MAX_GMAIL_ATTACHMENTS) {
                      attachmentInputRef.current?.click();
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (!readingFiles && (draft.attachments || []).length < MAX_GMAIL_ATTACHMENTS) {
                        attachmentInputRef.current?.click();
                      }
                    }
                  }}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingFiles(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isDraggingFiles) setIsDraggingFiles(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.currentTarget === e.target) setIsDraggingFiles(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingFiles(false);
                    if (e.dataTransfer.files?.length) {
                      void handleAddFiles(e.dataTransfer.files);
                    }
                  }}
                  className={`rounded-lg border border-dashed px-4 py-3.5 text-center transition-colors cursor-pointer ${
                    isDraggingFiles
                      ? 'border-gold-400 bg-gold-500/12 text-gold-200'
                      : 'border-zinc-300 dark:border-zinc-700 bg-obsidian-900/70 text-zinc-600 dark:text-zinc-400 hover:border-gold-500/60 hover:text-zinc-900 dark:hover:text-zinc-200'
                  } ${readingFiles ? 'opacity-60 pointer-events-none' : ''}`}
                >
                  <div className="flex items-center justify-center gap-2 text-xs">
                    <Upload className={`w-4 h-4 ${isDraggingFiles ? 'text-gold-300' : 'text-zinc-500'}`} />
                    <span>
                      {readingFiles
                        ? 'Preparing attachments...'
                        : 'Drag & drop files here, or click to browse'}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-1">
                    Invoices, care guides, or product photos · up to {MAX_GMAIL_ATTACHMENTS} files,{' '}
                    {formatAttachmentSize(MAX_GMAIL_ATTACHMENT_BYTES)} total
                  </p>
                </div>

                {(draft.attachments || []).length > 0 && (
                  <ul className="mt-2.5 space-y-1.5">
                    {(draft.attachments || []).map((att, idx) => (
                      <li
                        key={`${att.filename}-${att.size}-${idx}`}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Paperclip className="w-3.5 h-3.5 text-gold-400 shrink-0" />
                          <span className="text-zinc-800 dark:text-zinc-200 truncate">{att.filename}</span>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500 shrink-0">
                            {formatAttachmentSize(att.size)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(idx)}
                          aria-label={`Remove ${att.filename}`}
                          className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {draftError && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{draftError}</span>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2.5 bg-obsidian-900/60">
              <button
                type="button"
                onClick={closeCompose}
                className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:border-zinc-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={readingFiles}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Review &amp; Send</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Explicit Send Confirmation Modal */}
      {pendingSend && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-send-title"
        >
          <div
            className="absolute inset-0 bg-black/80"
            onClick={() => !sending && setPendingSend(null)}
          />
          <div className="relative z-10 w-full max-w-lg bg-obsidian-950 border border-gold-500/35 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
              <h2 id="confirm-send-title" className="text-base font-semibold text-zinc-900 dark:text-white">
                Confirm Send Email
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Please double-check the recipient and message before sending from your Gmail account.
              </p>
            </div>

            <div className="p-6 space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                <p>
                  <span className="text-zinc-500">To: </span>
                  <span className="text-zinc-900 dark:text-white font-medium">{pendingSend.to}</span>
                </p>
                <p>
                  <span className="text-zinc-500">Subject: </span>
                  <span className="text-gold-200 font-medium">{pendingSend.subject}</span>
                </p>
              </div>
              <div className="p-3 rounded-lg bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 max-h-48 overflow-y-auto whitespace-pre-wrap break-words text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {pendingSend.body}
              </div>
              {pendingSend.attachments && pendingSend.attachments.length > 0 && (
                <div className="p-3 rounded-lg bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                  <p className="text-zinc-600 dark:text-zinc-400 font-medium">
                    Attachments ({pendingSend.attachments.length} ·{' '}
                    {formatAttachmentSize(
                      pendingSend.attachments.reduce((sum, att) => sum + att.size, 0),
                    )}
                    )
                  </p>
                  <ul className="space-y-1">
                    {pendingSend.attachments.map((att, idx) => (
                      <li
                        key={`${att.filename}-${idx}`}
                        className="flex items-center justify-between gap-2 text-zinc-800 dark:text-zinc-200"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <Paperclip className="w-3 h-3 text-gold-400 shrink-0" />
                          <span className="truncate">{att.filename}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-zinc-500 shrink-0">
                          {formatAttachmentSize(att.size)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2.5 bg-obsidian-900/60">
              <button
                type="button"
                disabled={sending}
                onClick={() => setPendingSend(null)}
                className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-50 cursor-pointer"
              >
                Back to Edit
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={handleConfirmSend}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold-500 text-[#09090B] text-xs font-semibold hover:bg-gold-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? 'Sending...' : 'Confirm & Send'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Move to Trash Confirmation Modal */}
      {pendingTrash && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-trash-title"
        >
          <div
            className="absolute inset-0 bg-black/80"
            onClick={() => !trashing && setPendingTrash(null)}
          />
          <div className="relative z-10 w-full max-w-md bg-obsidian-950 border border-rose-500/35 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
              <h2 id="confirm-trash-title" className="text-base font-semibold text-zinc-900 dark:text-white">
                Move Message to Trash?
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                This will move the selected email to your Gmail Trash folder.
              </p>
            </div>

            <div className="p-6 text-xs">
              <div className="p-3.5 rounded-lg bg-obsidian-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                <p className="text-zinc-900 dark:text-white font-medium break-words">{pendingTrash.subject}</p>
                <p className="text-zinc-600 dark:text-zinc-400 break-words">From: {pendingTrash.from}</p>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2.5 bg-obsidian-900/60">
              <button
                type="button"
                disabled={trashing}
                onClick={() => setPendingTrash(null)}
                className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={trashing}
                onClick={handleConfirmTrash}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{trashing ? 'Moving...' : 'Move to Trash'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
