import { useEffect, useState } from 'react';
import {
  BarChart3,
  CreditCard,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Radio,
  RefreshCcw,
  Settings,
  Sun,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { authFetch, logOut, setAdminSessionToken } from './lib/firebase.ts';
import type { NavSection, OperatorInfo, ReceiptItem, SubscriberItem, SystemSettings } from './types.ts';
import { AbrazLogo } from './components/AbrazLogo.tsx';
import { LoginView } from './components/LoginView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { SubscribersView } from './components/SubscribersView.tsx';
import { TowersView } from './components/TowersView.tsx';
import { PackagesView } from './components/PackagesView.tsx';
import { PaymentsView, ReceiptsView, ReportsView } from './components/FinanceViews.tsx';
import { AuditLogView, SasIntegrationView, SettingsView } from './components/SystemViews.tsx';
import { SubscriberProfileModal } from './components/SubscriberProfileModal.tsx';
import { ReceiptPrintView } from './components/ReceiptPrintView.tsx';
import { WhatsAppModal } from './components/WhatsAppModal.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import operatorAvatarImg from './assets/images/operator_avatar_1798062758306.jpg';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
  { id: 'subscribers', label: 'المشتركين', icon: Users },
  { id: 'towers', label: 'الأبراج', icon: Radio },
  { id: 'packages', label: 'الباقات', icon: Package },
  { id: 'subscriptions', label: 'الاشتراكات', icon: RefreshCcw },
  { id: 'payments', label: 'الدفعات', icon: CreditCard },
  { id: 'receipts', label: 'الوصولات', icon: FileText },
  { id: 'reports', label: 'التقارير', icon: BarChart3 },
  { id: 'sas', label: 'تكامل SAS', icon: Webhook },
  { id: 'audit', label: 'سجل العمليات', icon: History },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('abraz-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [operator, setOperator] = useState<OperatorInfo | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [subFilterPreset, setSubFilterPreset] = useState<string>('all');
  const [autoOpenAdd, setAutoOpenAdd] = useState(false);
  const [subRefreshKey, setSubRefreshKey] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [profileSubscriberId, setProfileSubscriberId] = useState<number | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<ReceiptItem | null>(null);
  const [whatsappSubscriber, setWhatsappSubscriber] = useState<SubscriberItem | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('abraz-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const handleAdminAuthenticated = async (token: string, op: OperatorInfo) => {
    setAdminSessionToken(token);
    setOperator(op);
    setAuthError(null);
    try {
      const sRes = await authFetch('/api/settings');
      if (sRes.ok) {
        const sJson = await sRes.json();
        setSettings(sJson.settings);
      }
    } catch {
      // non-blocking
    }
  };

  const handleLogout = async () => {
    setAdminSessionToken(null);
    setOperator(null);
    setSettings(null);
    setProfileSubscriberId(null);
    setReceiptPreview(null);
    setWhatsappSubscriber(null);
    try {
      await logOut();
    } catch {
      // ignore
    }
  };

  const notify = (msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  };

  const handleReprintReceipt = async (receiptId: number) => {
    try {
      await authFetch(`/api/receipts/${receiptId}/reprint`, { method: 'POST' });
    } catch {
      // non-blocking
    }
  };

  if (!operator) {
    return (
      <>
        <OfflineIndicator />
        <LoginView
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((d) => !d)}
          authError={authError}
          onAdminAuthenticated={handleAdminAuthenticated}
        />
      </>
    );
  }

  const currentNavMeta = NAV_ITEMS.find((n) => n.id === activeNav) ?? NAV_ITEMS[0];

  const handleNavigate = (nav: NavSection, filter?: string, openAddModal = false) => {
    setActiveNav(nav);
    setAutoOpenAdd(openAddModal);
    if (filter) setSubFilterPreset(filter);
    else if (nav === 'subscriptions') setSubFilterPreset('expiring');
    else setSubFilterPreset('all');
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <OfflineIndicator />

      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col w-62 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <AbrazLogo />
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="القائمة الرئيسية">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-sky-700 text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            {!avatarFailed ? (
              <img
                src={operatorAvatarImg}
                alt={operator.displayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-9 h-9 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-sky-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
                A
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate text-slate-900 dark:text-white">
                {operator.displayName}
              </p>
              <p className="text-[11px] text-slate-500 truncate">{operator.role}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-red-600 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-68 max-w-[82vw] bg-white dark:bg-slate-900 h-full flex flex-col border-l border-slate-200 dark:border-slate-800">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <AbrazLogo />
              <button
                type="button"
                aria-label="إغلاق القائمة"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-xs font-semibold cursor-pointer ${
                      active ? 'bg-sky-700 text-white' : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <PWAInstallButton />
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-red-600 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="فتح القائمة الجانبية"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -mr-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
              {currentNavMeta.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1400px] w-full mx-auto">
          {activeNav === 'dashboard' && (
            <DashboardView
              onOpenSubscriber={(id) => setProfileSubscriberId(id)}
              onNavigateSubscribers={(filter) => handleNavigate('subscribers', filter)}
              onQuickAddSubscriber={() => handleNavigate('subscribers', 'all', true)}
              onNavigateReceipts={() => handleNavigate('receipts')}
            />
          )}
          {(activeNav === 'subscribers' || activeNav === 'subscriptions') && (
            <SubscribersView
              key={`${activeNav}-${subFilterPreset}-${subRefreshKey}`}
              initialStatusFilter={subFilterPreset}
              autoOpenAdd={autoOpenAdd}
              onAutoOpenHandled={() => setAutoOpenAdd(false)}
              onOpenProfile={(id) => setProfileSubscriberId(id)}
              onOpenReceipt={(r) => setReceiptPreview(r)}
              onOpenWhatsApp={(s) => setWhatsappSubscriber(s)}
              onNotify={notify}
            />
          )}
          {activeNav === 'towers' && <TowersView onNotify={notify} />}
          {activeNav === 'packages' && <PackagesView onNotify={notify} />}
          {activeNav === 'payments' && <PaymentsView onNotify={notify} />}
          {activeNav === 'receipts' && <ReceiptsView onOpenReceipt={(r) => setReceiptPreview(r)} />}
          {activeNav === 'reports' && <ReportsView />}
          {activeNav === 'sas' && <SasIntegrationView onNotify={notify} />}
          {activeNav === 'audit' && <AuditLogView />}
          {activeNav === 'settings' && (
            <SettingsView settings={settings} onSaved={setSettings} onNotify={notify} />
          )}
        </main>
      </div>

      {/* Native-like Mobile Bottom Navigation Bar */}
      <nav
        aria-label="التنقل السريع على الهاتف"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]"
      >
        {[
          { id: 'dashboard' as NavSection, label: 'الرئيسية', icon: LayoutDashboard },
          { id: 'subscribers' as NavSection, label: 'المشتركين', icon: Users },
          { id: 'payments' as NavSection, label: 'الدفعات', icon: CreditCard },
          { id: 'receipts' as NavSection, label: 'الوصولات', icon: FileText },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                active ? 'text-sky-700 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
          <span>القائمة</span>
        </button>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-20 lg:bottom-5 left-4 right-4 sm:right-auto z-50 px-4 py-3 rounded-xl shadow-lg text-xs font-semibold border ${
            toast.tone === 'error'
              ? 'bg-red-600 text-white border-red-700'
              : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-slate-200'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Modals */}
      {profileSubscriberId !== null && (
        <SubscriberProfileModal
          subscriberId={profileSubscriberId}
          onClose={() => setProfileSubscriberId(null)}
          onOpenReceipt={(r) => setReceiptPreview(r)}
          onOpenWhatsApp={(s) => setWhatsappSubscriber(s)}
          onChanged={() => setSubRefreshKey((k) => k + 1)}
          onNotify={notify}
        />
      )}
      {receiptPreview && (
        <ReceiptPrintView
          receipt={receiptPreview}
          settings={settings}
          onClose={() => setReceiptPreview(null)}
          onReprint={handleReprintReceipt}
        />
      )}
      {whatsappSubscriber && (
        <WhatsAppModal
          subscriber={whatsappSubscriber}
          settings={settings}
          onClose={() => setWhatsappSubscriber(null)}
          onLogged={() => notify('تم تجهيز رسالة واتساب وتسجيلها في السجل.')}
        />
      )}
    </div>
  );
}
