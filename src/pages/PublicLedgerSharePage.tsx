import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  FileText,
  Copy,
  Check,
  ChevronLeft,
  QrCode,
  Smartphone,
  Share2,
  Clock,
  AlertTriangle
} from 'lucide-react';
import { PublicShareData, PaymentRequest, PaymentRequestStatus } from '../types';
import { api, localVault, getShareOrigin } from '../lib/api';
import { copyTextSafe } from '../lib/notifications';
import { exportPublicSharePdf } from '../lib/pdfExport';
import { LiquidGlassCard } from '../components/ui/LiquidGlassCard';
import { LiquidButton } from '../components/ui/LiquidButton';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { AppLogo } from '../components/common/AppLogo';
import { ShareSheetModal } from '../components/ui/ShareSheetModal';
import { UpiPreHandoffModal, UPI_VPA_REGEX } from '../components/payments/UpiPreHandoffModal';
import { playTickSound } from '../lib/soundEffects';

interface PublicLedgerSharePageProps {
  shareId?: string;
  paymentRequestRef?: string;
  onBackToApp?: () => void;
}

const REQUEST_STATUS_STYLES: Record<PaymentRequestStatus, string> = {
  Pending: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
  Processing: 'bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/30',
  Completed: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  Cancelled: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
  Expired: 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/30',
  Failed: 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/30',
  Unverified: 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/30'
};

