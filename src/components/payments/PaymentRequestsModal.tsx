import React, { useState, useEffect } from 'react';
import {
  X,
  HandCoins,
  Plus,
  History,
  Share2,
  Smartphone,
  Ban,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertCircle
} from 'lucide-react';
import { PaymentRequest, PaymentRequestStatus, Person } from '../../types';
import { api, getShareOrigin } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ShareSheetModal } from '../ui/ShareSheetModal';
import { UpiPreHandoffModal, UPI_VPA_REGEX } from './UpiPreHandoffModal';
import { playTickSound } from '../../lib/soundEffects';

export interface PaymentRequestsModalProps {
  isOpen: boolean;
  onClose: () => void;
  people?: Person[];
  initialPerson?: Person | null;
}

const STATUS_BADGES: Record<PaymentRequestStatus, string> = {
  Pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  Processing: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  Completed: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  Cancelled: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30',
  Expired: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  Failed: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  Unverified: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30'
};

export const PaymentRequestsModal: React.FC<PaymentRequestsModalProps> = ({
  isOpen,
  onClose,
  people = [],
  initialPerson = null
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'create' | 'history'>('create');
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'All' | PaymentRequestStatus>('All');

  // Create form state
  const [selectedPersonId, setSelectedPersonId] = useState<string>('');
  const [recipientName, setRecipientName] = useState<string>(user?.name || '');
  const [payerName, setPayerName] = useState<string>('');
  const [recipientPhone, setRecipientPhone] = useState<string>('');
  const [recipientUpiId, setRecipientUpiId] = useState<string>(() => {
    try {
      return user?.upi_id || localStorage.getItem('ff_user_receiving_upi') || '';
    } catch {
      return user?.upi_id || '';
    }
  });
  const [amount, setAmount] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [expiresInDays, setExpiresInDays] = useState<number>(7);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => `ffreq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Share / UPI Modals
  const [shareTarget, setShareTarget] = useState<PaymentRequest | null>(null);
  const [upiTarget, setUpiTarget] = useState<PaymentRequest | null>(null);

  const loadHistory = async () => {
    setIsLoadingHistory(true);
    try {
      const res = await api.getPaymentRequests();
      setRequests(res.paymentRequests || []);
    } catch (err: any) {
      console.warn('Unable to load payment requests:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    loadHistory();
    setIdempotencyKey(`ffreq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    setRecipientName(user?.name || 'FinancialFree User');
    if (user?.upi_id && !recipientUpiId) {
      setRecipientUpiId(user.upi_id);
    }
    if (initialPerson) {
      setSelectedPersonId(initialPerson.id);
      setPayerName(initialPerson.full_name);
      setRecipientPhone(initialPerson.phone || '');
      const bal = Math.abs(Number(initialPerson.net_balance ?? initialPerson.remaining_balance) || 0);
      if (bal > 0) setAmount(String(bal));
      setDescription(`Settlement payment from ${initialPerson.full_name}`);
    }
  }, [isOpen, initialPerson, user?.name, user?.upi_id]);

  if (!isOpen) return null;

  const handleSelectPerson = (pid: string) => {
    setSelectedPersonId(pid);
    const p = people.find((item) => item.id === pid);
    if (p) {
      setPayerName(p.full_name);
      setRecipientPhone(p.phone || '');
      const bal = Math.abs(Number(p.net_balance ?? p.remaining_balance) || 0);
      if (bal > 0) setAmount(String(bal));
      setDescription(`Payment request for ${p.full_name}`);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const numericAmt = Number(amount);
    if (!numericAmt || numericAmt <= 0) {
      showToast('Enter a positive payment amount.', 'error');
      return;
    }
    if (recipientUpiId.trim() && !UPI_VPA_REGEX.test(recipientUpiId.trim())) {
      showToast('Enter a valid receiving UPI ID (e.g. name@okaxis) or clear the field.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      if (recipientUpiId.trim()) {
        localStorage.setItem('ff_user_receiving_upi', recipientUpiId.trim());
      }
      const res = await api.createPaymentRequest({
        personId: selectedPersonId || undefined,
        recipientName: recipientName.trim() || user?.name || 'FinancialFree User',
        recipientPhone: recipientPhone.trim() || undefined,
        recipientUpiId: recipientUpiId.trim() || undefined,
        payerName: payerName.trim() || undefined,
        amount: numericAmt,
        currency: 'INR',
        description: description.trim() || 'FinancialFree Payment Request',
        expiresInDays,
        idempotencyKey
      });
      showToast(`Created payment request ${res.paymentRequest.reference}`, 'success');
      setIdempotencyKey(`ffreq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      await loadHistory();
      setTab('history');
      setShareTarget(res.paymentRequest);
    } catch (err: any) {
      showToast(err.message || 'Failed to create payment request.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = async (reqItem: PaymentRequest) => {
    playTickSound();
    try {
      await api.cancelPaymentRequest(reqItem.reference, 'Cancelled by request owner');
      showToast(`Cancelled request ${reqItem.reference}.`, 'info');
      loadHistory();
    } catch (err: any) {
      showToast(err.message || 'Unable to cancel request.', 'error');
    }
  };

  const handleConfirmCompleted = async (reqItem: PaymentRequest) => {
    playTickSound();
    try {
      await api.updatePaymentRequestStatus(reqItem.reference, {
        status: 'Completed',
        statusNote: 'Confirmed received by request creator'
      });
      showToast(`Request ${reqItem.reference} marked Completed.`, 'success');
      loadHistory();
    } catch (err: any) {
      showToast(err.message || 'Unable to confirm completion.', 'error');
    }
  };

  const filteredRequests = statusFilter === 'All'
    ? requests
    : requests.filter((r) => r.status === statusFilter);

  const shareUrlFor = (reqItem: PaymentRequest) =>
    `${getShareOrigin()}/pay/${encodeURIComponent(reqItem.reference)}`;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-150"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-2xl rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70 dark:border-white/10 bg-emerald-500/10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-500 text-white flex items-center justify-center shadow-md shadow-emerald-500/25">
                <HandCoins size={20} />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white leading-tight">
                  Payment Requests & Tracked Links
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Expiring references, safe UPI confirmation & live status tracking
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Sub-navigation tabs */}
          <div className="p-2 bg-slate-100/80 dark:bg-slate-800/60 border-b border-slate-200/60 dark:border-white/5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                tab === 'create'
                  ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/25'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Plus size={14} />
              <span>Create Request</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('history');
                loadHistory();
              }}
              className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                tab === 'history'
                  ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/25'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <History size={14} />
              <span>Request History ({requests.length})</span>
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-4">
            {tab === 'create' ? (
              <form onSubmit={handleCreate} className="space-y-3.5">
                {people.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Link Ledger Contact (Optional)
                    </label>
                    <select
                      value={selectedPersonId}
                      onChange={(e) => handleSelectPerson(e.target.value)}
                      className="w-full px-3 py-2.5 text-xs rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-semibold"
                    >
                      <option value="">-- Custom Payment Request --</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} (Bal: ₹{Math.abs(Number(p.net_balance ?? p.remaining_balance) || 0).toLocaleString('en-IN')})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Your Receiving Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Your name shown to payer"
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Your Receiving UPI ID (VPA)
                    </label>
                    <input
                      type="text"
                      value={recipientUpiId}
                      onChange={(e) => setRecipientUpiId(e.target.value)}
                      placeholder="e.g. name@okaxis or mobile@ybl"
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Amount (₹) *
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="1500"
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 text-emerald-600 dark:text-emerald-400 font-black"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Payer Name
                    </label>
                    <input
                      type="text"
                      value={payerName}
                      onChange={(e) => setPayerName(e.target.value)}
                      placeholder="Who will pay?"
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Expires After
                    </label>
                    <select
                      value={expiresInDays}
                      onChange={(e) => setExpiresInDays(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-semibold"
                    >
                      <option value={1}>24 Hours</option>
                      <option value={3}>3 Days</option>
                      <option value={7}>7 Days</option>
                      <option value={30}>30 Days</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Payment Description *
                  </label>
                  <input
                    type="text"
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g. Monthly ledger settlement or invoice share"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-white/10 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <AlertCircle size={14} className="text-emerald-500 shrink-0" />
                  <span>Each request receives a unique tamper-resistant reference and never auto-completes just from opening the link.</span>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 disabled:opacity-50 text-white text-xs sm:text-sm font-black shadow-lg shadow-emerald-500/25 cursor-pointer transition-all"
                >
                  {isSubmitting ? 'Creating Secure Request...' : 'Generate Tracked Payment Request'}
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {(['All', 'Pending', 'Processing', 'Unverified', 'Completed', 'Cancelled', 'Expired', 'Failed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                          statusFilter === st
                            ? 'bg-emerald-500 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={loadHistory}
                    className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="Refresh request history"
                  >
                    <RefreshCw size={14} className={isLoadingHistory ? 'animate-spin' : ''} />
                  </button>
                </div>

                {filteredRequests.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-white/10 text-xs text-slate-500">
                    No payment requests found for this filter.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredRequests.map((reqItem) => {
                      const canAct = reqItem.status === 'Pending' || reqItem.status === 'Processing' || reqItem.status === 'Unverified';
                      return (
                        <div
                          key={reqItem.id}
                          className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/10 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-black text-slate-900 dark:text-white">
                                  {reqItem.payer_name ? `From ${reqItem.payer_name}` : reqItem.recipient_name}
                                </span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_BADGES[reqItem.status]}`}>
                                  {reqItem.status}
                                </span>
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                                {reqItem.reference} • {reqItem.recipient_upi_id || 'VPA entered by payer'}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">
                                ₹{Number(reqItem.amount).toLocaleString('en-IN')}
                              </div>
                              <div className="text-[10px] text-slate-400 flex items-center justify-end gap-1">
                                <Clock size={10} />
                                <span>Exp {new Date(reqItem.expires_at).toLocaleDateString()}</span>
                              </div>
                            </div>
                          </div>

                          <p className="text-xs text-slate-600 dark:text-slate-300">{reqItem.description}</p>

                          <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            <button
                              type="button"
                              onClick={() => setShareTarget(reqItem)}
                              className="px-2.5 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Share2 size={12} />
                              <span>Share Link</span>
                            </button>
                            {canAct && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setUpiTarget(reqItem)}
                                  className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Smartphone size={12} />
                                  <span>Pay UPI</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmCompleted(reqItem)}
                                  className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <CheckCircle2 size={12} />
                                  <span>Confirm Paid</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCancel(reqItem)}
                                  className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Ban size={12} />
                                  <span>Cancel</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {shareTarget && (
        <ShareSheetModal
          isOpen={true}
          onClose={() => setShareTarget(null)}
          title={`Payment Request ${shareTarget.reference}`}
          text={`${shareTarget.recipient_name} requested ₹${Number(shareTarget.amount).toLocaleString('en-IN')} (${shareTarget.description}).`}
          url={shareUrlFor(shareTarget)}
          badgeLabel={`Ref ${shareTarget.reference} • ${shareTarget.status}`}
          expiresAt={shareTarget.expires_at}
          phoneHint={shareTarget.recipient_phone}
        />
      )}

      {upiTarget && (
        <UpiPreHandoffModal
          isOpen={true}
          onClose={() => setUpiTarget(null)}
          recipientName={upiTarget.recipient_name}
          initialUpiId={upiTarget.recipient_upi_id}
          amount={upiTarget.amount}
          description={upiTarget.description}
          requestReference={upiTarget.reference}
          canConfirmCompleted={true}
          onStatusUpdated={() => loadHistory()}
        />
      )}
    </>
  );
};
