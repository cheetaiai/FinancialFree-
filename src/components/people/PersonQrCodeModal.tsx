import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Download,
  Copy,
  Check,
  Share2,
  ExternalLink,
  FileText,
  Link,
  Smartphone,
  CreditCard,
  Zap,
  Globe,
  HandCoins,
  ShieldCheck,
  Clock
} from 'lucide-react';
import { Person, PaymentRequest } from '../../types';
import { useCurrency } from '../../context/CurrencyContext';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { api, getShareOrigin } from '../../lib/api';
import { copyTextSafe } from '../../lib/notifications';
import { exportPublicSharePdf } from '../../lib/pdfExport';
import { playTickSound } from '../../lib/soundEffects';
import { ShareSheetModal } from '../ui/ShareSheetModal';
import { UpiPreHandoffModal, UPI_VPA_REGEX } from '../payments/UpiPreHandoffModal';

type QrTab = 'request_money' | 'pay_upi' | 'public_share';

interface PersonQrCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  person: Person | null;
  onTriggerReturn?: (personId: string, amount?: string, notes?: string) => void;
}

export const PersonQrCodeModal: React.FC<PersonQrCodeModalProps> = ({
  isOpen,
  onClose,
  person
}) => {
  const { user } = useAuth();
  const { formatAmount, currencySymbol } = useCurrency();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<QrTab>('request_money');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  // Tab 1: Payment Request (Tracked Request Money)
  const [requestAmount, setRequestAmount] = useState<string>('');
  const [myUpiId, setMyUpiId] = useState<string>(() => {
    try {
      return user?.upi_id || localStorage.getItem('ff_user_receiving_upi') || '';
    } catch {
      return user?.upi_id || '';
    }
  });
  const [myPayeeName, setMyPayeeName] = useState<string>(() => user?.name || 'FinancialFree User');
  const [requestMessage, setRequestMessage] = useState<string>('');
  const [trackedRequest, setTrackedRequest] = useState<PaymentRequest | null>(null);
  const [isCreatingRequest, setIsCreatingRequest] = useState(false);

  // Tab 2: Pay via UPI ID
  const [recipientUpiId, setRecipientUpiId] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [returnAmount, setReturnAmount] = useState<string>('');
  const [returnNotes, setReturnNotes] = useState<string>('');

  // Tab 3: Expiring Sanitized Public Share Link
  const [shareId, setShareId] = useState<string>('');
  const [shareUrl, setShareUrl] = useState<string>('');
  const [shareExpiresAt, setShareExpiresAt] = useState<string | undefined>(undefined);
  const [shareCopied, setShareCopied] = useState(false);

  // Modals
  const [isShareSheetOpen, setIsShareSheetOpen] = useState(false);
  const [upiHandoffMode, setUpiHandoffMode] = useState<'request' | 'pay' | null>(null);

  useEffect(() => {
    if (person && isOpen) {
      const net = Number(person.net_balance ?? person.remaining_balance) || 0;
      const absNet = Math.abs(net);

      setActiveTab(net < 0 ? 'pay_upi' : 'request_money');
      setRequestAmount(absNet > 0 ? absNet.toString() : '');
      setRequestMessage(
        absNet > 0
          ? `Settlement request for ₹${absNet.toLocaleString('en-IN')} (${person.full_name})`
          : `Payment request for ${person.full_name}`
      );
      setTrackedRequest(null);

      setReturnAmount(absNet > 0 ? absNet.toString() : '');
      setPayeeName(person.full_name);
      setReturnNotes(`Settlement payment for ${person.full_name}`);
      setRecipientUpiId('');

      if (user?.upi_id && !myUpiId) {
        setMyUpiId(user.upi_id);
      }
      if (user?.name) {
        setMyPayeeName(user.name);
      }

      generateShareRecord(person);
    }
  }, [person, isOpen]);

  const handleUpdateMyUpiId = (val: string) => {
    setMyUpiId(val);
    try {
      localStorage.setItem('ff_user_receiving_upi', val.trim());
    } catch {}
  };

  const generateShareRecord = async (targetPerson: Person) => {
    try {
      const net = Number(targetPerson.net_balance ?? targetPerson.remaining_balance) || 0;
      const given = Number(targetPerson.total_given) || 0;
      const returned = Number(targetPerson.total_returned) || 0;

      let realTransactions: any[] = [];
      try {
        const allTxs = await api.getTransactions();
        realTransactions = (allTxs || [])
          .filter((t) => t.person_id === targetPerson.id)
          .slice(0, 50)
          .map((t) => ({
            id: t.id,
            date: t.transaction_date,
            type: t.transaction_type,
            amount: t.amount,
            notes: t.notes || ''
          }));
      } catch {}

      const res = await api.createPublicShare({
        kind: 'ledger',
        personId: targetPerson.id,
        personName: targetPerson.full_name,
        upiId: myUpiId.trim() || user?.upi_id || undefined,
        totalGiven: given,
        totalReturned: returned,
        netBalance: net,
        currency: 'INR',
        expiresInDays: 30,
        note: `Sanitized statement summary for ${targetPerson.full_name}`,
        transactions: realTransactions
      });

      if (res?.shareId) {
        setShareId(res.shareId);
        setShareExpiresAt(res.data?.expiresAt);
        setShareUrl(`${getShareOrigin()}/share/${encodeURIComponent(res.shareId)}`);
      }
    } catch {
      const origin = getShareOrigin();
      setShareId(targetPerson.id);
      setShareUrl(`${origin}/share/${encodeURIComponent(targetPerson.id)}`);
    }
  };

  const handleCreateTrackedRequest = async () => {
    if (!person || isCreatingRequest) return;
    const amt = Number(requestAmount);
    if (!amt || amt <= 0) {
      showToast('Enter a positive amount to generate a payment request.', 'error');
      return;
    }
    if (myUpiId.trim() && !UPI_VPA_REGEX.test(myUpiId.trim())) {
      showToast('Enter a valid receiving UPI ID (e.g. name@okaxis) or clear the field.', 'error');
      return;
    }

    setIsCreatingRequest(true);
    try {
      const res = await api.createPaymentRequest({
        personId: person.id,
        recipientName: myPayeeName.trim() || user?.name || 'FinancialFree User',
        recipientPhone: person.phone || undefined,
        recipientUpiId: myUpiId.trim() || undefined,
        payerName: person.full_name,
        amount: amt,
        currency: 'INR',
        description: requestMessage.trim() || `Settlement payment for ${person.full_name}`,
        expiresInDays: 7,
        idempotencyKey: `qrreq_${person.id}_${amt}_${Math.floor(Date.now() / 5000)}`
      });
      setTrackedRequest(res.paymentRequest);
      showToast(`Payment request ${res.paymentRequest.reference} created!`, 'success');
      setIsShareSheetOpen(true);
    } catch (err: any) {
      showToast(err.message || 'Unable to create tracked request.', 'error');
    } finally {
      setIsCreatingRequest(false);
    }
  };

  const getRequestUpiUri = (): string => {
    const cleanUpi = myUpiId.trim();
    const cleanName = myPayeeName.trim() || user?.name || 'Receiver';
    const cleanAmount = requestAmount.trim() ? parseFloat(requestAmount) : 0;
    const cleanNote = requestMessage.trim() || `Payment request for ${person?.full_name || 'settlement'}`;

    if (!UPI_VPA_REGEX.test(cleanUpi)) {
      return trackedRequest
        ? `${getShareOrigin()}/pay/${encodeURIComponent(trackedRequest.reference)}`
        : shareUrl || `${getShareOrigin()}/share/${shareId || 'ledger'}`;
    }

    let uri = `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(cleanName)}`;
    if (cleanAmount > 0) uri += `&am=${cleanAmount.toFixed(2)}`;
    if (trackedRequest?.reference) uri += `&tr=${encodeURIComponent(trackedRequest.reference)}`;
    uri += `&tn=${encodeURIComponent(cleanNote)}&cu=INR`;
    return uri;
  };

  const getPayUpiUri = (): string => {
    const cleanUpi = recipientUpiId.trim();
    const cleanName = payeeName.trim() || person?.full_name || 'Recipient';
    const cleanAmount = returnAmount.trim() ? parseFloat(returnAmount) : 0;
    const cleanNote = returnNotes.trim() || 'Settlement payment';

    if (!UPI_VPA_REGEX.test(cleanUpi)) {
      return shareUrl || `${getShareOrigin()}/share/${shareId || 'ledger'}`;
    }

    let uri = `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(cleanName)}`;
    if (cleanAmount > 0) uri += `&am=${cleanAmount.toFixed(2)}`;
    uri += `&tn=${encodeURIComponent(cleanNote)}&cu=INR`;
    return uri;
  };

  const getActiveShareLink = (): string => {
    if (activeTab === 'request_money' && trackedRequest) {
      return `${getShareOrigin()}/pay/${encodeURIComponent(trackedRequest.reference)}`;
    }
    return shareUrl || `${getShareOrigin()}/share/${encodeURIComponent(shareId || person?.id || 'ledger')}`;
  };

  const getQrPayload = (): string => {
    if (activeTab === 'request_money') return getRequestUpiUri();
    if (activeTab === 'pay_upi') return getPayUpiUri();
    return getActiveShareLink();
  };

  useEffect(() => {
    if (!isOpen || !person) return;

    let isMounted = true;
    setIsGenerating(true);

    QRCode.toDataURL(getQrPayload(), {
      width: 480,
      margin: 2,
      color: {
        dark: activeTab === 'request_money' ? '#d97706' : activeTab === 'pay_upi' ? '#047857' : '#0f172a',
        light: '#ffffff'
      },
      errorCorrectionLevel: 'M'
    })
      .then((url) => {
        if (isMounted) {
          setQrDataUrl(url);
          setIsGenerating(false);
        }
      })
      .catch(() => {
        if (isMounted) setIsGenerating(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, person, activeTab, myUpiId, myPayeeName, requestAmount, requestMessage, recipientUpiId, payeeName, returnAmount, returnNotes, shareUrl, trackedRequest]);

  if (!isOpen || !person) return null;

  const netBalance = Number(person.net_balance ?? person.remaining_balance) || 0;
  const isOwed = netBalance > 0;
  const isSettled = netBalance === 0;

  const handleCopyLink = async () => {
    playTickSound();
    const target = activeTab === 'pay_upi' && UPI_VPA_REGEX.test(recipientUpiId.trim())
      ? getPayUpiUri()
      : getActiveShareLink();
    const ok = await copyTextSafe(target);
    if (ok) {
      if (activeTab === 'public_share') {
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2000);
      } else {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
      showToast('Link copied to clipboard.', 'success');
    } else {
      showToast('Failed to copy link.', 'error');
    }
  };

  const handleDownloadQrImage = () => {
    playTickSound();
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    const prefix = activeTab === 'request_money' ? 'payment_request' : activeTab === 'pay_upi' ? 'pay_upi' : 'statement_share';
    a.download = `${person.full_name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${prefix}_qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('QR code saved as PNG image', 'success');
  };

  const handleDownloadPdf = () => {
    playTickSound();
    exportPublicSharePdf({
      shareId: shareId || 'ledger',
      personName: person.full_name,
      totalGiven: Number(person.total_given) || 0,
      totalReturned: Number(person.total_returned) || 0,
      netBalance,
      currency: 'INR',
      status: isOwed ? 'receivable' : netBalance < 0 ? 'payable' : 'settled',
      transactions: [],
      createdAt: new Date().toISOString()
    });
    showToast('Statement PDF downloaded', 'success');
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-200">
        <div
          className="relative w-full max-w-lg bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh] backdrop-blur-xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/10 bg-slate-50/70 dark:bg-slate-800/40">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-2xl p-0.5 shadow-md flex items-center justify-center text-white ${
                activeTab === 'request_money'
                  ? 'bg-gradient-to-tr from-amber-500 to-orange-500'
                  : activeTab === 'pay_upi'
                  ? 'bg-gradient-to-tr from-emerald-600 to-teal-500'
                  : 'bg-gradient-to-tr from-blue-600 to-indigo-600'
              }`}>
                {activeTab === 'request_money' ? (
                  <HandCoins size={22} />
                ) : activeTab === 'pay_upi' ? (
                  <CreditCard size={22} />
                ) : (
                  <Globe size={22} />
                )}
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
                  {activeTab === 'request_money'
                    ? 'Payment Request & UPI QR'
                    : activeTab === 'pay_upi'
                    ? 'Pay Contact via UPI Chooser'
                    : 'Expiring Public Statement Link'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeTab === 'request_money'
                    ? 'Tracked FFPR link with native Share Sheet & UPI handoff'
                    : activeTab === 'pay_upi'
                    ? 'Pre-handoff recipient verification before opening UPI app'
                    : 'Sanitized statement only — zero credentials exposed'}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* 3 Clean Tabs */}
          <div className="p-2 bg-slate-100/70 dark:bg-slate-800/60 border-b border-slate-200/60 dark:border-white/5 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                playTickSound();
                setActiveTab('request_money');
              }}
              className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer truncate ${
                activeTab === 'request_money'
                  ? 'bg-amber-500 text-white shadow-md shadow-amber-500/20'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <HandCoins size={14} className="shrink-0" />
              <span className="truncate">Request Money</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playTickSound();
                setActiveTab('pay_upi');
              }}
              className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer truncate ${
                activeTab === 'pay_upi'
                  ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/20'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CreditCard size={14} className="shrink-0" />
              <span className="truncate">Pay via UPI</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playTickSound();
                setActiveTab('public_share');
              }}
              className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer truncate ${
                activeTab === 'public_share'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Link size={14} className="shrink-0" />
              <span className="truncate">Share Link</span>
            </button>
          </div>

          <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
            {/* Person summary */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/5">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{person.full_name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                  {person.phone ? <span>{person.phone}</span> : <span className="italic text-slate-400">No phone saved</span>}
                  {person.category && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10 text-[10px] font-semibold">
                      {person.category}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase font-bold text-slate-400">
                  {isOwed ? 'Receivable' : netBalance < 0 ? 'Payable' : 'Settled'}
                </div>
                <div className={`text-base font-black ${
                  isOwed ? 'text-emerald-600 dark:text-emerald-400' : isSettled ? 'text-slate-500' : 'text-rose-500'
                }`}>
                  {formatAmount(Math.abs(netBalance))}
                </div>
              </div>
            </div>

            {activeTab === 'request_money' && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <Smartphone size={13} className="text-amber-500" />
                      <span>Your Receiving UPI ID</span>
                    </label>
                    <input
                      type="text"
                      value={myUpiId}
                      onChange={(e) => handleUpdateMyUpiId(e.target.value)}
                      placeholder="e.g. yourname@okhdfcbank"
                      className="w-full mt-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Amount ({currencySymbol})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={requestAmount}
                      onChange={(e) => setRequestAmount(e.target.value)}
                      placeholder="1500"
                      className="w-full mt-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-amber-600 dark:text-amber-400 font-black"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Request Description
                  </label>
                  <input
                    type="text"
                    value={requestMessage}
                    onChange={(e) => setRequestMessage(e.target.value)}
                    placeholder="Reason for payment request..."
                    className="w-full mt-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                  <button
                    type="button"
                    disabled={isCreatingRequest}
                    onClick={handleCreateTrackedRequest}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <ShieldCheck size={14} />
                    <span>{trackedRequest ? `Ref ${trackedRequest.reference} Ready — Share` : isCreatingRequest ? 'Creating...' : 'Create Tracked Request & Share'}</span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'pay_upi' && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <Smartphone size={13} className="text-emerald-600" />
                      <span>Recipient UPI ID</span>
                    </label>
                    <input
                      type="text"
                      value={recipientUpiId}
                      onChange={(e) => setRecipientUpiId(e.target.value)}
                      placeholder="e.g. name@okaxis or mobile@ybl"
                      className="w-full mt-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Payee Name</label>
                    <input
                      type="text"
                      value={payeeName}
                      onChange={(e) => setPayeeName(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Amount ({currencySymbol})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={returnAmount}
                      onChange={(e) => setReturnAmount(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-emerald-600 dark:text-emerald-400 font-black"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Note</label>
                    <input
                      type="text"
                      value={returnNotes}
                      onChange={(e) => setReturnNotes(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'public_share' && (
              <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/20 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-1">
                  <span className="text-xs font-bold text-blue-900 dark:text-blue-300 flex items-center gap-1.5">
                    <Globe size={14} className="text-blue-600" />
                    <span>Verified App Link (Web Fallback Included)</span>
                  </span>
                  {shareExpiresAt && (
                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-700 dark:text-blue-300 font-bold">
                      <Clock size={10} />
                      <span>Expires {new Date(shareExpiresAt).toLocaleDateString()}</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Opens directly in FinancialFree on Android or responsive web fallback when uninstalled. Excludes passwords, user tokens, and private account vaults.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={getActiveShareLink()}
                    className="flex-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-blue-600 dark:text-blue-400 font-mono font-bold select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {shareCopied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{shareCopied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <a
                    href={getActiveShareLink()}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 text-blue-600 dark:text-blue-400 border border-blue-500/30"
                    title="Preview verified share link"
                  >
                    <ExternalLink size={15} />
                  </a>
                </div>
              </div>
            )}

            {/* QR Canvas */}
            <div className="flex flex-col items-center justify-center p-5 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-white/10 shadow-inner">
              {isGenerating ? (
                <div className="w-48 h-48 flex items-center justify-center text-slate-400">
                  <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : qrDataUrl ? (
                <div className="p-3 bg-white rounded-2xl shadow-md border border-slate-100 flex flex-col items-center">
                  <img
                    src={qrDataUrl}
                    alt={`QR Code for ${person.full_name}`}
                    className="w-44 h-44 sm:w-48 sm:h-48 object-contain rounded-xl"
                  />
                </div>
              ) : null}
            </div>

            {/* Bottom Actions */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {activeTab === 'request_money' ? (
                <button
                  type="button"
                  onClick={() => setUpiHandoffMode('request')}
                  className="py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-amber-600/20"
                >
                  <Zap size={14} />
                  <span>Pay / Test UPI</span>
                </button>
              ) : activeTab === 'pay_upi' ? (
                <button
                  type="button"
                  onClick={() => setUpiHandoffMode('pay')}
                  className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-emerald-600/20"
                >
                  <Zap size={14} />
                  <span>Confirm & Pay UPI</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-blue-600/20"
                >
                  <FileText size={14} />
                  <span>Download PDF</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyLink}
                className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {(copied || shareCopied) ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                <span>{(copied || shareCopied) ? 'Copied!' : 'Copy Link'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadQrImage}
                className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download size={14} />
                <span>Save PNG</span>
              </button>

              <button
                type="button"
                onClick={() => setIsShareSheetOpen(true)}
                className="py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 size={14} />
                <span>Share</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <ShareSheetModal
        isOpen={isShareSheetOpen}
        onClose={() => setIsShareSheetOpen(false)}
        title={trackedRequest ? `Payment Request ${trackedRequest.reference}` : `Statement: ${person.full_name}`}
        text={
          trackedRequest
            ? `${myPayeeName} requested ₹${Number(trackedRequest.amount).toLocaleString('en-IN')} (${trackedRequest.description}).`
            : `Verified statement summary for ${person.full_name}:`
        }
        url={getActiveShareLink()}
        expiresAt={trackedRequest?.expires_at || shareExpiresAt}
        phoneHint={person.phone}
      />

      {upiHandoffMode && (
        <UpiPreHandoffModal
          isOpen={true}
          onClose={() => setUpiHandoffMode(null)}
          recipientName={upiHandoffMode === 'request' ? (myPayeeName || user?.name || 'Receiver') : (payeeName || person.full_name)}
          initialUpiId={upiHandoffMode === 'request' ? myUpiId : recipientUpiId}
          amount={Number(upiHandoffMode === 'request' ? requestAmount : returnAmount) || 0}
          description={upiHandoffMode === 'request' ? requestMessage : returnNotes}
          requestReference={trackedRequest?.reference}
          canConfirmCompleted={upiHandoffMode === 'request'}
        />
      )}
    </>
  );
};
