import { useEffect, useState } from 'react';
import {
  FileText,
  MessageCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PaymentItem, ReceiptItem, SubscriberItem } from '../types.ts';
import {
  formatIqd,
  getFinancialStatusLabel,
  getPaymentMethodLabel,
  getServiceStatusLabel,
} from '../utils/billing.ts';

interface ProfileResponse {
  subscriber: SubscriberItem;
  subscriptions: Array<{ id: number; packageName: string; towerName: string; startDate: string; endDate: string; priceIqd: number; status: string; isCurrent: boolean }>;
  renewals: Array<{ id: number; packageName: string; monthsCount: number; previousEndDate: string; newEndDate: string; renewalAmountIqd: number; paidAmountIqd: number; status: string; createdAt: string }>;
  payments: PaymentItem[];
  receipts: ReceiptItem[];
  packageHistory: Array<{ id: number; oldPackageName: string; newPackageName: string; oldPriceIqd: number; newPriceIqd: number; priceDiffIqd: number; sasSyncResult: string; changedAt: string }>;
  towerHistory: Array<{ id: number; oldTowerName: string; newTowerName: string; reason: string; sasSyncResult: string; transferredAt: string }>;
  sasMapping: { sasUserId: string; sasUsername: string; sasNasId: string; sasProfileId: string; onlineStatus: string; lastSasStatus: string; lastSasExpiry: string; lastSyncedAt: string } | null;
  sasOperations: Array<{ id: number; operationType: string; payloadSummary: string; status: string; errorMessage: string; createdAt: string }>;
  whatsappLogs: Array<{ id: number; phoneUsed: string; messageType: string; messageBody: string; status: string; openedAt: string }>;
  notes: Array<{ id: number; content: string; createdAt: string }>;
}

interface SubscriberProfileModalProps {
  subscriberId: number;
  onClose: () => void;
  onOpenReceipt: (receipt: ReceiptItem) => void;
  onOpenWhatsApp: (subscriber: SubscriberItem) => void;
  onChanged?: () => void;
  onNotify?: (msg: string, tone?: 'success' | 'error') => void;
}

