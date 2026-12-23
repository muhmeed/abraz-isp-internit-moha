import { useEffect, useState } from 'react';
import { Download, Printer, RotateCcw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PaymentItem, ReceiptItem } from '../types.ts';
import { formatIqd, getPaymentMethodLabel } from '../utils/billing.ts';

export function PaymentsView({ onNotify }: { onNotify: (msg: string, tone?: 'success' | 'error') => void }) {
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [method, setMethod] = useState('all');
  const [loading, setLoading] = useState(true);
  const [reversing, setReversing] = useState<PaymentItem | null>(null);
  const [revReason, setRevReason] = useState('');
  const [submittingRev, setSubmittingRev] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/payments?method=${method}`);
      const json = await res.json();
      if (res.ok) setPayments(json.payments ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [method]);

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversing || revReason.trim().length < 3) return;
    setSubmittingRev(true);
    try {
      const res = await authFetch(`/api/payments/${reversing.id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: revReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || 'تعذر تنفيذ القيد العكسي.', 'error');
        return;
      }
      setReversing(null);
      setRevReason('');
      onNotify('تم إنشاء قيد عكسي موثق وتعديل رصيد المشترك بنجاح.');
      load();
    } finally {
      setSubmittingRev(false);
    }
  };

  const totalCollected = payments
    .filter((p) => !p.isReversalEntry && !p.isReversed)
    .reduce((a, b) => a + Number(b.amountIqd), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'cash', label: 'نقداً' },
            { id: 'e_wallet', label: 'محفظة إلكترونية' },
            { id: 'bank_transfer', label: 'تحويل إلكتروني' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMethod(m.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                method === m.id ? 'bg-white dark:bg-slate-900 shadow-xs text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
          الصافي المحصّل: {formatIqd(totalCollected)}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
              <th className="py-3 px-4 text-right">رقم الدفعة</th>
              <th className="py-3 px-3 text-right">المشترك</th>
              <th className="py-3 px-3 text-right">الوصل</th>
              <th className="py-3 px-3 text-right">الطريقة</th>
              <th className="py-3 px-3 text-left">المبلغ (IQD)</th>
              <th className="py-3 px-3 text-right">التاريخ</th>
              <th className="py-3 px-4 text-center">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr><td colSpan={7} className="py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : (
              payments.map((p) => (
                <tr key={p.id} className={p.isReversed ? 'opacity-50' : ''}>
                  <td className="py-3 px-4 font-mono tabular-nums">
                    {p.paymentNumber}
                    {p.isReversalEntry && <span className="text-amber-600 mr-1.5">(قيد عكسي)</span>}
                  </td>
                  <td className="py-3 px-3">
                    <p className="font-medium">{p.subscriberName}</p>
                    <p className="text-[11px] font-mono text-slate-500">{p.subscriberNumber}</p>
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-500">{p.receiptNumber || '—'}</td>
                  <td className="py-3 px-3">{getPaymentMethodLabel(p.paymentMethod)}</td>
                  <td className={`py-3 px-3 text-left font-mono tabular-nums font-semibold ${p.amountIqd < 0 ? 'text-red-700' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {formatIqd(p.amountIqd)}
                  </td>
                  <td className="py-3 px-3 tabular-nums text-slate-500">{new Date(p.paidAt).toLocaleDateString('ar-IQ')}</td>
                  <td className="py-3 px-4 text-center">
                    {!p.isReversed && !p.isReversalEntry ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReversing(p);
                          setRevReason('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>قيد عكسي</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">{p.isReversed ? 'ملغاة بقيد' : 'عكسي'}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {reversing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="تأكيد القيد العكسي">
          <form
            onSubmit={handleConfirmReverse}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              إلغاء الدفعة بقيد عكسي — {reversing.paymentNumber}
            </h3>
            <p className="text-slate-500">
              لن يتم حذف السجل المالي نهائياً، بل سيتم إنشاء قيد عكسي بقيمة {formatIqd(reversing.amountIqd)} وتعديل رصيد المشترك.
            </p>
            <label className="block space-y-1">
              <span>سبب القيد العكسي *</span>
              <textarea
                required
                minLength={3}
                rows={3}
                value={revReason}
                onChange={(e) => setRevReason(e.target.value)}
                placeholder="مثال: إدخال مبلغ خاطئ أو تكرار تسجيل الدفعة"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReversing(null)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                إلغاء
              </button>
              <button type="submit" disabled={submittingRev} className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer">
                {submittingRev ? 'جارٍ التنفيذ...' : 'تأكيد القيد العكسي'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function ReceiptsView({ onOpenReceipt }: { onOpenReceipt: (r: ReceiptItem) => void }) {
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authFetch('/api/receipts')
      .then((r) => r.json())
      .then((j) => setReceipts(j.receipts ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
            <th className="py-3 px-4 text-right">رقم الوصل</th>
            <th className="py-3 px-3 text-right">المشترك</th>
            <th className="py-3 px-3 text-right">التصنيف</th>
            <th className="py-3 px-3 text-left">المستلم فعلياً</th>
            <th className="py-3 px-3 text-left">المتبقي</th>
            <th className="py-3 px-3 text-right">تاريخ الإصدار</th>
            <th className="py-3 px-4 text-center">طباعة / PDF</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {loading ? (
            <tr><td colSpan={7} className="py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
          ) : (
            receipts.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="py-3 px-4 font-mono tabular-nums font-medium">{r.receiptNumber}</td>
                <td className="py-3 px-3">
                  <p className="font-medium">{r.subscriberNameSnapshot}</p>
                  <p className="text-[11px] text-slate-500">{r.towerNameSnapshot}</p>
                </td>
                <td className={`py-3 px-3 font-medium ${r.paymentType === 'partial' ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                  {r.paymentType === 'partial' ? 'دفعة جزئية' : r.paymentType === 'debt_payment' ? 'تسديد دين' : 'دفعة كاملة'}
                </td>
                <td className="py-3 px-3 text-left font-mono tabular-nums font-semibold">
                  {formatIqd(r.paidAmountIqd)}
                </td>
                <td className="py-3 px-3 text-left font-mono tabular-nums text-red-700 dark:text-red-400">
                  {formatIqd(r.remainingAmountIqd)}
                </td>
                <td className="py-3 px-3 tabular-nums text-slate-500">
                  {new Date(r.issuedAt).toLocaleString('ar-IQ')}
                </td>
                <td className="py-3 px-4 text-center">
                  <button
                    type="button"
                    onClick={() => onOpenReceipt(r)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>عرض / طباعة</span>
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function ReportsView() {
  const [reportType, setReportType] = useState('subscribers');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ type: reportType });
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const res = await authFetch(`/api/reports?${qs.toString()}`);
      const json = await res.json();
      if (res.ok) setRows(json.rows ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [reportType, from, to]);

  const exportCsv = () => {
    if (!rows.length) return;
    const headers = Object.keys(rows[0]);
    const csvLines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replaceAll('"', '""')}"`).join(',')),
    ];
    // UTF-8 BOM guarantees proper Arabic rendering inside Microsoft Excel
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `abraz-report-${reportType}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const columns = rows[0] ? Object.keys(rows[0]) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="نوع التقرير"
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <option value="subscribers">قائمة المشتركين الكاملة</option>
            <option value="active">المشتركين النشطين</option>
            <option value="expiring">قريب الانتهاء (≤ 3 أيام)</option>
            <option value="expired_unpaid">المنتهية غير المسددة</option>
            <option value="debtors">تقرير الديون المستحقة</option>
            <option value="daily_collection">تقرير التحصيل والدفعات</option>
            <option value="tower_revenue">تقرير إيرادات وديون الأبراج</option>
          </select>
          <input type="date" aria-label="من تاريخ" value={from} onChange={(e) => setFrom(e.target.value)} className="px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" />
          <input type="date" aria-label="إلى تاريخ" value={to} onChange={(e) => setTo(e.target.value)} className="px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" />
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={exportCsv} disabled={!rows.length} className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer disabled:opacity-50">
            <Download className="w-3.5 h-3.5" />
            <span>تصدير Excel / CSV</span>
          </button>
          <button type="button" onClick={() => window.print()} className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-sky-700 hover:bg-sky-800 text-white cursor-pointer">
            <Printer className="w-3.5 h-3.5" />
            <span>طباعة PDF</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
              {columns.map((c) => (
                <th key={c} className="py-3 px-3 text-right whitespace-nowrap">{c.replaceAll('_', ' ')}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr><td colSpan={Math.max(1, columns.length)} className="py-8 text-center text-slate-500">جارٍ إعداد التقرير...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={Math.max(1, columns.length)} className="py-8 text-center text-slate-500">لا توجد بيانات ضمن هذا الفلتر.</td></tr>
            ) : (
              rows.map((r, idx) => (
                <tr key={idx}>
                  {columns.map((c) => (
                    <td key={c} className="py-2.5 px-3 whitespace-nowrap tabular-nums">
                      {String(r[c] ?? '')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
