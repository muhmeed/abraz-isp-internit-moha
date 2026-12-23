import { useEffect, useState } from 'react';
import { Plus, Radio, Wrench, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { TowerItem } from '../types.ts';
import { formatIqd } from '../utils/billing.ts';

interface TowersViewProps {
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function TowersView({ onNotify }: TowersViewProps) {
  const [towers, setTowers] = useState<TowerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<TowerItem | null>(null);
  const [maintTower, setMaintTower] = useState<TowerItem | null>(null);
  const [maintDesc, setMaintDesc] = useState('');
  const [maintType, setMaintType] = useState<'maintenance' | 'outage' | 'upgrade'>('maintenance');

  const [form, setForm] = useState({
    towerNumber: '',
    name: '',
    region: '',
    location: '',
    coordinates: '',
    status: 'active' as 'active' | 'offline' | 'maintenance',
    mikrotikDevice: '',
    sasNasId: '',
    ipAddress: '',
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/towers');
      const json = await res.json();
      if (res.ok) setTowers(json.towers ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm({
      towerNumber: `TWR-0${towers.length + 1}`,
      name: '',
      region: '',
      location: '',
      coordinates: '',
      status: 'active',
      mikrotikDevice: '',
      sasNasId: '',
      ipAddress: '',
      notes: '',
    });
    setShowForm(true);
  };

  const openEdit = (t: TowerItem) => {
    setEditing(t);
    setForm({
      towerNumber: t.towerNumber,
      name: t.name,
      region: t.region,
      location: t.location || '',
      coordinates: t.coordinates || '',
      status: t.status,
      mikrotikDevice: t.mikrotikDevice || '',
      sasNasId: t.sasNasId || '',
      ipAddress: t.ipAddress || '',
      notes: t.notes || '',
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editing ? `/api/towers/${editing.id}` : '/api/towers';
      const res = await authFetch(url, {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر حفظ البرج.');
      setShowForm(false);
      onNotify(editing ? 'تم تحديث بيانات البرج.' : 'تمت إضافة البرج بنجاح.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    }
  };

  const handleAddMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintTower) return;
    try {
      const res = await authFetch(`/api/towers/${maintTower.id}/maintenance`, {
        method: 'POST',
        body: JSON.stringify({ eventType: maintType, description: maintDesc }),
      });
      if (!res.ok) throw new Error('تعذر تسجيل الصيانة.');
      setMaintTower(null);
      setMaintDesc('');
      onNotify('تم تسجيل سجل الصيانة للبرج.');
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    }
  };

  const statusText = (s: string) =>
    s === 'active' ? 'نشط' : s === 'maintenance' ? 'تحت الصيانة' : 'متوقف';

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          إدارة الأبراج وأجهزة MikroTik / NAS والإيرادات والديون لكل موقع
        </p>
        <button
          type="button"
          onClick={openAdd}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة برج</span>
        </button>
      </div>

      {loading ? (
        <p className="text-xs text-slate-500 py-8">جارٍ تحميل الأبراج...</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {towers.map((t) => (
            <div
              key={t.id}
              className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-mono text-slate-500">{t.towerNumber} · {t.sasNasId || 'بدون NAS'}</p>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-2">
                      <Radio className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                      <span>{t.name}</span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">{t.region} {t.location ? `· ${t.location}` : ''}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      t.status === 'active'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : t.status === 'maintenance'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {statusText(t.status)}
                  </span>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500">المشتركين / النشطين</span>
                    <p className="font-mono tabular-nums font-semibold mt-0.5">
                      {t.subscribersCount} / {t.activeCount}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">المنتهية</span>
                    <p className="font-mono tabular-nums font-semibold mt-0.5 text-red-700 dark:text-red-400">
                      {t.expiredCount}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">الإيرادات</span>
                    <p className="font-mono tabular-nums font-semibold mt-0.5 text-emerald-700 dark:text-emerald-400">
                      {formatIqd(t.revenueIqd)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">الديون</span>
                    <p className="font-mono tabular-nums font-semibold mt-0.5 text-red-700 dark:text-red-400">
                      {formatIqd(t.debtIqd)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 text-[11px] text-slate-500 font-mono">
                  {t.mikrotikDevice || 'MikroTik غير محدد'} · {t.ipAddress || '—'}
                </div>

                {t.maintenanceLogs?.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    آخر سجل: {t.maintenanceLogs[0].description}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => openEdit(t)}
                  className="flex-1 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={() => setMaintTower(t)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>سجل صيانة</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 space-y-3 text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">{editing ? 'تعديل برج' : 'إضافة برج جديد'}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span>رقم البرج *</span>
                <input required value={form.towerNumber} onChange={(e) => setForm({ ...form, towerNumber: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>اسم البرج *</span>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </label>
              <label className="space-y-1">
                <span>المنطقة *</span>
                <input required value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </label>
              <label className="space-y-1">
                <span>الحالة</span>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="active">نشط</option>
                  <option value="maintenance">تحت الصيانة</option>
                  <option value="offline">متوقف</option>
                </select>
              </label>
              <label className="space-y-1">
                <span>جهاز MikroTik</span>
                <input value={form.mikrotikDevice} onChange={(e) => setForm({ ...form, mikrotikDevice: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>معرف NAS في SAS</span>
                <input value={form.sasNasId} onChange={(e) => setForm({ ...form, sasNasId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>عنوان IP</span>
                <input dir="ltr" value={form.ipAddress} onChange={(e) => setForm({ ...form, ipAddress: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>الإحداثيات</span>
                <input dir="ltr" value={form.coordinates} onChange={(e) => setForm({ ...form, coordinates: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="col-span-2 space-y-1">
                <span>الموقع / العنوان</span>
                <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-sky-700 text-white font-semibold cursor-pointer">حفظ البرج</button>
            </div>
          </form>
        </div>
      )}

      {maintTower && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleAddMaintenance} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-3 text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">سجل صيانة — {maintTower.name}</h3>
              <button type="button" onClick={() => setMaintTower(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <label className="block space-y-1">
              <span>نوع الحدث</span>
              <select value={maintType} onChange={(e) => setMaintType(e.target.value as typeof maintType)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="maintenance">صيانة مجدولة</option>
                <option value="outage">انقطاع / عطل</option>
                <option value="upgrade">ترقية أجهزة</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span>التفاصيل *</span>
              <textarea required rows={3} value={maintDesc} onChange={(e) => setMaintDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMaintTower(null)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-sky-700 text-white font-semibold cursor-pointer">تسجيل الحدث</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