export const PublicLedgerSharePage: React.FC<PublicLedgerSharePageProps> = ({
  shareId,
  paymentRequestRef,
  onBackToApp
}) => {
  const { showToast } = useToast();
  const { user } = useAuth();

  const [data, setData] = useState<PublicShareData | null>(null);
  const [paymentReq, setPaymentReq] = useState<PaymentRequest | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isExpiredError, setIsExpiredError] = useState(false);

  const [copiedUpi, setCopiedUpi] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [isShareSheetOpen, setIsShareSheetOpen] = useState(false);
  const [isUpiModalOpen, setIsUpiModalOpen] = useState(false);

  const activeUpiId = (
    paymentReq?.recipient_upi_id ||
    data?.upiId ||
    ''
  ).trim();

  useEffect(() => {
    let isMounted = true;

    const loadPublicRecord = async (quiet = false) => {
      try {
        if (!quiet) {
          setIsLoading(true);
          setError(null);
          setIsExpiredError(false);
        }

        if (paymentRequestRef) {
          const res = await api.getPaymentRequestByRef(paymentRequestRef);
          if (!isMounted) return;
          const pr = res.paymentRequest;
          setPaymentReq(pr);
          if (pr.status === 'Expired') {
            setIsExpiredError(true);
            setError(`Payment request ${pr.reference} expired on ${new Date(pr.expires_at).toLocaleDateString()}.`);
            return;
          }
          setData({
            shareId: pr.reference,
            kind: 'payment_request',
            personId: pr.person_id,
            personName: pr.recipient_name,
            recipientName: pr.recipient_name,
            upiId: pr.recipient_upi_id,
            referenceCode: pr.reference,
            totalGiven: pr.amount,
            totalReturned: pr.status === 'Completed' ? pr.amount : 0,
            netBalance: pr.status === 'Completed' ? 0 : pr.amount,
            currency: pr.currency || 'INR',
            status: pr.status === 'Completed' ? 'settled' : 'receivable',
            note: pr.description,
            expiresAt: pr.expires_at,
            transactions: [],
            createdAt: pr.created_at,
            updatedAt: pr.updated_at
          });
          setError(null);
          return;
        }

        if (shareId) {
          const res = await api.getPublicShare(shareId);
          if (!isMounted) return;
          setData(res);
          setError(null);
        }
      } catch (err: any) {
        if (!isMounted) return;
        if (err?.expired || err?.status === 410) {
          setIsExpiredError(true);
          setError(err.message || 'This shared link has expired.');
          return;
        }

        // Strict offline fallback ONLY when local cache explicitly matches the requested shareId
        if (shareId && !paymentRequestRef) {
          const people = localVault.getPeople();
          const txs = localVault.getTransactions();
          const cleanId = shareId.toLowerCase().trim();
          const p = people.find((item) => item.id.toLowerCase() === cleanId);
          if (p) {
            const pTxs = txs
              .filter((t) => t.person_id === p.id)
              .sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
            const totalGiven = pTxs.reduce((s, t) => (t.transaction_type === 'given' ? s + Number(t.amount || 0) : s), 0) || Number(p.total_given) || 0;
            const totalReturned = pTxs.reduce((s, t) => (t.transaction_type === 'returned' ? s + Number(t.amount || 0) : s), 0) || Number(p.total_returned) || 0;
            const net = totalGiven - totalReturned;
            setData({
              shareId,
              kind: 'ledger',
              personName: p.full_name,
              totalGiven,
              totalReturned,
              netBalance: net,
              currency: 'INR',
              status: net > 0 ? 'receivable' : net < 0 ? 'payable' : 'settled',
              note: 'Offline Statement Cache',
              transactions: pTxs.map((t) => ({
                id: t.id,
                date: t.transaction_date,
                type: t.transaction_type,
                amount: Number(t.amount) || 0,
                category: t.category,
                notes: t.notes || t.purpose || ''
              })),
              createdAt: p.created_at || new Date().toISOString()
            });
            setError(null);
            return;
          }
        }

        setError(err?.message || 'This shared link could not be found or is no longer valid.');
      } finally {
        if (isMounted && !quiet) setIsLoading(false);
      }
    };

    loadPublicRecord(false);
    const interval = setInterval(() => loadPublicRecord(true), 12000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [shareId, paymentRequestRef]);

  useEffect(() => {
    if (!data || !UPI_VPA_REGEX.test(activeUpiId)) {
      setQrCodeDataUrl('');
      return;
    }
    const absNet = Math.abs(Number(data.netBalance) || 0);
    const payeeName = data.recipientName || data.personName || 'Recipient';
    const tr = paymentReq?.reference || data.referenceCode || data.shareId;
    const upiUri = `upi://pay?pa=${encodeURIComponent(activeUpiId)}&pn=${encodeURIComponent(payeeName)}&am=${absNet > 0 ? absNet.toFixed(2) : ''}&cu=INR&tr=${encodeURIComponent(tr)}&tn=${encodeURIComponent(data.note || `Settlement for ${payeeName}`)}`;

    QRCode.toDataURL(upiUri, {
      width: 300,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' }
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch(() => {});
  }, [data, activeUpiId, paymentReq]);

  const currentShareUrl = paymentRequestRef
    ? `${getShareOrigin()}/pay/${encodeURIComponent(paymentRequestRef)}`
    : `${getShareOrigin()}/share/${encodeURIComponent(shareId || data?.shareId || '')}`;

  const handleCopyUpi = async () => {
    if (!activeUpiId) return;
    playTickSound();
    const ok = await copyTextSafe(activeUpiId);
    if (ok) {
      setCopiedUpi(true);
      showToast(`UPI ID copied: ${activeUpiId}`, 'success');
      setTimeout(() => setCopiedUpi(false), 2000);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
            Verifying FinancialFree link...
          </p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white">
        <LiquidGlassCard className="max-w-md w-full p-6 text-center space-y-4 border border-rose-500/30 bg-white/95 dark:bg-slate-900/90 shadow-xl">
          <div className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center ${
            isExpiredError ? 'bg-amber-500/15 text-amber-500' : 'bg-rose-500/15 text-rose-500'
          }`}>
            {isExpiredError ? <Clock size={24} /> : <AlertTriangle size={24} />}
          </div>
          <h2 className="text-lg font-black text-slate-900 dark:text-white">
            {isExpiredError ? 'Link Has Expired' : 'Link Invalid or Unavailable'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {error || 'This share or payment request link is invalid or was revoked.'}
          </p>
          {onBackToApp && (
            <LiquidButton variant="primary" onClick={onBackToApp} className="w-full">
              Open FinancialFree
            </LiquidButton>
          )}
        </LiquidGlassCard>
      </div>
    );
  }

  const net = Number(data.netBalance) || 0;
  const isReceivable = net > 0;
  const isPayable = net < 0;
  const absNet = Math.abs(net);
  const canConfirmOwner = Boolean(user && paymentReq && (user.id === paymentReq.user_id || user.role === 'admin'));
  const canTriggerPay = absNet > 0 && (!paymentReq || (paymentReq.status !== 'Completed' && paymentReq.status !== 'Cancelled' && paymentReq.status !== 'Expired'));

  return (
    <>
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center p-3 sm:p-6 md:p-8">
        <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
          <div className="absolute -top-24 -left-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl" />
          <div className="absolute top-1/2 -right-24 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl" />
        </div>

        <div className="w-full max-w-2xl flex items-center justify-between mb-5 relative z-10">
          <div className="flex items-center gap-2.5">
            <AppLogo size="sm" animate={false} />
            <div>
              <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                <span>FinancialFree</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  v6.5.0 Verified
                </span>
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {paymentReq ? 'Tracked Payment Request' : 'Sanitized Shared Ledger Statement'}
              </p>
            </div>
          </div>

          {onBackToApp && (
            <button
              onClick={onBackToApp}
              className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer px-3 py-1.5 rounded-xl bg-white dark:bg-white/5 border border-slate-300 dark:border-white/10 shadow-xs"
            >
              <ChevronLeft size={14} />
              <span>Open App</span>
            </button>
          )}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-2xl space-y-4 relative z-10"
        >
          <LiquidGlassCard
            variant="primary"
            className="p-5 sm:p-7 border border-slate-200 dark:border-white/15 bg-white/95 dark:bg-slate-900/85 backdrop-blur-2xl shadow-2xl"
          >
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-200 dark:border-white/10">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <ShieldCheck size={14} />
                    <span>{paymentReq ? 'Payment Request' : 'Verified Statement'}</span>
                  </span>
                  {paymentReq && (
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${REQUEST_STATUS_STYLES[paymentReq.status]}`}>
                      Status: {paymentReq.status}
                    </span>
                  )}
                  {data.expiresAt && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                      <Clock size={10} />
                      <span>Expires {new Date(data.expiresAt).toLocaleDateString()}</span>
                    </span>
                  )}
                </div>

                <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                  {data.recipientName || data.personName}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Ref: <strong className="font-mono">{paymentReq?.reference || data.referenceCode || data.shareId}</strong>
                  {data.note ? ` • ${data.note}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIsShareSheetOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5 cursor-pointer border border-slate-300 dark:border-white/10"
                >
                  <Share2 size={13} />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playTickSound();
                    exportPublicSharePdf(data);
                    showToast('Statement PDF downloaded.', 'success');
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shadow-md shadow-emerald-600/20"
                >
                  <FileText size={13} />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            {/* Balance / Amount Summary */}
            {paymentReq ? (
              <div className="my-5 p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300">Requested Amount</div>
                  <div className="text-2xl sm:text-3xl font-black font-mono text-slate-900 dark:text-white mt-0.5">
                    ₹{Number(paymentReq.amount).toLocaleString('en-IN')}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{paymentReq.description}</p>
                </div>
                {canTriggerPay && (
                  <button
                    type="button"
                    onClick={() => setIsUpiModalOpen(true)}
                    className="px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 cursor-pointer"
                  >
                    <Smartphone size={16} />
                    <span>Pay via UPI App</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-5">
                <div className="p-4 rounded-2xl bg-blue-50/90 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-400">
                    <ArrowUpRight size={15} />
                    <span>Money Given</span>
                  </div>
                  <div className="text-xl font-black font-mono">₹{Number(data.totalGiven).toLocaleString('en-IN')}</div>
                </div>

                <div className="p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    <ArrowDownLeft size={15} />
                    <span>Money Taken</span>
                  </div>
                  <div className="text-xl font-black font-mono">₹{Number(data.totalReturned).toLocaleString('en-IN')}</div>
                </div>

                <div className={`p-4 rounded-2xl border space-y-1 ${
                  isReceivable
                    ? 'bg-emerald-50/90 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/30'
                    : isPayable
                    ? 'bg-rose-50/90 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/30'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-white/10'
                }`}>
                  <div className="text-xs font-bold">
                    {isReceivable ? 'Receivable Balance' : isPayable ? 'Payable Balance' : 'Settled Balance'}
                  </div>
                  <div className="text-xl font-black font-mono">₹{absNet.toLocaleString('en-IN')}</div>
                </div>
              </div>
            )}

            {/* Safe UPI Handoff Box */}
            {canTriggerPay && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-white/10 space-y-3 mb-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <QrCode size={16} className="text-emerald-600 dark:text-emerald-400" />
                      <span>Pay via Compatible UPI Application</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Confirm recipient &amp; amount before launching Google Pay, PhonePe, Paytm, or BHIM.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {activeUpiId && (
                      <button
                        type="button"
                        onClick={handleCopyUpi}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/10 border border-slate-300 dark:border-white/10 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        {copiedUpi ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                        <span>{copiedUpi ? 'Copied VPA' : activeUpiId}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsUpiModalOpen(true)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <Smartphone size={14} />
                      <span>Pay UPI</span>
                    </button>
                  </div>
                </div>

                {qrCodeDataUrl && (
                  <div className="flex items-center gap-4 pt-2">
                    <div className="p-2 bg-white rounded-xl border border-slate-200 shrink-0">
                      <img src={qrCodeDataUrl} alt="UPI QR Code" className="w-28 h-28 object-contain" />
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Scan with any NPCI UPI app, or click <strong>Pay UPI</strong> to review details and launch your installed app safely.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Itemized Transactions */}
            {!paymentReq && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Itemized Transactions ({data.transactions?.length || 0})
                </h3>
                {data.transactions && data.transactions.length > 0 ? (
                  <div className="divide-y divide-slate-200 dark:divide-white/5 rounded-2xl bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/5 overflow-hidden">
                    {data.transactions.map((tx, idx) => (
                      <div key={tx.id || idx} className="p-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                            tx.type === 'given'
                              ? 'bg-blue-500/20 text-blue-700 dark:text-blue-400'
                              : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                          }`}>
                            {tx.type === 'given' ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              {tx.notes || (tx.type === 'given' ? 'Money Given' : 'Money Returned')}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                              <Calendar size={12} />
                              <span>{tx.date}</span>
                            </div>
                          </div>
                        </div>
                        <div className={`text-sm font-black font-mono ${
                          tx.type === 'given' ? 'text-blue-700 dark:text-blue-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}>
                          {tx.type === 'given' ? '+' : '-'}₹{Number(tx.amount).toLocaleString('en-IN')}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-5 rounded-2xl bg-slate-100 dark:bg-black/20 border border-slate-200 dark:border-white/5 text-center text-xs text-slate-600 dark:text-slate-400">
                    Statement summarizes net balances without exposing private contact details.
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-white/5 text-center text-[11px] text-slate-500 dark:text-slate-400">
              Sanitized Public Link • Never collects UPI PIN or banking OTPs • Powered by FinancialFree v6.5.0
            </div>
          </LiquidGlassCard>
        </motion.div>
      </div>

      <ShareSheetModal
        isOpen={isShareSheetOpen}
        onClose={() => setIsShareSheetOpen(false)}
        title={paymentReq ? `Payment Request ${paymentReq.reference}` : `Statement: ${data.personName}`}
        text={
          paymentReq
            ? `${paymentReq.recipient_name} requested ₹${Number(paymentReq.amount).toLocaleString('en-IN')} (${paymentReq.description}).`
            : `Verified statement summary for ${data.personName}:`
        }
        url={currentShareUrl}
        expiresAt={data.expiresAt}
      />

      <UpiPreHandoffModal
        isOpen={isUpiModalOpen}
        onClose={() => setIsUpiModalOpen(false)}
        recipientName={data.recipientName || data.personName}
        initialUpiId={activeUpiId}
        amount={absNet}
        description={data.note || `Settlement for ${data.personName}`}
        requestReference={paymentReq?.reference || data.referenceCode}
        canConfirmCompleted={canConfirmOwner}
        onStatusUpdated={(nextStatus) => {
          if (paymentReq) {
            setPaymentReq({ ...paymentReq, status: nextStatus });
          }
        }}
      />
    </>
  );
};
