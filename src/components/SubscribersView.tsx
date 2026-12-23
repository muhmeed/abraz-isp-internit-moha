import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  RefreshCcw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PackageItem, ReceiptItem, SubscriberItem, TowerItem } from '../types.ts';
import {
  calculateEndDateFromStart,
  calculateRenewalEndDate,
  formatIqd,
  formatTodayIso,
  getFinancialStatusLabel,
  getServiceStatusLabel,
} from '../utils/billing.ts';

interface SubscribersViewProps {
  initialStatusFilter?: string;
  autoOpenAdd?: boolean;
  onAutoOpenHandled?: () => void;
  onOpenProfile: (subscriberId: number) => void;
  onOpenReceipt: (receipt: ReceiptItem) => void;
  onOpenWhatsApp: (subscriber: SubscriberItem) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function SubscribersView({
  initialStatusFilter = 'all',
  autoOpenAdd = false,
  onAutoOpenHandled,
  onOpenProfile,
  onOpenReceipt,
  onOpenWhatsApp,
  onNotify,
}: SubscribersViewProps) {
  const [items, setItems] = useState<SubscriberItem[]>([]);
  const [towers, setTowers] = useState<TowerItem[]>([]);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [towerFilter, setTowerFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');

  // Action modals
  const [showAddEdit, setShowAddEdit] = useState(false);
  const [editingSub, setEditingSub] = useState<SubscriberItem | null>(null);
  const [paymentSub, setPaymentSub] = useState<SubscriberItem | null>(null);
  const [renewSub, setRenewSub] = useState<SubscriberItem | null>(null);
  const [pkgSub, setPkgSub] = useState<SubscriberItem | null>(null);
  const [transferSub, setTransferSub] = useState<SubscriberItem | null>(null);
  const [resetSub, setResetSub] = useState<SubscriberItem | null>(null);
  const [deleteSub, setDeleteSub] = useState<SubscriberItem | null>(null);
  const [actionReason, setActionReason] = useState('');

  // Add/edit form state
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    region: '',
    address: '',
    towerId: '',
    packageId: '',
    sasUsername: '',
    monthlyPriceIqd: '',
    startDate: formatTodayIso(),
    monthsCount: '1',
    endDate: calculateEndDateFromStart(formatTodayIso(), 1),
    initialPaidIqd: '0',
    paymentMethod: 'cash',
    notes: '',
  });

