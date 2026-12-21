import React, { useState } from 'react';
import {
  X,
  Share2,
  Copy,
  Check,
  MessageCircle,
  Send,
  MessageSquare,
  Mail,
  ShieldCheck,
  Clock,
  ExternalLink
} from 'lucide-react';
import { shareViaNativeSheet, copyTextSafe } from '../../lib/notifications';
import { useToast } from '../../context/ToastContext';
import { playTickSound } from '../../lib/soundEffects';

export interface ShareSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  text: string;
  url: string;
  badgeLabel?: string;
  expiresAt?: string;
  phoneHint?: string;
}

export const ShareSheetModal: React.FC<ShareSheetModalProps> = ({
  isOpen,
  onClose,
  title,
  text,
  url,
  badgeLabel = 'Sanitized Link • No Private Vaults Exposed',
  expiresAt,
  phoneHint
}) => {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const fullMessage = url ? `${text}\n\n${url}` : text;
  const cleanPhone = (phoneHint || '').replace(/[^0-9]/g, '');

  const handleCopy = async () => {
    playTickSound();
    const ok = await copyTextSafe(url || fullMessage);
    if (ok) {
      setCopied(true);
      showToast('Share link copied to clipboard.', 'success');
      setTimeout(() => setCopied(false), 2000);
    } else {
      showToast('Unable to copy link on this browser.', 'error');
    }
  };

  const handleNativeSystemShare = async () => {
    playTickSound();
    const res = await shareViaNativeSheet({ title, text, url });
    if (res === 'shared') {
      showToast('Opened system Share Sheet.', 'success');
      onClose();
    } else if (res === 'copied') {
      showToast('System share unavailable — copied link instead.', 'info');
    }
  };

  const handleWhatsApp = () => {
    playTickSound();
    const waUrl = cleanPhone.length >= 10
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(fullMessage)}`
      : `https://wa.me/?text=${encodeURIComponent(fullMessage)}`;
    window.location.href = waUrl;
    showToast('Opening WhatsApp...', 'info');
  };

  const handleTelegram = () => {
    playTickSound();
    const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(url || 'https://financialsfree.vercel.app')}&text=${encodeURIComponent(text)}`;
    window.location.href = tgUrl;
    showToast('Opening Telegram...', 'info');
  };

  const handleSms = () => {
    playTickSound();
    const smsPhone = cleanPhone.length >= 10 ? cleanPhone : '';
    const smsUrl = smsPhone
      ? `sms:${smsPhone}?body=${encodeURIComponent(fullMessage)}`
      : `sms:?body=${encodeURIComponent(fullMessage)}`;
    window.location.href = smsUrl;
    showToast('Opening Messages...', 'info');
  };

  const handleEmail = () => {
    playTickSound();
    const mailUrl = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(fullMessage)}`;
    window.location.href = mailUrl;
    showToast('Opening Email composer...', 'info');
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70 dark:border-white/10 bg-emerald-500/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-md shadow-emerald-500/25">
              <Share2 size={18} />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                {title}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Verified FinancialFree Link Sharing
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

        <div className="p-5 space-y-4">
          {/* Security & Expiry Badges */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[11px] font-bold">
              <ShieldCheck size={12} />
              <span>{badgeLabel}</span>
            </span>
            {expiresAt && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 text-[11px] font-bold">
                <Clock size={12} />
                <span>Expires {new Date(expiresAt).toLocaleDateString()}</span>
              </span>
            )}
          </div>

          {/* Link Copy Box */}
          <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 space-y-2">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Verified App Link
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={url}
                className="flex-1 px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 font-mono select-all"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm transition-colors"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>

          {/* Native System Share Sheet Primary CTA */}
          <button
            type="button"
            onClick={handleNativeSystemShare}
            className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 cursor-pointer transition-all"
          >
            <Share2 size={16} />
            <span>Open Android / System Share Sheet</span>
          </button>

          {/* Direct App Channel Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleWhatsApp}
              className="p-2.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-bold flex flex-col items-center gap-1 cursor-pointer transition-colors"
            >
              <MessageCircle size={17} />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={handleTelegram}
              className="p-2.5 rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-xs font-bold flex flex-col items-center gap-1 cursor-pointer transition-colors"
            >
              <Send size={17} />
              <span>Telegram</span>
            </button>
            <button
              type="button"
              onClick={handleSms}
              className="p-2.5 rounded-2xl bg-blue-500/15 hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-500/30 text-xs font-bold flex flex-col items-center gap-1 cursor-pointer transition-colors"
            >
              <MessageSquare size={17} />
              <span>Messages</span>
            </button>
            <button
              type="button"
              onClick={handleEmail}
              className="p-2.5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-bold flex flex-col items-center gap-1 cursor-pointer transition-colors"
            >
              <Mail size={17} />
              <span>Email</span>
            </button>
          </div>

          {url && (
            <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Supports installed app links + web fallback</span>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                <span>Preview</span>
                <ExternalLink size={11} />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
