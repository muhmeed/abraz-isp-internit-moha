import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CreditCard, FileText, RefreshCw, UserPlus, Users } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { DashboardPayload } from '../types.ts';
import { formatIqd } from '../utils/billing.ts';

interface DashboardViewProps {
  onOpenSubscriber: (subscriberId: number) => void;
  onNavigateSubscribers: (filter?: string) => void;
  onQuickAddSubscriber?: () => void;
  onNavigateReceipts?: () => void;
}

export function DashboardView({
  onOpenSubscriber,
  onNavigateSubscribers,
  onQuickAddSubscriber,
  onNavigateReceipts,
}: DashboardViewProps) {
  const [period, setPeriod] = useState<'today' | 'week' | 'month' | 'year' | 'custom'>('month');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ period });
      if (period === 'custom' && fromDate && toDate) {
        qs.set('from', fromDate);
        qs.set('to', toDate);
      }
      const res = await authFetch(`/api/dashboard?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل لوحة التحكم.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل البيانات.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [period, fromDate, toDate]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          <div className="h-80 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 flex items-center justify-between gap-4">
        <span>{error || 'لا توجد بيانات للعرض حالياً.'}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium cursor-pointer"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const { kpis, statusDistribution, monthlyRevenue, towersBreakdown, alerts } = data;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Quick Admin Actions — effortless 1-tap access on mobile & desktop */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => onQuickAddSubscriber?.()}
          className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4 shrink-0" />
          <span>إضافة مشترك</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSubscribers('debt')}
          className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap"
        >
          <CreditCard className="w-4 h-4 shrink-0" />
          <span>تحصيل / دفعة</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateReceipts?.()}
          className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer whitespace-nowrap"
        >
          <FileText className="w-4 h-4 text-sky-600 shrink-0" />
          <span>وصولات PDF</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSubscribers('all')}
          className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer whitespace-nowrap"
        >
          <Users className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
          <span>إدارة المشتركين</span>
        </button>
      </div>

      {/* Period filter bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 w-fit">
          {[
            { id: 'today', label: 'اليوم' },
            { id: 'week', label: 'الأسبوع' },
            { id: 'month', label: 'الشهر' },
            { id: 'year', label: 'السنة' },
            { id: 'custom', label: 'فترة مخصصة' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id as typeof period)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                period === p.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {period === 'custom' && (
            <>
              <input
                type="date"
                aria-label="من تاريخ"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
              />
              <input
                type="date"
                aria-label="إلى تاريخ"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
              />
            </>
          )}
          <button
            type="button"
            onClick={loadDashboard}
            aria-label="تحديث المؤشرات"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Grid — flat hairline elevation, tabular figures */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigateSubscribers('all')}
          className="text-right p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي المشتركين</p>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums mt-1.5 text-slate-900 dark:text-white">
            {kpis.totalSubscribers}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            نشط {kpis.activeSubscribers} · موقوف {kpis.suspendedSubscribers}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSubscribers('expiring')}
          className="text-right p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-700 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">تنتهي خلال 3 أيام / منتهية</p>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums mt-1.5 text-amber-700 dark:text-amber-400">
            {kpis.expiringSubscribers}{' '}
            <span className="text-lg font-medium text-red-600 dark:text-red-400">
              / {kpis.expiredSubscribers}
            </span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">تحتاج متابعة وتجديد</p>
        </button>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">تحصيل الشهر الحالي</p>
          <p className="text-xl sm:text-2xl font-bold tabular-nums mt-1.5 text-emerald-700 dark:text-emerald-400">
            {formatIqd(kpis.monthCollectionIqd)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            اليوم: {formatIqd(kpis.todayCollectionIqd)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateSubscribers('debt')}
          className="text-right p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-red-400 dark:hover:border-red-700 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي الديون المستحقة</p>
          <p className="text-xl sm:text-2xl font-bold tabular-nums mt-1.5 text-red-700 dark:text-red-400">
            {formatIqd(kpis.totalRemainingIqd)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {kpis.debtSubscribers} مشترك متأخر مالياً
          </p>
        </button>
      </div>

      {/* Secondary Financial Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 px-5 py-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
        <div>
          <span className="text-slate-500 dark:text-slate-400">إجمالي المستحقات</span>
          <p className="text-sm font-semibold tabular-nums mt-1">{formatIqd(kpis.totalDueIqd)}</p>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">إجمالي المحصّل الكلي</span>
          <p className="text-sm font-semibold tabular-nums mt-1">{formatIqd(kpis.totalPaidIqd)}</p>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">متوسط الاشتراك</span>
          <p className="text-sm font-semibold tabular-nums mt-1">{formatIqd(kpis.avgSubscriptionIqd)}</p>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">الأبراج / الباقات</span>
          <p className="text-sm font-semibold tabular-nums mt-1">
            {kpis.towersCount} أبراج · {kpis.packagesCount} باقات
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              الإيرادات الشهرية والتحصيلات (IQD)
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">آخر 6 أشهر</span>
          </div>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyRevenue}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(value: unknown) => formatIqd(Number(value ?? 0))}
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="revenueIqd" name="المحصّل" fill="#0369a1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="debtIqd" name="الديون الحالية" fill="#dc2626" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            توزيع حالات الخدمة
          </h2>
          <div className="h-48 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusDistribution.filter((d) => d.value > 0)}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={76}
                  paddingAngle={2}
                >
                  {statusDistribution
                    .filter((d) => d.value > 0)
                    .map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {statusDistribution.map((s) => (
              <div key={s.name} className="flex items-center justify-between px-2 py-1 rounded bg-slate-50 dark:bg-slate-800/50">
                <span className="text-slate-700 dark:text-slate-300">{s.name}</span>
                <span className="font-mono tabular-nums font-semibold" style={{ color: s.color }}>
                  {s.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Towers Breakdown & Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            مؤشرات الأبراج والإيرادات
          </h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-2 text-right font-medium">البرج</th>
                <th className="py-2.5 px-2 text-right font-medium">المنطقة</th>
                <th className="py-2.5 px-2 text-center font-medium">المشتركين</th>
                <th className="py-2.5 px-2 text-center font-medium">النشطين</th>
                <th className="py-2.5 px-2 text-left font-medium">المحصّل</th>
                <th className="py-2.5 px-2 text-left font-medium">الديون</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {towersBreakdown.map((t) => (
                <tr key={t.towerId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-2 font-medium text-slate-900 dark:text-white">{t.name}</td>
                  <td className="py-3 px-2 text-slate-600 dark:text-slate-400">{t.region}</td>
                  <td className="py-3 px-2 text-center tabular-nums">{t.subscribers}</td>
                  <td className="py-3 px-2 text-center tabular-nums text-emerald-700 dark:text-emerald-400">
                    {t.active}
                  </td>
                  <td className="py-3 px-2 text-left font-mono tabular-nums">{formatIqd(t.revenueIqd)}</td>
                  <td className="py-3 px-2 text-left font-mono tabular-nums text-red-700 dark:text-red-400">
                    {formatIqd(t.debtIqd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col max-h-96">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              التنبيهات والتذكيرات ({alerts.length})
            </h2>
          </div>
          {alerts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              لا توجد تنبيهات حالياً.
            </p>
          ) : (
            <div className="space-y-2 overflow-y-auto pl-1">
              {alerts.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => a.subscriberId && onOpenSubscriber(a.subscriberId)}
                  className="w-full text-right p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                >
                  <p
                    className={`text-xs font-medium ${
                      a.level === 'danger'
                        ? 'text-red-700 dark:text-red-400'
                        : a.level === 'warning'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-sky-700 dark:text-sky-400'
                    }`}
                  >
                    {a.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {a.detail}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