export function SubscriberProfileModal({
  subscriberId,
  onClose,
  onOpenReceipt,
  onOpenWhatsApp,
  onChanged,
  onNotify,
}: SubscriberProfileModalProps) {
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'payments' | 'history' | 'sas' | 'whatsapp' | 'notes'>('overview');
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const [confirmMode, setConfirmMode] = useState<'reset' | 'delete' | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadProfile = async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/subscribers/${subscriberId}`);
      const json = await res.json();
      if (res.ok) setData(json);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [subscriberId]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setSavingNote(true);
    try {
      const res = await authFetch(`/api/subscribers/${subscriberId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ content: noteText.trim() }),
      });
      if (res.ok) {
        setNoteText('');
        await loadProfile();
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleQuickReceipt = async () => {
    setActionBusy(true);
    try {
      const res = await authFetch(`/api/subscribers/${subscriberId}/quick-receipt`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر إصدار الوصل.');
      if (json.receipt) onOpenReceipt(json.receipt);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'تعذر إصدار الوصل.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    try {
      if (confirmMode === 'reset') {
        const res = await authFetch(`/api/subscribers/${subscriberId}/reset-balance`, {
          method: 'POST',
          body: JSON.stringify({ reason: actionReason.trim() || 'تصفير إداري للذمة المالية' }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'تعذر تصفير الحساب.');
        onNotify?.('تم تصفير الحساب وتحديث الرصيد المتبقي إلى صفر.');
        setConfirmMode(null);
        setActionReason('');
        await loadProfile();
        onChanged?.();
      } else if (confirmMode === 'delete') {
        const res = await authFetch(`/api/subscribers/${subscriberId}`, {
          method: 'DELETE',
          body: JSON.stringify({ reason: actionReason.trim() || 'حذف إداري للحساب' }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'تعذر حذف الحساب.');
        onNotify?.('تم حذف حساب المشترك مع الاحتفاظ بسجل الوصولات للتدقيق.');
        onChanged?.();
        onClose();
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="ملف المشترك الكامل"
    >
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0 gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
              {data ? data.subscriber.fullName : 'تحميل ملف المشترك...'}
            </h3>
            {data && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                {data.subscriber.subscriberNumber} · {data.subscriber.towerName} · {data.subscriber.packageName}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق ملف المشترك"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* One-tap Quick Actions Bar */}
        {data && (
          <div className="flex flex-wrap items-center gap-2 px-5 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 shrink-0">
            <button
              type="button"
              onClick={handleQuickReceipt}
              disabled={actionBusy}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-700 hover:bg-sky-800 text-white cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>تصدير وصل PDF</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenWhatsApp(data.subscriber)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>إرسال واتساب</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmMode('reset');
                setActionReason('');
              }}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>تصفير الحساب</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmMode('delete');
                setActionReason('');
              }}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>حذف الحساب</span>
            </button>
          </div>
        )}

        {/* Confirm Reset / Delete inline panel */}
        {confirmMode && data && (
          <form
            onSubmit={handleConfirmAction}
            className={`px-5 sm:px-6 py-4 border-b text-xs space-y-3 shrink-0 ${
              confirmMode === 'delete'
                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900'
            }`}
          >
            <p className="font-bold text-slate-900 dark:text-white">
              {confirmMode === 'delete'
                ? `تأكيد حذف حساب «${data.subscriber.fullName}»؟ (سيُحفظ سجل الوصولات للتدقيق المالي)`
                : `تأكيد تصفير المتبقي (${formatIqd(data.subscriber.remainingIqd)}) للمشترك «${data.subscriber.fullName}»؟`}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="سبب العملية (اختياري)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={actionBusy}
                className={`px-4 py-2 rounded-lg text-white font-bold cursor-pointer ${
                  confirmMode === 'delete' ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {actionBusy ? 'جارٍ التنفيذ...' : 'تأكيد'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmMode(null)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        )}

        {/* Tabs */}
        <div className="flex items-center gap-1 px-5 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shrink-0">
          {[
            { id: 'overview', label: 'البيانات والاشتراك' },
            { id: 'payments', label: `الدفعات والوصولات (${data?.payments.length ?? 0})` },
            { id: 'history', label: 'التجديدات والنقل والباقات' },
            { id: 'sas', label: `سجل SAS (${data?.sasOperations.length ?? 0})` },
            { id: 'whatsapp', label: `WhatsApp (${data?.whatsappLogs.length ?? 0})` },
            { id: 'notes', label: `الملاحظات (${data?.notes.length ?? 0})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 text-sm">
          {loading || !data ? (
            <div className="flex items-center justify-center py-12 text-slate-500">
              <RefreshCw className="w-5 h-5 animate-spin ml-2" />
              <span>جارٍ تحميل السجل الكامل...</span>
            </div>
          ) : tab === 'overview' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs text-slate-500 dark:text-slate-400">حالة الخدمة</p>
                  <p className="font-semibold mt-1">{getServiceStatusLabel(data.subscriber.serviceStatus)}</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs text-slate-500 dark:text-slate-400">الحالة المالية</p>
                  <p className="font-semibold mt-1">{getFinancialStatusLabel(data.subscriber.financialStatus)}</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs text-slate-500 dark:text-slate-400">الواصل</p>
                  <p className="font-mono tabular-nums font-semibold mt-1 text-emerald-700 dark:text-emerald-400">
                    {formatIqd(data.subscriber.totalPaidIqd)}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs text-slate-500 dark:text-slate-400">المتبقي</p>
                  <p className="font-mono tabular-nums font-semibold mt-1 text-red-700 dark:text-red-400">
                    {formatIqd(data.subscriber.remainingIqd)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-xs border-t border-slate-200 dark:border-slate-800 pt-5">
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">الهاتف</span>
                  <span className="font-mono tabular-nums" dir="ltr">{data.subscriber.phone}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">المنطقة</span>
                  <span>{data.subscriber.region}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">اسم مستخدم SAS</span>
                  <span className="font-mono">{data.subscriber.sasUsername || 'غير مربوط'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">سعر الاشتراك الشهري</span>
                  <span className="font-mono tabular-nums">{formatIqd(data.subscriber.monthlyPriceIqd)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">تاريخ البداية</span>
                  <span className="font-mono tabular-nums">{data.subscriber.startDate}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">تاريخ النهاية</span>
                  <span className="font-mono tabular-nums">{data.subscriber.endDate}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">إجمالي المستحقات</span>
                  <span className="font-mono tabular-nums">{formatIqd(data.subscriber.totalDueIqd)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">الأشهر المسجلة</span>
                  <span className="font-mono tabular-nums font-semibold">{data.subscriber.monthsCount ?? 1} شهر</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 sm:col-span-2">
                  <span className="text-slate-500">العنوان</span>
                  <span>{data.subscriber.address || '—'}</span>
                </div>
              </div>
            </div>
          ) : tab === 'payments' ? (
            <div className="space-y-6">
              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-3">سجل الدفعات المالية (غير قابل للحذف)</h4>
                {data.payments.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">لا توجد دفعات مسجلة بعد.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500">
                        <tr>
                          <th className="py-2 px-3 text-right">الرقم</th>
                          <th className="py-2 px-3 text-right">التاريخ</th>
                          <th className="py-2 px-3 text-right">الطريقة</th>
                          <th className="py-2 px-3 text-left">المبلغ</th>
                          <th className="py-2 px-3 text-right">ملاحظات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {data.payments.map((p) => (
                          <tr key={p.id} className={p.isReversed ? 'opacity-50 line-through' : ''}>
                            <td className="py-2.5 px-3 font-mono tabular-nums">{p.paymentNumber}</td>
                            <td className="py-2.5 px-3 tabular-nums">{new Date(p.paidAt).toLocaleDateString('ar-IQ')}</td>
                            <td className="py-2.5 px-3">{getPaymentMethodLabel(p.paymentMethod)}</td>
                            <td className="py-2.5 px-3 text-left font-mono tabular-nums font-semibold">
                              {formatIqd(p.amountIqd)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-500">{p.notes || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-3">الوصولات الصادرة</h4>
                {data.receipts.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">لا توجد وصولات صادرة بعد.</p>
                ) : (
                  <div className="space-y-2">
                    {data.receipts.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <FileText className="w-4 h-4 text-sky-600" />
                          <div>
                            <p className="font-mono font-semibold tabular-nums">{r.receiptNumber}</p>
                            <p className="text-slate-500 tabular-nums">
                              المستلم: {formatIqd(r.paidAmountIqd)} · المتبقي: {formatIqd(r.remainingAmountIqd)} ·{' '}
                              {r.paymentType === 'partial' ? 'جزئية' : 'كاملة'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(r)}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'history' ? (
            <div className="space-y-6 text-xs">
              <div>
                <h4 className="font-semibold text-slate-500 mb-2">سجل التجديدات ({data.renewals.length})</h4>
                {data.renewals.length === 0 ? (
                  <p className="text-slate-500">لا توجد عمليات تجديد سابقة.</p>
                ) : (
                  <div className="space-y-2">
                    {data.renewals.map((r) => (
                      <div key={r.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex justify-between">
                        <span>
                          تجديد {r.monthsCount} شهر ({r.previousEndDate} → {r.newEndDate})
                        </span>
                        <span className="font-mono tabular-nums">{formatIqd(r.renewalAmountIqd)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-semibold text-slate-500 mb-2">سجل نقل الأبراج ({data.towerHistory.length})</h4>
                {data.towerHistory.length === 0 ? (
                  <p className="text-slate-500">لم يتم نقل المشترك بين الأبراج.</p>
                ) : (
                  <div className="space-y-2">
                    {data.towerHistory.map((h) => (
                      <div key={h.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <p className="font-medium">
                          {h.oldTowerName} ← {h.newTowerName}
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          السبب: {h.reason} · {new Date(h.transferredAt).toLocaleDateString('ar-IQ')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-semibold text-slate-500 mb-2">سجل تغيير الباقات ({data.packageHistory.length})</h4>
                {data.packageHistory.length === 0 ? (
                  <p className="text-slate-500">لم يتم تغيير الباقة سابقاً.</p>
                ) : (
                  <div className="space-y-2">
                    {data.packageHistory.map((h) => (
                      <div key={h.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <p className="font-medium">
                          {h.oldPackageName} ← {h.newPackageName} (الفرق: {formatIqd(h.priceDiffIqd)})
                        </p>
                        <p className="text-slate-500 mt-0.5">{h.sasSyncResult}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-semibold text-slate-500 mb-2">سجل الاشتراكات ({data.subscriptions.length})</h4>
                <div className="space-y-2">
                  {data.subscriptions.map((s) => (
                    <div key={s.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span>
                        {s.packageName} · {s.towerName} · {s.startDate} → {s.endDate}
                      </span>
                      <span className="font-mono tabular-nums">{s.isCurrent ? 'حالي' : 'سابق'}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : tab === 'sas' ? (
            <div className="space-y-4 text-xs">
              {data.sasMapping ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <span className="text-slate-500">SAS Username</span>
                    <p className="font-mono font-semibold mt-0.5">{data.sasMapping.sasUsername}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">SAS User ID</span>
                    <p className="font-mono mt-0.5">{data.sasMapping.sasUserId}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">حالة الاتصال</span>
                    <p className="mt-0.5">{data.sasMapping.onlineStatus === 'online' ? 'متصل' : 'غير متصل'}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">انتهاء SAS</span>
                    <p className="font-mono tabular-nums mt-0.5">{data.sasMapping.lastSasExpiry}</p>
                  </div>
                </div>
              ) : (
                <p className="text-slate-500">المشترك غير مرتبط بمعرف SAS حتى الآن.</p>
              )}

              <div className="space-y-2">
                {data.sasOperations.map((op) => (
                  <div key={op.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex justify-between gap-4">
                    <div>
                      <p className="font-medium">{op.operationType} · {op.payloadSummary}</p>
                      {op.errorMessage && <p className="text-red-600 mt-0.5">{op.errorMessage}</p>}
                    </div>
                    <span className={op.status === 'success' ? 'text-emerald-700' : op.status === 'failed' ? 'text-red-700' : 'text-amber-700'}>
                      {op.status === 'success' ? 'ناجحة' : op.status === 'failed' ? 'فاشلة' : 'معلقة'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === 'whatsapp' ? (
            <div className="space-y-2 text-xs">
              {data.whatsappLogs.length === 0 ? (
                <p className="text-slate-500 py-4">لم تُفتح أي محادثة WhatsApp لهذا المشترك بعد.</p>
              ) : (
                data.whatsappLogs.map((w) => (
                  <div key={w.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="flex justify-between text-slate-500">
                      <span className="font-mono" dir="ltr">+{w.phoneUsed}</span>
                      <span className="tabular-nums">{new Date(w.openedAt).toLocaleString('ar-IQ')} · تم فتح الرابط فقط</span>
                    </div>
                    <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">{w.messageBody}</p>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleAddNote} className="flex gap-2">
                <input
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="أضف ملاحظة إدارية جديدة..."
                  className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={savingNote || !noteText.trim()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 hover:bg-sky-800 text-white disabled:opacity-60 cursor-pointer"
                >
                  حفظ
                </button>
              </form>
              <div className="space-y-2 text-xs">
                {data.notes.length === 0 ? (
                  <p className="text-slate-500 py-4">لا توجد ملاحظات إدارية مسجلة.</p>
                ) : (
                  data.notes.map((n) => (
                    <div key={n.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <p>{n.content}</p>
                      <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                        {new Date(n.createdAt).toLocaleString('ar-IQ')}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
