import { useEffect, useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PackageItem } from '../types.ts';
import { formatIqd } from '../utils/billing.ts';

interface PackagesViewProps {
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function PackagesView({ onNotify }: PackagesViewProps) {
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PackageItem | null>(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    downloadMbps: '30',
    uploadMbps: '10',
    durationDays: '30',
    priceIqd: '35000',
    sasProfileId: '',
    sasProfileName: '',
    status: 'active' as 'active' | 'inactive',
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/packages');
      const json = await res.json();
      if (res.ok) setPackages(json.packages ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleFetchSasProfiles = async () => {
    const res = await authFetch('/api/sas/profiles');
    const json = await res.json();
    if (res.ok) {
      onNotify(json.message || 'تم جلب قائمة Profiles من محوّل SAS.');
    } else {
      onNotify(json.error || 'تعذر الجلب من SAS.', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      code: form.code,
      name: form.name,
      downloadMbps: Number(form.downloadMbps),
      uploadMbps: Number(form.uploadMbps),
      durationDays: Number(form.durationDays),
      priceIqd: Number(form.priceIqd),
      sasProfileId: form.sasProfileId,
      sasProfileName: form.sasProfileName,
      status: form.status,
      notes: form.notes,
    };
    const res = await authFetch(editing ? `/api/packages/${editing.id}` : '/api/packages', {
      method: editing ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      onNotify(json.error || 'تعذر حفظ الباقة.', 'error');
      return;
    }
    setShowForm(false);
    onNotify(editing ? 'تم تعديل الباقة بنجاح.' : 'تمت إضافة الباقة الجديدة.');
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          ربط صريح بين الباقات المحلية ومعرفات Profile ID في SAS Radius
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleFetchSasProfiles}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>جلب Profiles من SAS</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setForm({
                code: `PKG-${packages.length + 1}`,
                name: '',
                downloadMbps: '30',
                uploadMbps: '10',
                durationDays: '30',
                priceIqd: '35000',
                sasProfileId: '',
                sasProfileName: '',
                status: 'active',
                notes: '',
              });
              setShowForm(true);
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة باقة</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
              <th className="py-3 px-4 text-right">الباقة</th>
              <th className="py-3 px-3 text-right">السرعة (تنزيل / رفع)</th>
              <th className="py-3 px-3 text-center">المدة</th>
              <th className="py-3 px-3 text-left">السعر الشهري</th>
              <th className="py-3 px-3 text-right">ربط SAS Profile</th>
              <th className="py-3 px-3 text-center">المشتركين</th>
              <th className="py-3 px-4 text-center">تعديل</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr><td colSpan={7} className="py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : (
              packages.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                    <p className="text-[11px] font-mono text-slate-500">{p.code}</p>
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums">
                    {p.downloadMbps} Mbps / {p.uploadMbps} Mbps
                  </td>
                  <td className="py-3 px-3 text-center tabular-nums">{p.durationDays} يوم</td>
                  <td className="py-3 px-3 text-left font-mono tabular-nums font-semibold">
                    {formatIqd(p.priceIqd)}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-400">
                    {p.sasProfileId ? `${p.sasProfileId} · ${p.sasProfileName}` : 'غير مربوط'}
                  </td>
                  <td className="py-3 px-3 text-center tabular-nums font-medium">{p.subscribersCount}</td>
                  <td className="py-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(p);
                        setForm({
                          code: p.code,
                          name: p.name,
                          downloadMbps: String(p.downloadMbps),
                          uploadMbps: String(p.uploadMbps),
                          durationDays: String(p.durationDays),
                          priceIqd: String(p.priceIqd),
                          sasProfileId: p.sasProfileId || '',
                          sasProfileName: p.sasProfileName || '',
                          status: p.status,
                          notes: p.notes || '',
                        });
                        setShowForm(true);
                      }}
                      className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      تعديل
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 space-y-3 text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">{editing ? 'تعديل الباقة' : 'إضافة باقة جديدة'}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span>الكود *</span>
                <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>اسم الباقة *</span>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </label>
              <label className="space-y-1">
                <span>التنزيل (Mbps)</span>
                <input type="number" required value={form.downloadMbps} onChange={(e) => setForm({ ...form, downloadMbps: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>الرفع (Mbps)</span>
                <input type="number" required value={form.uploadMbps} onChange={(e) => setForm({ ...form, uploadMbps: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>السعر (IQD)</span>
                <input type="number" required value={form.priceIqd} onChange={(e) => setForm({ ...form, priceIqd: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>المدة (أيام)</span>
                <input type="number" required value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>SAS Profile ID</span>
                <input value={form.sasProfileId} onChange={(e) => setForm({ ...form, sasProfileId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>اسم Profile في SAS</span>
                <input value={form.sasProfileName} onChange={(e) => setForm({ ...form, sasProfileName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-sky-700 text-white font-semibold cursor-pointer">حفظ الباقة</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
