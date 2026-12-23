import { useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, RotateCw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { SasStatusPayload, SystemSettings } from '../types.ts';

export function SasIntegrationView({ onNotify }: { onNotify: (msg: string, tone?: 'success' | 'error') => void }) {
  const [data, setData] = useState<SasStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/sas/status');
      const json = await res.json();
      if (res.ok) setData(json);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const res = await authFetch('/api/sas/sync', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذرت المزامنة.');
      onNotify('تم تنفيذ المزامنة وفحص التطابق دون المساس بالسجلات المالية.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطأ في المزامنة.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleRetryOp = async (id: number) => {
    const res = await authFetch(`/api/sas/operations/${id}/retry`, { method: 'POST' });
    if (res.ok) {
      onNotify('تمت إعادة محاولة العملية بنجاح.');
      load();
    } else {
      onNotify('تعذرت إعادة المحاولة.', 'error');
    }
  };

  if (loading && !data) return <p className="text-xs text-slate-500 py-8">جارٍ تحميل حالة تكامل SAS...</p>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Honest Adapter Status Banner */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">
              {data.config.vendor} · SAS Radius {data.config.version}
            </p>
            <h2 className="text-base font-bold mt-0.5 text-slate-900 dark:text-white">
              وضع التكامل الحالي: {data.config.mode === 'mock' ? 'محوّل المحاكاة الآمن (Mock Adapter)' : 'متصل بالخادم الحي'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleManualSync}
            disabled={syncing}
            className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'جارٍ المزامنة...' : 'تنفيذ مزامنة يدوية'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <span className="text-slate-500">المشتركين المطابقين</span>
            <p className="font-mono tabular-nums font-semibold mt-0.5">{data.mappedCount}</p>
          </div>
          <div>
            <span className="text-slate-500">حالات التعارض</span>
            <p className="font-mono tabular-nums font-semibold mt-0.5 text-amber-700 dark:text-amber-400">{data.conflictsCount}</p>
          </div>
          <div>
            <span className="text-slate-500">بروتوكول HTTPS</span>
            <p className="font-semibold mt-0.5">{data.config.httpsEnforced ? 'مفعّل وآمن' : 'تحذير: غير آمن'}</p>
          </div>
          <div>
            <span className="text-slate-500">آخر مزامنة</span>
            <p className="font-mono tabular-nums mt-0.5">
              {data.lastSync ? new Date(data.lastSync.startedAt).toLocaleString('ar-IQ') : 'لا توجد'}
            </p>
          </div>
        </div>

        {data.config.missingRequirements.length > 0 && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="w-4 h-4" />
              <span>المتطلبات الناقصة لتفعيل الربط المباشر (لا نخمّن أي مسارات API):</span>
            </div>
            <ul className="list-disc list-inside space-y-1 pt-1">
              {data.config.missingRequirements.map((req) => (
                <li key={req}>{req}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Operations Queue */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-semibold text-xs">
          سجل عمليات SAS (Idempotent Queue)
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-950/60">
              <th className="py-2.5 px-4 text-right">العملية</th>
              <th className="py-2.5 px-3 text-right">التفاصيل</th>
              <th className="py-2.5 px-3 text-right">الحالة</th>
              <th className="py-2.5 px-3 text-right">ملاحظات / خطأ</th>
              <th className="py-2.5 px-4 text-center">إعادة المحاولة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.operations.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-500">لا توجد عمليات منفذة بعد.</td></tr>
            ) : (
              data.operations.map((op) => (
                <tr key={op.id}>
                  <td className="py-3 px-4 font-mono">{op.operationType}</td>
                  <td className="py-3 px-3">{op.payloadSummary}</td>
                  <td className={`py-3 px-3 font-semibold ${op.status === 'success' ? 'text-emerald-700' : op.status === 'failed' ? 'text-red-700' : 'text-amber-700'}`}>
                    {op.status === 'success' ? 'ناجحة' : op.status === 'failed' ? 'فاشلة' : 'معلقة'}
                  </td>
                  <td className="py-3 px-3 text-slate-500">{op.errorMessage || '—'}</td>
                  <td className="py-3 px-4 text-center">
                    {op.status === 'failed' && (
                      <button
                        type="button"
                        onClick={() => handleRetryOp(op.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-400 cursor-pointer"
                      >
                        <RotateCw className="w-3 h-3" />
                        <span>إعادة</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Sync logs */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-semibold text-xs">
          سجل عمليات المزامنة
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-950/60">
              <th className="py-2.5 px-4 text-right">الوقت</th>
              <th className="py-2.5 px-3 text-center">السجلات</th>
              <th className="py-2.5 px-3 text-center">التعارضات</th>
              <th className="py-2.5 px-3 text-right">الحالة</th>
              <th className="py-2.5 px-4 text-right">الملخص</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.logs.map((l) => (
              <tr key={l.id}>
                <td className="py-2.5 px-4 tabular-nums">{new Date(l.startedAt).toLocaleString('ar-IQ')}</td>
                <td className="py-2.5 px-3 text-center tabular-nums">{l.recordsProcessed}</td>
                <td className="py-2.5 px-3 text-center tabular-nums">{l.conflictsCount}</td>
                <td className="py-2.5 px-3 text-emerald-700 font-medium">{l.status === 'success' ? 'ناجحة' : l.status}</td>
                <td className="py-2.5 px-4 text-slate-500">{l.errorSummary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AuditLogView() {
  const [logs, setLogs] = useState<Array<{ id: number; action: string; entityType: string; entityId: string; outcome: string; actorEmail: string; details: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authFetch('/api/audit-logs')
      .then((r) => r.json())
      .then((j) => setLogs(j.logs ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
        سجل تدقيقي غير قابل للتعديل أو الحذف من الواجهة العادية
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
            <th className="py-3 px-4 text-right">التاريخ والوقت</th>
            <th className="py-3 px-3 text-right">العملية</th>
            <th className="py-3 px-3 text-right">الكيان</th>
            <th className="py-3 px-3 text-right">النتيجة</th>
            <th className="py-3 px-3 text-right">المشغّل</th>
            <th className="py-3 px-4 text-right">التفاصيل</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {loading ? (
            <tr><td colSpan={6} className="py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
          ) : (
            logs.map((l) => (
              <tr key={l.id}>
                <td className="py-2.5 px-4 tabular-nums whitespace-nowrap">{new Date(l.createdAt).toLocaleString('ar-IQ')}</td>
                <td className="py-2.5 px-3 font-mono">{l.action}</td>
                <td className="py-2.5 px-3 font-mono text-slate-500">{l.entityType} #{l.entityId}</td>
                <td className={`py-2.5 px-3 font-medium ${l.outcome === 'failed' ? 'text-red-700' : 'text-emerald-700'}`}>
                  {l.outcome === 'failed' ? 'فاشلة' : 'ناجحة'}
                </td>
                <td className="py-2.5 px-3 text-slate-500">{l.actorEmail}</td>
                <td className="py-2.5 px-4">{l.details}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function SettingsView({
  settings,
  onSaved,
  onNotify,
}: {
  settings: SystemSettings | null;
  onSaved: (s: SystemSettings) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [form, setForm] = useState<SystemSettings>(
    settings ?? {
      businessName: 'ABRAZ — الأبرز لخدمات الإنترنت',
      appShortName: 'ABRAZ',
      businessTagline: 'إدارة الشبكات والأبراج والاشتراكات',
      phone: '07701234567',
      address: 'بغداد — المنصور',
      currency: 'IQD',
      receiptFooter: 'شكراً لثقتكم بخدماتنا. هذا الوصل يثبت المبلغ المستلم فعلياً فقط.',
      sasMode: 'standalone',
      standaloneBillingMode: true,
      requireTwoFactor: true,
    },
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          businessName: form.businessName,
          appShortName: form.appShortName || 'ABRAZ',
          businessTagline: form.businessTagline,
          phone: form.phone,
          address: form.address,
          receiptFooter: form.receiptFooter,
          standaloneBillingMode: form.standaloneBillingMode ?? true,
          requireTwoFactor: form.requireTwoFactor ?? true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر الحفظ.');
      onSaved(json.settings);
      onNotify('تم حفظ إعدادات الهوية والوصولات بنجاح.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطأ في الحفظ.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="max-w-2xl p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-xs"
    >
      <h2 className="text-sm font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-200 dark:border-slate-800">
        إعدادات الهوية والوصولات الرسمية (تُطبع على PDF)
      </h2>
      <label className="block space-y-1">
        <span>اسم النشاط / المؤسسة</span>
        <input
          required
          value={form.businessName}
          onChange={(e) => setForm({ ...form, businessName: e.target.value })}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
      </label>
      <label className="block space-y-1">
        <span>وصف مختصر</span>
        <input
          value={form.businessTagline}
          onChange={(e) => setForm({ ...form, businessTagline: e.target.value })}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span>رقم الهاتف للدعم</span>
          <input
            dir="ltr"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
        </label>
        <label className="block space-y-1">
          <span>العنوان</span>
          <input
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </label>
      </div>
      <label className="block space-y-1">
        <span>تذييل الوصل الرسمي</span>
        <textarea
          rows={3}
          value={form.receiptFooter}
          onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <label className="block space-y-1">
          <span>الاسم المختصر للتطبيق (PWA)</span>
          <input
            value={form.appShortName ?? 'ABRAZ'}
            onChange={(e) => setForm({ ...form, appShortName: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </label>
        <div className="flex flex-col justify-center gap-2 pt-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.standaloneBillingMode ?? true}
              onChange={(e) => setForm({ ...form, standaloneBillingMode: e.target.checked })}
            />
            <span>تشغيل نظام الحسابات مستقلاً بدون ربط SAS</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.requireTwoFactor ?? true}
              onChange={(e) => setForm({ ...form, requireTwoFactor: e.target.checked })}
            />
            <span>إلزام المصادقة الثنائية (Google Authenticator) للإدارة</span>
          </label>
        </div>
      </div>
      <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400">
        ملاحظة أمنية: يتم ضبط رموز وبيانات اتصال SAS Radius v4.60.0 في متغيرات البيئة على الخادم فقط ولا تُخزن أو تُعرض في هذه الواجهة.
      </div>
      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-semibold cursor-pointer disabled:opacity-60"
        >
          {saving ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
        </button>
      </div>
    </form>
  );
}
