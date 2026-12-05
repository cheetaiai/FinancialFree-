import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ShieldCheck,
  Smartphone,
  AlertTriangle,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Clock,
  HelpCircle,
  ArrowRight
} from 'lucide-react';
import { PaymentRequestStatus } from '../../types';
import { api } from '../../lib/api';
import { getAndroidBridge } from '../../lib/notifications';
import { useToast } from '../../context/ToastContext';
import { playTickSound } from '../../lib/soundEffects';

export const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export interface UpiPreHandoffModalProps {
  isOpen: boolean;
  onClose: () => void;
  recipientName: string;
  initialUpiId?: string;
  amount: number;
  description: string;
  requestReference?: string;
  canConfirmCompleted?: boolean;
  onStatusUpdated?: (status: PaymentRequestStatus, detail?: string) => void;
}

type HandoffStage = 'confirm' | 'awaiting_return' | 'returned';

const UPI_APPS = [
  { id: '', label: 'System Chooser (Recommended)', accent: 'from-emerald-500 to-teal-500' },
  { id: 'com.google.android.apps.nbu.paisa.user', label: 'Google Pay', accent: 'from-blue-600 to-indigo-600' },
  { id: 'com.phonepe.app', label: 'PhonePe', accent: 'from-purple-600 to-violet-600' },
  { id: 'net.one97.paytm', label: 'Paytm', accent: 'from-cyan-600 to-sky-600' },
  { id: 'in.org.npci.upiapp', label: 'BHIM UPI', accent: 'from-orange-500 to-amber-500' }
];