  // Payment form state
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payNotes, setPayNotes] = useState('');
  const [issueReceiptNow, setIssueReceiptNow] = useState(true);

  // Renew form state
  const [renewMonths, setRenewMonths] = useState(1);
  const [renewPaidNow, setRenewPaidNow] = useState('');
  const [renewMethod, setRenewMethod] = useState('cash');
  const [renewNotes, setRenewNotes] = useState('');
  const [simulateFail, setSimulateFail] = useState(false);

  // Change package / Transfer tower state
  const [newPkgId, setNewPkgId] = useState('');
  const [newTowerId, setNewTowerId] = useState('');
  const [transferReason, setTransferReason] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const loadMeta = async () => {
    const [tRes, pRes] = await Promise.all([authFetch('/api/towers'), authFetch('/api/packages')]);
    if (tRes.ok) setTowers((await tRes.json()).towers ?? []);
    if (pRes.ok) setPackages((await pRes.json()).packages ?? []);
  };

  const loadSubscribers = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: '15',
        status: statusFilter,
        sortBy,
      });
      if (search.trim()) qs.set('search', search.trim());
      if (towerFilter) qs.set('towerId', towerFilter);

      const res = await authFetch(`/api/subscribers?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل المشتركين.');
      setItems(json.subscribers ?? []);
      setTotal(json.total ?? 0);
      setTotalPages(json.totalPages ?? 1);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تحميل المشتركين.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    loadSubscribers();
  }, [page, statusFilter, towerFilter, sortBy, search]);

  useEffect(() => {
    if (autoOpenAdd && (towers.length > 0 || packages.length > 0)) {
      openAddModal();
      onAutoOpenHandled?.();
    }
  }, [autoOpenAdd, towers.length, packages.length]);

  const openAddModal = () => {
    setEditingSub(null);
    const defaultPkg = packages[0];
    const today = formatTodayIso();
    setForm({
      fullName: '',
      phone: '',
      region: towers[0]?.region || '',
      address: '',
      towerId: towers[0] ? String(towers[0].id) : '',
      packageId: defaultPkg ? String(defaultPkg.id) : '',
      sasUsername: '',
      monthlyPriceIqd: defaultPkg ? String(defaultPkg.priceIqd) : '',
      startDate: today,
      monthsCount: '1',
      endDate: calculateEndDateFromStart(today, 1),
      initialPaidIqd: '0',
      paymentMethod: 'cash',
      notes: '',
    });
    setShowAddEdit(true);
  };

  const openEditModal = (sub: SubscriberItem) => {
    setEditingSub(sub);
    setForm({
      fullName: sub.fullName,
      phone: sub.phone,
      region: sub.region,
      address: sub.address || '',
      towerId: String(sub.towerId),
      packageId: String(sub.packageId),
      sasUsername: sub.sasUsername || '',
      monthlyPriceIqd: String(sub.monthlyPriceIqd),
      startDate: sub.startDate,
      monthsCount: String(sub.monthsCount ?? 1),
      endDate: sub.endDate,
      initialPaidIqd: '0',
      paymentMethod: 'cash',
      notes: sub.notes || '',
    });
    setShowAddEdit(true);
  };

  const handleSaveSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const url = editingSub ? `/api/subscribers/${editingSub.id}` : '/api/subscribers';
      const method = editingSub ? 'PUT' : 'POST';
      const payload = editingSub
        ? {
            fullName: form.fullName,
            phone: form.phone,
            region: form.region,
            address: form.address,
            sasUsername: form.sasUsername || null,
            monthlyPriceIqd: Number(form.monthlyPriceIqd),
            startDate: form.startDate,
            endDate: form.endDate,
            notes: form.notes,
          }
        : {
            fullName: form.fullName,
            phone: form.phone,
            region: form.region,
            address: form.address,
            towerId: Number(form.towerId),
            packageId: Number(form.packageId),
            sasUsername: form.sasUsername || undefined,
            monthlyPriceIqd: form.monthlyPriceIqd ? Number(form.monthlyPriceIqd) : undefined,
            startDate: form.startDate,
            monthsCount: Number(form.monthsCount || 1),
            endDate: form.endDate,
            initialPaidIqd: Number(form.initialPaidIqd || 0),
            paymentMethod: form.paymentMethod,
            notes: form.notes,
          };

      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر حفظ المشترك.');
      setShowAddEdit(false);
      onNotify(editingSub ? 'تم تحديث بيانات المشترك بنجاح.' : 'تمت إضافة المشترك بنجاح.');
      loadSubscribers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentSub) return;
    setSubmitting(true);
    try {
      const res = await authFetch(`/api/subscribers/${paymentSub.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amountIqd: Number(payAmount),
          paymentMethod: payMethod,
          issueReceipt: issueReceiptNow,
          notes: payNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تسجيل الدفعة.');
      setPaymentSub(null);
      onNotify('تم تسجيل الدفعة المالية بنجاح.');
      loadSubscribers();
      if (json.receipt) onOpenReceipt(json.receipt);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewSub) return;
    setSubmitting(true);
    try {
      const res = await authFetch(`/api/subscribers/${renewSub.id}/renew`, {
        method: 'POST',
        body: JSON.stringify({
          monthsCount: renewMonths,
          paidNowIqd: Number(renewPaidNow || 0),
          paymentMethod: renewMethod,
          notes: renewNotes,
          simulateSasFailure: simulateFail,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'فشل تجديد الاشتراك.');
      setRenewSub(null);
      onNotify(json.sasMessage || 'تم تفعيل وتجديد الاشتراك بنجاح.');
      loadSubscribers();
      if (json.receipt) onOpenReceipt(json.receipt);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgSub || !newPkgId) return;
    setSubmitting(true);
    try {
      const res = await authFetch(`/api/subscribers/${pkgSub.id}/change-package`, {
        method: 'POST',
        body: JSON.stringify({ newPackageId: Number(newPkgId) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تغيير الباقة.');
      setPkgSub(null);
      onNotify(json.message || 'تم تغيير الباقة بنجاح.');
      loadSubscribers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferTower = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferSub || !newTowerId) return;
    setSubmitting(true);
    try {
      const res = await authFetch(`/api/subscribers/${transferSub.id}/transfer-tower`, {
        method: 'POST',
        body: JSON.stringify({ newTowerId: Number(newTowerId), reason: transferReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر نقل المشترك.');
      setTransferSub(null);
      onNotify(json.message || 'تم نقل المشترك وحفظ السجل التاريخي.');
      loadSubscribers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSuspend = async (sub: SubscriberItem) => {
    const suspend = sub.serviceStatus !== 'suspended';
    try {
      const res = await authFetch(`/api/subscribers/${sub.id}/toggle-status`, {
        method: 'POST',
        body: JSON.stringify({ suspend, reason: suspend ? 'إيقاف إداري' : 'إعادة تفعيل الخدمة' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحديث الحالة.');
      onNotify(suspend ? 'تم إيقاف خدمة المشترك إدارياً.' : 'تمت إعادة تفعيل الخدمة بنجاح.');
      loadSubscribers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    }
  };

  const handleQuickReceipt = async (sub: SubscriberItem) => {
    try {
      const res = await authFetch(`/api/subscribers/${sub.id}/quick-receipt`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر إصدار الوصل.');
      if (json.receipt) onOpenReceipt(json.receipt);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر فتح الوصل.', 'error');
    }
  };

  const handleResetBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetSub) return;
    setSubmitting(true);
    try {
      const res = await authFetch(`/api/subscribers/${resetSub.id}/reset-balance`, {
        method: 'POST',
        body: JSON.stringify({ reason: actionReason.trim() || 'تصفير إداري للذمة المالية' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تصفير الحساب.');
      setResetSub(null);
      setActionReason('');
      onNotify(`تم تصفير حساب ${resetSub.fullName} بنجاح.`);
      loadSubscribers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteSub) return;
    setSubmitting(true);
    try {
      const res = await authFetch(`/api/subscribers/${deleteSub.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: actionReason.trim() || 'حذف إداري للحساب' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر حذف الحساب.');
      setDeleteSub(null);
      setActionReason('');
      onNotify(`تم حذف حساب ${deleteSub.fullName} مع حفظ الوصولات للتدقيق.`);
      loadSubscribers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'حدث خطأ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedNewPkg = packages.find((p) => String(p.id) === newPkgId);

  const openPaymentModal = (sub: SubscriberItem) => {
    setPaymentSub(sub);
    setPayAmount(String(sub.remainingIqd > 0 ? sub.remainingIqd : sub.monthlyPriceIqd));
    setPayNotes('');
  };

  const openRenewModal = (sub: SubscriberItem) => {
    setRenewSub(sub);
    setRenewMonths(1);
    setRenewPaidNow(String(sub.monthlyPriceIqd));
    setRenewNotes('');
    setSimulateFail(false);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="بحث بالاسم، الهاتف، الرقم أو المنطقة..."
              aria-label="بحث في المشتركين"
              className="w-full pr-9 pl-3 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <select
            aria-label="تصفية حسب الحالة"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <option value="all">كل الحالات</option>
            <option value="active">نشط</option>
            <option value="expiring">قريب الانتهاء</option>
            <option value="expired">منتهي</option>
            <option value="suspended">موقوف</option>
            <option value="debt">مدين</option>
            <option value="paid">مسدد</option>
          </select>

          <select
            aria-label="تصفية حسب البرج"
            value={towerFilter}
            onChange={(e) => {
              setTowerFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <option value="">كل الأبراج</option>
            {towers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            aria-label="الترتيب"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="px-3 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <option value="createdAt">الأحدث</option>
            <option value="endDate">الأقرب انتهاءً</option>
            <option value="remainingDesc">الأكثر ديناً</option>
            <option value="name">الاسم</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة مشترك جديد</span>
        </button>
      </div>

      {/* MOBILE CARD VIEW — clear details & large labeled action buttons */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">جارٍ تحميل المشتركين...</div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            لا يوجد مشتركين مطابقين لخيارات البحث.
          </div>
        ) : (
          items.map((sub) => (
            <div
              key={sub.id}
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenProfile(sub.id)}
                  className="text-right min-w-0 cursor-pointer"
                >
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{sub.fullName}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {sub.subscriberNumber} · {sub.packageName} · {sub.towerName}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono mt-0.5" dir="ltr">
                    {sub.phone}
                  </p>
                </button>
                <div className="text-left text-[11px] shrink-0">
                  <span
                    className={`font-bold ${
                      sub.serviceStatus === 'active'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : sub.serviceStatus === 'expiring'
                          ? 'text-amber-700 dark:text-amber-400'
                          : sub.serviceStatus === 'expired'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-500'
                    }`}
                  >
                    {getServiceStatusLabel(sub.serviceStatus)}
                  </span>
                  <div className="text-slate-400 font-mono tabular-nums mt-0.5">{sub.endDate}</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 text-center text-[11px] tabular-nums">
                <div>
                  <span className="text-slate-500 block">السعر</span>
                  <strong className="font-mono">{formatIqd(sub.monthlyPriceIqd)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">الواصل</span>
                  <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                    {formatIqd(sub.totalPaidIqd)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">المتبقي</span>
                  <strong className={`font-mono ${sub.remainingIqd > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-500'}`}>
                    {formatIqd(sub.remainingIqd)}
                  </strong>
                </div>
              </div>

              {/* Primary 1-tap actions */}
              <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => openPaymentModal(sub)}
                  className="min-h-[42px] flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>تسجيل دفعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenWhatsApp(sub)}
                  className="min-h-[42px] flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>واتساب</span>
                </button>
              </div>

              {/* Secondary labeled admin actions */}
              <div className="grid grid-cols-4 gap-1.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => handleQuickReceipt(sub)}
                  className="py-2 flex flex-col items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-sky-600" />
                  <span>وصل PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => openRenewModal(sub)}
                  className="py-2 flex flex-col items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <RefreshCcw className="w-3.5 h-3.5 text-sky-600" />
                  <span>تجديد</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPkgSub(sub);
                    setNewPkgId(String(sub.packageId));
                  }}
                  className="py-2 flex flex-col items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>تغيير باقة</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransferSub(sub);
                    setNewTowerId(String(sub.towerId));
                    setTransferReason('');
                  }}
                  className="py-2 flex flex-col items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>نقل برج</span>
                </button>
              </div>

              {/* Manage / Reset / Delete row */}
              <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => onOpenProfile(sub.id)}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>الملف</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(sub)}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>تعديل</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetSub(sub);
                    setActionReason('');
                  }}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-amber-700 dark:text-amber-400 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>تصفير</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteSub(sub);
                    setActionReason('');
                  }}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-red-600 dark:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* DESKTOP TABLE VIEW */}
      <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 text-right font-medium">المشترك</th>
                <th className="py-3 px-3 text-right font-medium">الهاتف</th>
                <th className="py-3 px-3 text-right font-medium">البرج · المنطقة</th>
                <th className="py-3 px-3 text-right font-medium">الانتهاء</th>
                <th className="py-3 px-3 text-left font-medium">السعر</th>
                <th className="py-3 px-3 text-left font-medium">الواصل</th>
                <th className="py-3 px-3 text-left font-medium">المتبقي</th>
                <th className="py-3 px-3 text-right font-medium">الحالة</th>
                <th className="py-3 px-4 text-center font-medium">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    جارٍ تحميل المشتركين...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500">
                    لا يوجد مشتركين مطابقين لخيارات البحث الحالية.
                  </td>
                </tr>
              ) : (
                items.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(sub.id)}
                        className="text-right hover:text-sky-700 dark:hover:text-sky-400 cursor-pointer"
                      >
                        <p className="font-semibold text-slate-900 dark:text-white">{sub.fullName}</p>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                          {sub.subscriberNumber} · {sub.packageName}
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300" dir="ltr">
                      {sub.phone}
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400">
                      {sub.towerName} · {sub.region}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums">
                      <div>{sub.endDate}</div>
                      <div className="text-[11px] text-slate-500">{sub.monthsCount ?? 1} شهر</div>
                    </td>
                    <td className="py-3 px-3 text-left font-mono tabular-nums">{formatIqd(sub.monthlyPriceIqd)}</td>
                    <td className="py-3 px-3 text-left font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatIqd(sub.totalPaidIqd)}
                    </td>
                    <td
                      className={`py-3 px-3 text-left font-mono tabular-nums font-semibold ${
                        sub.remainingIqd > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-500'
                      }`}
                    >
                      {formatIqd(sub.remainingIqd)}
                    </td>
                    <td className="py-3 px-3 text-[11px]">
                      <span
                        className={`font-semibold ${
                          sub.serviceStatus === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : sub.serviceStatus === 'expiring'
                              ? 'text-amber-700 dark:text-amber-400'
                              : sub.serviceStatus === 'expired'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-slate-500'
                        }`}
                      >
                        {getServiceStatusLabel(sub.serviceStatus)}
                      </span>
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="text-slate-600 dark:text-slate-400">
                        {getFinancialStatusLabel(sub.financialStatus)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-0.5">
                        <button type="button" title="تسجيل دفعة" aria-label={`دفعة ${sub.fullName}`} onClick={() => openPaymentModal(sub)} className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 cursor-pointer">
                          <CreditCard className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" title="تجديد الاشتراك" aria-label={`تجديد ${sub.fullName}`} onClick={() => openRenewModal(sub)} className="p-1.5 rounded-lg hover:bg-sky-100 dark:hover:bg-sky-950/60 text-sky-700 dark:text-sky-400 cursor-pointer">
                          <RefreshCcw className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" title="إصدار / تصدير وصل PDF" aria-label={`وصل ${sub.fullName}`} onClick={() => handleQuickReceipt(sub)} className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer">
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" title="إرسال واتساب" aria-label={`واتساب ${sub.fullName}`} onClick={() => onOpenWhatsApp(sub)} className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 cursor-pointer">
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" title="تغيير الباقة" aria-label={`باقة ${sub.fullName}`} onClick={() => { setPkgSub(sub); setNewPkgId(String(sub.packageId)); }} className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer">
                          <Package className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" title="نقل برج" aria-label={`نقل ${sub.fullName}`} onClick={() => { setTransferSub(sub); setNewTowerId(String(sub.towerId)); setTransferReason(''); }} className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer">
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" title="تصفير الحساب" aria-label={`تصفير ${sub.fullName}`} onClick={() => { setResetSub(sub); setActionReason(''); }} className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-700 dark:text-amber-400 cursor-pointer">
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" title="تعديل" aria-label={`تعديل ${sub.fullName}`} onClick={() => openEditModal(sub)} className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" title={sub.serviceStatus === 'suspended' ? 'تفعيل' : 'إيقاف'} aria-label={`حالة ${sub.fullName}`} onClick={() => handleToggleSuspend(sub)} className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer">
                          {sub.serviceStatus === 'suspended' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Ban className="w-3.5 h-3.5 text-amber-600" />}
                        </button>
                        <button type="button" title="حذف الحساب" aria-label={`حذف ${sub.fullName}`} onClick={() => { setDeleteSub(sub); setActionReason(''); }} className="p-1.5 rounded-lg hover:bg-red-100 dark:hover:bg-red-950/60 text-red-600 dark:text-red-400 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
        <span className="tabular-nums">الإجمالي: {total}</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer">
            السابق
          </button>
          <span className="tabular-nums">
            {page} / {totalPages}
          </span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer">
            التالي
          </button>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {showAddEdit && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveSubscriber} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-6 space-y-4 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">{editingSub ? 'تعديل بيانات المشترك' : 'إضافة مشترك جديد'}</h3>
              <button type="button" onClick={() => setShowAddEdit(false)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span>الاسم الكامل *</span>
                <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </label>
              <label className="space-y-1">
                <span>رقم الهاتف *</span>
                <input required dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="07701234567" className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>المنطقة / الحي *</span>
                <input required value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </label>
              <label className="space-y-1">
                <span>اسم المستخدم في SAS (اختياري)</span>
                <input dir="ltr" value={form.sasUsername} onChange={(e) => setForm({ ...form, sasUsername: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              {!editingSub && (
                <>
                  <label className="space-y-1">
                    <span>البرج *</span>
                    <select required value={form.towerId} onChange={(e) => setForm({ ...form, towerId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                      {towers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span>الباقة *</span>
                    <select
                      required
                      value={form.packageId}
                      onChange={(e) => {
                        const pkg = packages.find((p) => String(p.id) === e.target.value);
                        setForm({ ...form, packageId: e.target.value, monthlyPriceIqd: pkg ? String(pkg.priceIqd) : form.monthlyPriceIqd });
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {packages.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatIqd(p.priceIqd)})</option>)}
                    </select>
                  </label>
                </>
              )}
              <label className="space-y-1">
                <span>سعر الاشتراك الشهري (IQD)</span>
                <input type="number" required value={form.monthlyPriceIqd} onChange={(e) => setForm({ ...form, monthlyPriceIqd: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </label>
              <label className="space-y-1">
                <span>العنوان (اختياري)</span>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </label>
              <label className="space-y-1">
                <span>تاريخ بداية الاشتراك</span>
                <input
                  type="date"
                  required
                  value={form.startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setForm({ ...form, startDate: nextStart, endDate: nextStart ? calculateEndDateFromStart(nextStart, Number(form.monthsCount || 1)) : form.endDate });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
              {!editingSub && (
                <label className="space-y-1">
                  <span>عدد الأشهر (يحسب الانتهاء تلقائياً)</span>
                  <select
                    value={form.monthsCount}
                    onChange={(e) => setForm({ ...form, monthsCount: e.target.value, endDate: form.startDate ? calculateEndDateFromStart(form.startDate, Number(e.target.value)) : form.endDate })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="1">شهر واحد</option>
                    <option value="2">شهران</option>
                    <option value="3">3 أشهر</option>
                    <option value="6">6 أشهر</option>
                    <option value="12">12 شهراً (سنة)</option>
                  </select>
                </label>
              )}
              <label className="space-y-1">
                <span>تاريخ نهاية الاشتراك (تلقائي)</span>
                <input type="date" required value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              </label>
              {!editingSub && (
                <>
                  <div className="sm:col-span-2 p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 flex items-center justify-between text-xs tabular-nums">
                    <span>إجمالي المستحق المحسوب ({form.monthsCount} شهر):</span>
                    <strong className="font-mono text-sky-800 dark:text-sky-300">{formatIqd(Number(form.monthlyPriceIqd || 0) * Number(form.monthsCount || 1))}</strong>
                  </div>
                  <label className="space-y-1">
                    <span>المبلغ المستلم عند التسجيل (IQD)</span>
                    <input type="number" min="0" value={form.initialPaidIqd} onChange={(e) => setForm({ ...form, initialPaidIqd: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span>طريقة الدفع</span>
                    <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                      <option value="cash">نقداً</option>
                      <option value="bank_transfer">تحويل إلكتروني</option>
                      <option value="e_wallet">محفظة إلكترونية</option>
                      <option value="other">أخرى</option>
                    </select>
                  </label>
                </>
              )}
              <label className="sm:col-span-2 space-y-1">
                <span>ملاحظات</span>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setShowAddEdit(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-bold rounded-lg bg-sky-700 hover:bg-sky-800 text-white cursor-pointer disabled:opacity-60">{submitting ? 'جارٍ الحفظ...' : 'حفظ المشترك'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Modal */}
      {paymentSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleRecordPayment} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">تسجيل دفعة — {paymentSub.fullName}</h3>
              <button type="button" onClick={() => setPaymentSub(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs flex justify-between tabular-nums">
              <span>المتبقي الحالي:</span>
              <strong className="text-red-700 dark:text-red-400">{formatIqd(paymentSub.remainingIqd)}</strong>
            </div>
            <label className="block text-xs space-y-1">
              <span>المبلغ المستلم فعلياً (IQD) *</span>
              <input type="number" min="1" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-base" />
            </label>
            <label className="block text-xs space-y-1">
              <span>طريقة الدفع</span>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="cash">نقداً</option>
                <option value="bank_transfer">تحويل إلكتروني</option>
                <option value="e_wallet">محفظة إلكترونية</option>
                <option value="other">أخرى</option>
              </select>
            </label>
            <label className="block text-xs space-y-1">
              <span>ملاحظات</span>
              <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={issueReceiptNow} onChange={(e) => setIssueReceiptNow(e.target.checked)} />
              <span>إصدار وعرض وصل PDF فور تثبيت الدفعة</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPaymentSub(null)} className="px-4 py-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" disabled={submitting} className="px-5 py-2.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer">{submitting ? 'جارٍ التسجيل...' : 'تثبيت الدفعة'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Renew Modal */}
      {renewSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleRenew} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">تفعيل / تجديد اشتراك — {renewSub.fullName}</h3>
              <button type="button" onClick={() => setRenewSub(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs space-y-1 tabular-nums">
              <p>الأشهر المسجلة: <strong>{renewSub.monthsCount ?? 1} شهر</strong></p>
              <p>الانتهاء الجديد التلقائي: <strong className="text-sky-700 dark:text-sky-400">{calculateRenewalEndDate({ currentEndDate: renewSub.endDate, monthsCount: renewMonths }).newEndDate}</strong></p>
              <p>قيمة التجديد: <strong>{formatIqd(renewSub.monthlyPriceIqd * renewMonths)}</strong></p>
              <p className="font-semibold text-red-600 dark:text-red-400">
                المتبقي بذمة المشترك: {formatIqd(Math.max(0, renewSub.monthlyPriceIqd * renewMonths - Number(renewPaidNow || 0)))}
              </p>
            </div>
            <label className="block text-xs space-y-1">
              <span>المدة</span>
              <select value={renewMonths} onChange={(e) => { const m = Number(e.target.value); setRenewMonths(m); setRenewPaidNow(String(renewSub.monthlyPriceIqd * m)); }} className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value={1}>شهر واحد</option>
                <option value={2}>شهران</option>
                <option value={3}>3 أشهر</option>
                <option value={6}>6 أشهر</option>
                <option value={12}>12 شهراً</option>
              </select>
            </label>
            <label className="block text-xs space-y-1">
              <span>المبلغ المستلم الآن (IQD)</span>
              <input type="number" min="0" value={renewPaidNow} onChange={(e) => setRenewPaidNow(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            </label>
            <label className="flex items-center gap-2 text-[11px] text-slate-500">
              <input type="checkbox" checked={simulateFail} onChange={(e) => setSimulateFail(e.target.checked)} />
              <span>اختبار فشل اتصال SAS (للتحقق من عدم تسجيل تجديد وهمي)</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRenewSub(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-bold rounded-lg bg-sky-700 hover:bg-sky-800 text-white cursor-pointer">{submitting ? 'جارٍ التفعيل...' : 'تأكيد التفعيل'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Change Package Modal */}
      {pkgSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleChangePackage} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">تغيير الباقة — {pkgSub.fullName}</h3>
              <button type="button" onClick={() => setPkgSub(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <label className="block text-xs space-y-1">
              <span>الباقة الجديدة</span>
              <select value={newPkgId} onChange={(e) => setNewPkgId(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                {packages.map((p) => <option key={p.id} value={p.id}>{p.name} — {formatIqd(p.priceIqd)}</option>)}
              </select>
            </label>
            {selectedNewPkg && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs tabular-nums">
                فرق السعر الشهري: <strong>{formatIqd(selectedNewPkg.priceIqd - pkgSub.monthlyPriceIqd)}</strong>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPkgSub(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-bold rounded-lg bg-sky-700 hover:bg-sky-800 text-white cursor-pointer">تأكيد التغيير</button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer Tower Modal */}
      {transferSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleTransferTower} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">نقل المشترك بين الأبراج — {transferSub.fullName}</h3>
              <button type="button" onClick={() => setTransferSub(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <label className="block text-xs space-y-1">
              <span>البرج الجديد</span>
              <select value={newTowerId} onChange={(e) => setNewTowerId(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                {towers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="block text-xs space-y-1">
              <span>سبب النقل *</span>
              <input required value={transferReason} onChange={(e) => setTransferReason(e.target.value)} placeholder="مثال: تحسين جودة الإشارة" className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setTransferSub(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-bold rounded-lg bg-sky-700 hover:bg-sky-800 text-white cursor-pointer">تأكيد النقل</button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Balance Modal */}
      {resetSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleResetBalance} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-amber-700 dark:text-amber-400">تصفير حساب المشترك</h3>
              <button type="button" onClick={() => setResetSub(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              هل تريد تصفير الذمة المالية المتبقية (<strong>{formatIqd(resetSub.remainingIqd)}</strong>) للمشترك <strong>{resetSub.fullName}</strong>؟ سيتم حفظ جميع الدفعات السابقة في السجل التدقيقي.
            </p>
            <label className="block text-xs space-y-1">
              <span>سبب التصفير (اختياري)</span>
              <input value={actionReason} onChange={(e) => setActionReason(e.target.value)} placeholder="مثال: إعفاء أو تسوية نقدية خارج النظام" className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setResetSub(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white cursor-pointer">{submitting ? 'جارٍ التصفير...' : 'تأكيد تصفير الحساب'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Subscriber Modal */}
      {deleteSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleDeleteSubscriber} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-red-700 dark:text-red-400">حذف حساب المشترك</h3>
              <button type="button" onClick={() => setDeleteSub(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              تأكيد حذف حساب <strong>{deleteSub.fullName}</strong> ({deleteSub.subscriberNumber})؟ سيختفي الحساب من القوائم مع بقاء الوصولات وسجل العمليات محفوظة للتدقيق.
            </p>
            <label className="block text-xs space-y-1">
              <span>سبب الحذف (اختياري)</span>
              <input value={actionReason} onChange={(e) => setActionReason(e.target.value)} placeholder="مثال: إنهاء الاشتراك نهائياً" className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeleteSub(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">إلغاء</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-bold rounded-lg bg-red-600 hover:bg-red-700 text-white cursor-pointer">{submitting ? 'جارٍ الحذف...' : 'تأكيد حذف الحساب'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
