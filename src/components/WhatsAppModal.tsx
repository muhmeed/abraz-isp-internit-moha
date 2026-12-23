import { useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, X } from 'lucide-react';
import type { SubscriberItem, SystemSettings } from '../types.ts';
import {
  buildWhatsAppClickToChatUrl,
  buildWhatsAppMessage,
  detectWhatsAppMessageType,
  normalizeIraqiPhone,
} from '../utils/whatsapp.ts';
import { authFetch } from '../lib/firebase.ts';

interface WhatsAppModalProps {
  subscriber: SubscriberItem;
  settings: SystemSettings | null;
  onClose: () => void;
  onLogged?: () => void;
}

export function WhatsAppModal({ subscriber, settings, onClose, onLogged }: WhatsAppModalProps) {
  const input = {
    subscriberName: subscriber.fullName,
    subscriberNumber: subscriber.subscriberNumber,
    region: subscriber.region,
    towerName: subscriber.towerName,
    packageName: subscriber.packageName,
    startDate: subscriber.startDate,
    endDate: subscriber.endDate,
    monthlyPriceIqd: subscriber.monthlyPriceIqd,
    totalDueIqd: subscriber.totalDueIqd,
    totalPaidIqd: subscriber.totalPaidIqd,
    remainingIqd: subscriber.remainingIqd,
    serviceStatus: subscriber.serviceStatus,
    businessName: settings?.businessName,
  };

  const [messageType, setMessageType] = useState<'active' | 'expiring' | 'expired' | 'debt' | 'receipt'>(
    detectWhatsAppMessageType(input),
  );
  const [messageText, setMessageText] = useState(() => buildWhatsAppMessage(input));
  const [logging, setLogging] = useState(false);
  const [copied, setCopied] = useState(false);

  const normalizedPhone = normalizeIraqiPhone(subscriber.phone);

  const switchTemplate = (type: 'active' | 'expiring' | 'expired' | 'debt' | 'receipt') => {
    setMessageType(type);
    setMessageText(buildWhatsAppMessage(input, type));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleOpenWhatsApp = async () => {
    setLogging(true);
    try {
      await authFetch(`/api/subscribers/${subscriber.id}/whatsapp-log`, {
        method: 'POST',
        body: JSON.stringify({
          phoneUsed: normalizedPhone,
          messageType,
          messageBody: messageText,
        }),
      });
      if (onLogged) onLogged();
    } catch (err) {
      console.error('Failed to log WhatsApp open event:', err);
    } finally {
      setLogging(false);
    }

    const url = buildWhatsAppClickToChatUrl(subscriber.phone, messageText);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إرسال تفاصيل الاشتراك عبر WhatsApp"
    >
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 max-w-xl w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                إرسال واتساب — {subscriber.fullName}
              </h3>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums" dir="ltr">
                +{normalizedPhone}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة WhatsApp"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Quick template selector */}
          <div className="flex gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto">
            {[
              { id: 'active', label: 'تأكيد اشتراك' },
              { id: 'receipt', label: 'وصل دفعة' },
              { id: 'debt', label: 'تذكير دين' },
              { id: 'expiring', label: 'قريب الانتهاء' },
              { id: 'expired', label: 'منتهي' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTemplate(t.id as 'active' | 'expiring' | 'expired' | 'debt' | 'receipt')}
                className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  messageType === t.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="wa-message-editor"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                الرسالة الجاهزة (يمكنك تعديلها قبل الإرسال)
              </label>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'تم النسخ' : 'نسخ النص'}</span>
              </button>
            </div>
            <textarea
              id="wa-message-editor"
              rows={9}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm p-3.5 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-3 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={handleOpenWhatsApp}
            disabled={logging || !messageText.trim()}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-sm cursor-pointer"
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            <span>{logging ? 'جارٍ التجهيز...' : 'إرسال عبر WhatsApp'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
