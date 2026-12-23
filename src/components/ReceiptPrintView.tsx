import { Printer, MessageCircle, X } from 'lucide-react';
import { AbrazLogo } from './AbrazLogo.tsx';
import type { ReceiptItem, SystemSettings } from '../types.ts';
import { formatIqd, getPaymentMethodLabel } from '../utils/billing.ts';
import { buildWhatsAppClickToChatUrl } from '../utils/whatsapp.ts';

interface ReceiptPrintViewProps {
  receipt: ReceiptItem;
  settings: SystemSettings | null;
  onClose: () => void;
  onReprint?: (receiptId: number) => void;
}

export function ReceiptPrintView({ receipt, settings, onClose, onReprint }: ReceiptPrintViewProps) {
  const businessName = settings?.businessName || 'ABRAZ — الأبرز لخدمات الإنترنت';
  const businessPhone = settings?.phone || '';
  const businessAddress = settings?.address || 'العراق';
  const footer =
    settings?.receiptFooter || 'شكراً لثقتكم بخدماتنا. هذا الوصل يثبت المبلغ المستلم فعلياً فقط.';

  const typeLabel =
    receipt.paymentType === 'partial'
      ? 'دفعة جزئية — يتبقى مبلغ بذمة المشترك'
      : receipt.paymentType === 'debt_payment'
        ? 'تسديد دين سابق'
        : 'دفعة كاملة — الاشتراك مسدد بالكامل';

  const typeTone =
    receipt.paymentType === 'partial'
      ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900'
      : 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900';

  const handlePrint = () => {
    if (onReprint) onReprint(receipt.id);
    window.print();
  };

  const handleShareWhatsApp = () => {
    const msg = [
      `وصل استلام رسمي — ${businessName}`,
      `رقم الوصل: ${receipt.receiptNumber}`,
      `المشترك: ${receipt.subscriberNameSnapshot} (${receipt.subscriberNumberSnapshot})`,
      `البرج: ${receipt.towerNameSnapshot}`,
      `الباقة: ${receipt.packageNameSnapshot}`,
      `نوع الدفعة: ${typeLabel}`,
      `المبلغ المستلم فعلياً: ${formatIqd(receipt.paidAmountIqd)}`,
      `المبلغ المتبقي: ${formatIqd(receipt.remainingAmountIqd)}`,
      `فترة الاشتراك: من ${receipt.startDate} إلى ${receipt.endDate}`,
      `طريقة الدفع: ${getPaymentMethodLabel(receipt.paymentMethod)}`,
    ].join('\n');
    const url = buildWhatsAppClickToChatUrl(receipt.phoneSnapshot, msg);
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
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="وصل استلام رسمي"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full shadow-2xl overflow-hidden my-auto">
        {/* Action bar (hidden when printing) */}
        <div className="no-print flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            معاينة الوصل الرسمي (PDF / طباعة)
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>مشاركة WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-sky-700 hover:bg-sky-800 text-white cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة / حفظ PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المعاينة"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Official Receipt Sheet */}
        <div className="receipt-sheet p-7 sm:p-9 text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-700">
            <div className="space-y-1.5">
              <AbrazLogo />
              <p className="text-sm font-semibold text-slate-900 dark:text-white pt-1">{businessName}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {businessAddress} {businessPhone ? `· ${businessPhone}` : ''}
              </p>
            </div>
            <div className="text-right sm:text-left space-y-1">
              <p className="text-lg font-bold text-slate-900 dark:text-white">وصل استلام مالي</p>
              <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {receipt.receiptNumber}
              </p>
              <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {new Date(receipt.issuedAt).toLocaleString('ar-IQ')}
              </p>
            </div>
          </div>

          {/* Payment Classification Warning / Confirmation */}
          <div className={`mt-5 px-4 py-2.5 rounded-lg border text-xs font-semibold ${typeTone}`}>
            تصنيف الدفعة: {typeLabel}
          </div>

          {/* Subscriber Details */}
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">اسم المشترك</p>
              <p className="font-semibold text-sm mt-0.5">{receipt.subscriberNameSnapshot}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">رقم المشترك</p>
              <p className="font-mono tabular-nums font-medium mt-0.5">{receipt.subscriberNumberSnapshot}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">رقم الهاتف</p>
              <p className="font-mono tabular-nums font-medium mt-0.5" dir="ltr">
                {receipt.phoneSnapshot}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">المنطقة</p>
              <p className="font-medium mt-0.5">{receipt.regionSnapshot}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">البرج</p>
              <p className="font-medium mt-0.5">{receipt.towerNameSnapshot}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">الباقة</p>
              <p className="font-medium mt-0.5">{receipt.packageNameSnapshot}</p>
            </div>
          </div>

          {/* Financial Breakdown (strictly separates actual received vs total price) */}
          <div className="mt-7 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                <tr>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">سعر الاشتراك الشهري</td>
                  <td className="px-4 py-2.5 text-left font-mono tabular-nums font-medium">
                    {formatIqd(receipt.monthlyPriceIqd)}
                  </td>
                </tr>
                <tr className="bg-slate-50 dark:bg-slate-800/50">
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                    المبلغ المستلم فعلياً في هذا الوصل
                  </td>
                  <td className="px-4 py-3 text-left font-mono tabular-nums font-bold text-base text-emerald-700 dark:text-emerald-400">
                    {formatIqd(receipt.paidAmountIqd)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">المبلغ المتبقي بذمة المشترك</td>
                  <td
                    className={`px-4 py-2.5 text-left font-mono tabular-nums font-semibold ${
                      receipt.remainingAmountIqd > 0
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {formatIqd(receipt.remainingAmountIqd)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Subscription period & metadata */}
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">بداية الاشتراك</p>
              <p className="font-mono tabular-nums font-medium mt-0.5">{receipt.startDate}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">نهاية الاشتراك</p>
              <p className="font-mono tabular-nums font-medium mt-0.5">{receipt.endDate}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">طريقة الدفع</p>
              <p className="font-medium mt-0.5">{getPaymentMethodLabel(receipt.paymentMethod)}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">المستلِم</p>
              <p className="font-medium mt-0.5">{receipt.operatorName}</p>
            </div>
          </div>

          {receipt.notes && (
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-700 text-xs">
              <span className="text-slate-500 dark:text-slate-400">ملاحظات: </span>
              <span>{receipt.notes}</span>
            </div>
          )}

          <div className="mt-8 pt-5 border-t border-dashed border-slate-300 dark:border-slate-700 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <p className="max-w-md leading-relaxed">{footer}</p>
            <div className="text-center shrink-0">
              <p className="font-medium text-slate-700 dark:text-slate-300">توقيع الإدارة</p>
              <div className="w-32 border-b border-slate-400 mt-7" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