export const UpiPreHandoffModal: React.FC<UpiPreHandoffModalProps> = ({
  isOpen,
  onClose,
  recipientName,
  initialUpiId = '',
  amount,
  description,
  requestReference,
  canConfirmCompleted = false,
  onStatusUpdated
}) => {
  const { showToast } = useToast();
  const [upiId, setUpiId] = useState(initialUpiId);
  const [selectedPkg, setSelectedPkg] = useState('');
  const [stage, setStage] = useState<HandoffStage>('confirm');
  const stageRef = useRef<HandoffStage>('confirm');
  const [trackedStatus, setTrackedStatus] = useState<PaymentRequestStatus>('Pending');
  const [nativeNote, setNativeNote] = useState<string>('');
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  useEffect(() => {
    if (isOpen) {
      setUpiId(initialUpiId || '');
      setSelectedPkg('');
      setStage('confirm');
      setTrackedStatus('Pending');
      setNativeNote('');
    }
  }, [isOpen, initialUpiId]);

  const cleanUpi = upiId.trim();
  const isValidUpi = UPI_VPA_REGEX.test(cleanUpi);
  const cleanAmount = Number(amount) || 0;

  const buildUpiUri = () => {
    const tr = requestReference || `FFPR${Date.now()}`;
    const tn = description.trim() || `Settlement for ${recipientName}`;
    return `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(recipientName || 'Recipient')}&am=${cleanAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(tn)}&tr=${encodeURIComponent(tr)}`;
  };

  const syncRemoteStatus = async (status: PaymentRequestStatus, extra?: { upiResponseCode?: string; statusNote?: string }) => {
    setTrackedStatus(status);
    onStatusUpdated?.(status, extra?.statusNote);
    if (!requestReference) return;
    try {
      setIsUpdating(true);
      await api.updatePaymentRequestStatus(requestReference, {
        status,
        upiAppPackage: selectedPkg || undefined,
        upiResponseCode: extra?.upiResponseCode,
        statusNote: extra?.statusNote
      });
    } catch (err) {
      console.warn('Payment status sync note:', err);
    } finally {
      setIsUpdating(false);
    }
  };

  // Listen for native Android return events and browser visibility resume
  useEffect(() => {
    if (!isOpen || stage !== 'awaiting_return') return;

    const handleUpiReturn = (e: Event) => {
      const detail = (e as CustomEvent)?.detail || {};
      const normalizedStatus = String(detail.status || 'UNVERIFIED').trim().toUpperCase();
      const responseText = String(detail.rawResponse || detail.response || detail.message || '');
      stageRef.current = 'returned';
      setStage('returned');

      if (normalizedStatus === 'CANCELLED' || normalizedStatus === 'CANCELED') {
        setNativeNote('Cancelled in external UPI app or user backed out.');
        syncRemoteStatus('Cancelled', { statusNote: responseText || 'User cancelled in UPI app' });
      } else if (normalizedStatus === 'FAILURE' || normalizedStatus === 'FAILED') {
        setNativeNote(responseText || 'External UPI app reported a failed transaction.');
        syncRemoteStatus('Failed', { statusNote: responseText || 'UPI app reported failure' });
      } else {
        setNativeNote(
          responseText
            ? `Returned from UPI app (${responseText}). Payment remains Unverified until confirmed by recipient or gateway.`
            : 'Returned from UPI app. Status is Unverified until verified.'
        );
        syncRemoteStatus('Unverified', {
          upiResponseCode: detail.responseCode || (normalizedStatus === 'SUBMITTED' ? 'SUBMITTED_UNVERIFIED' : normalizedStatus),
          statusNote: responseText || 'Returned from UPI handoff without provider signature'
        });
      }
    };

    const handleUpiError = (e: Event) => {
      const detail = (e as CustomEvent)?.detail || {};
      const reason = String(detail.reason || '');
      const fallbackMsg =
        reason === 'invalid_uri'
          ? 'The UPI payment URI is invalid or missing a payee address.'
          : reason === 'launch_failed'
            ? 'Unable to hand off to the selected UPI payment application.'
            : 'No compatible UPI payment app is installed on this device.';
      const msg = String(detail.message || fallbackMsg);
      stageRef.current = 'returned';
      setStage('returned');
      setNativeNote(msg);
      syncRemoteStatus('Failed', { statusNote: msg });
      showToast(msg, 'error');
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && stageRef.current === 'awaiting_return') {
        // Give native ActivityResult bridge event 400ms to arrive first
        setTimeout(() => {
          if (stageRef.current === 'awaiting_return') {
            stageRef.current = 'returned';
            setStage('returned');
            setNativeNote('Returned to FinancialFree. Select your actual outcome below — link launch alone never marks a payment complete.');
            syncRemoteStatus('Unverified', { statusNote: 'Returned from external UPI app awaiting verification' });
          }
        }, 400);
      }
    };

    window.addEventListener('financialfree_upi_return', handleUpiReturn as EventListener);
    window.addEventListener('financialfree_upi_error', handleUpiError as EventListener);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('financialfree_upi_return', handleUpiReturn as EventListener);
      window.removeEventListener('financialfree_upi_error', handleUpiError as EventListener);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isOpen, stage, requestReference, selectedPkg]);

  if (!isOpen) return null;

  const handleLaunchUpi = async () => {
    playTickSound();
    if (cleanAmount <= 0) {
      showToast('Enter a valid positive amount before launching UPI.', 'error');
      return;
    }
    if (!isValidUpi) {
      showToast('Enter a valid UPI ID (e.g. name@okaxis or mobile@ybl).', 'error');
      return;
    }

    const uri = buildUpiUri();
    await syncRemoteStatus('Processing', { statusNote: 'UPI handoff initiated after user confirmation' });
    setStage('awaiting_return');

    const bridge = getAndroidBridge();
    if (bridge && typeof bridge.openUpiIntent === 'function') {
      try {
        const launched = bridge.openUpiIntent(uri, selectedPkg);
        if (!launched) {
          setStage('returned');
          const msg = 'No compatible UPI app could open this request on this device.';
          setNativeNote(msg);
          await syncRemoteStatus('Failed', { statusNote: msg });
          showToast(msg, 'error');
        }
        return;
      } catch (err: any) {
        setStage('returned');
        const msg = err?.message || 'Unable to launch native UPI chooser.';
        setNativeNote(msg);
        await syncRemoteStatus('Failed', { statusNote: msg });
        showToast(msg, 'error');
        return;
      }
    }

    // Standard Android browser / mobile WebView fallback
    window.location.href = uri;
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70 dark:border-white/10 bg-emerald-500/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/25">
              <Smartphone size={18} />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                {stage === 'confirm'
                  ? 'Confirm UPI Payment Handoff'
                  : stage === 'awaiting_return'
                  ? 'Waiting for UPI App Return'
                  : 'UPI Payment Return Status'}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Verified Intent Chooser • FinancialFree v6.5.0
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

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Summary Box */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Recipient</span>
              <span className="text-xs font-black text-slate-900 dark:text-white">{recipientName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Amount</span>
              <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono">
                ₹{cleanAmount.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
              </span>
            </div>
            {requestReference && (
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Reference</span>
                <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">{requestReference}</span>
              </div>
            )}
            <div className="pt-1 border-t border-slate-200/70 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300">
              Note: {description || 'Ledger settlement'}
            </div>
          </div>

          {stage === 'confirm' && (
            <>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Recipient UPI ID (VPA)
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g. username@okhdfcbank or 9876543210@ybl"
                  className={`w-full px-3.5 py-2.5 text-xs rounded-xl bg-white dark:bg-slate-950 border font-mono font-bold text-slate-900 dark:text-white ${
                    !cleanUpi || isValidUpi
                      ? 'border-slate-200 dark:border-white/15'
                      : 'border-rose-500/70'
                  }`}
                />
                {!cleanUpi && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                    Enter the recipient&apos;s verified UPI ID before opening your payment app.
                  </p>
                )}
                {cleanUpi && !isValidUpi && (
                  <p className="text-[11px] text-rose-500 mt-1">
                    UPI ID must look like <span className="font-mono">handle@bank</span>.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Choose UPI Application
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {UPI_APPS.map((appItem) => (
                    <button
                      key={appItem.id || 'chooser'}
                      type="button"
                      onClick={() => {
                        playTickSound();
                        setSelectedPkg(appItem.id);
                      }}
                      className={`px-3 py-2 rounded-xl text-[11px] font-bold border text-left transition-all cursor-pointer ${
                        selectedPkg === appItem.id
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
                      } ${appItem.id === '' ? 'col-span-2' : ''}`}
                    >
                      {appItem.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-start gap-2.5 text-[11px] text-slate-700 dark:text-slate-300">
                <ShieldCheck size={16} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <span>
                  FinancialFree hands off securely to your installed UPI app. <strong>Never enter your UPI PIN, bank password, or OTP inside this screen.</strong>
                </span>
              </div>

              <button
                type="button"
                disabled={!isValidUpi || cleanAmount <= 0}
                onClick={handleLaunchUpi}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 cursor-pointer transition-all"
              >
                <span>Open Compatible UPI App</span>
                <ArrowRight size={16} />
              </button>
            </>
          )}

          {stage === 'awaiting_return' && (
            <div className="space-y-3 text-center py-2">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 mx-auto flex items-center justify-center">
                <Clock size={24} className="animate-pulse" />
              </div>
              <div>
                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                  Handoff Active ({trackedStatus})
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Complete or cancel your payment inside the UPI app. If your device didn&apos;t open a UPI app automatically, choose an option below.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setStage('returned');
                    setNativeNote('Marked as cancelled before completion.');
                    syncRemoteStatus('Cancelled', { statusNote: 'User cancelled UPI payment' });
                  }}
                  className="py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Mark Cancelled
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStage('returned');
                    setNativeNote('Marked as Unverified pending recipient or bank confirmation.');
                    syncRemoteStatus('Unverified', { statusNote: 'User reported submitted UPI payment (unverified)' });
                  }}
                  className="py-2.5 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  Returned from UPI App
                </button>
              </div>
            </div>
          )}

          {stage === 'returned' && (
            <div className="space-y-3">
              <div className={`p-3.5 rounded-2xl border flex items-start gap-2.5 text-xs ${
                trackedStatus === 'Completed'
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                  : trackedStatus === 'Failed' || trackedStatus === 'Cancelled'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
                  : 'bg-amber-500/15 border-amber-500/30 text-amber-800 dark:text-amber-300'
              }`}>
                {trackedStatus === 'Completed' ? (
                  <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
                ) : trackedStatus === 'Failed' || trackedStatus === 'Cancelled' ? (
                  <XCircle size={18} className="shrink-0 mt-0.5" />
                ) : (
                  <HelpCircle size={18} className="shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-black">Current Status: {trackedStatus}</div>
                  <p className="mt-0.5 text-[11px] opacity-90">{nativeNote}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => syncRemoteStatus('Unverified', { statusNote: 'Submitted in UPI app — awaiting verification' })}
                  className="py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-xs font-bold cursor-pointer"
                >
                  Keep Unverified
                </button>
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => syncRemoteStatus('Cancelled', { statusNote: 'Cancelled after handoff' })}
                  className="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Mark Cancelled
                </button>
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => syncRemoteStatus('Failed', { statusNote: 'Failed in UPI app' })}
                  className="py-2 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-xs font-bold cursor-pointer"
                >
                  Mark Failed
                </button>
                {canConfirmCompleted ? (
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => syncRemoteStatus('Completed', { statusNote: 'Verified by payment request owner' })}
                    className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Confirm Received
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStage('confirm')}
                    className="py-2 px-3 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-500/30 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ExternalLink size={12} />
                    <span>Retry UPI App</span>
                  </button>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <AlertTriangle size={14} className="text-amber-500 shrink-0" />
                <span>Unverified UPI intents are never auto-marked Completed until confirmed by the recipient or an authorized payment provider.</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
