import { useEffect, useState } from 'react';
import {
  KeyRound,
  Moon,
  QrCode,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { AbrazLogo } from './AbrazLogo.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { signInWithGoogle } from '../lib/firebase.ts';
import towerHeroImg from '../assets/images/isp_network_tower_1798062758770.jpg';
import type { OperatorInfo } from '../types.ts';

interface LoginViewProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  authError: string | null;
  onAdminAuthenticated: (token: string, operator: OperatorInfo) => void;
}

type AuthStep = 'google' | 'setup_qr' | 'verify_totp';

export function LoginView({
  darkMode,
  onToggleTheme,
  authError,
  onAdminAuthenticated,
}: LoginViewProps) {
  const [step, setStep] = useState<AuthStep>('google');
  const [totpReady, setTotpReady] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const [idToken, setIdToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  useEffect(() => {
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((j) => setTotpReady(Boolean(j.adminTotpEnabled)))
      .catch(() => setTotpReady(false));
  }, []);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setLocalError(null);
    try {
      const cred = await signInWithGoogle();
      const freshToken = await cred.user.getIdToken();
      const res = await fetch('/api/auth/admin/firebase-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: freshToken }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'غير مصرح بهذا الحساب.');

      setIdToken(freshToken);
      if (json.requiresSetup2fa) {
        setQrCodeDataUrl(json.qrCodeDataUrl);
        setManualSecret(json.manualSecret);
        setTotpCode('');
        setStep('setup_qr');
        return;
      }
      if (json.requiresTotp) {
        setTotpCode('');
        setStep('verify_totp');
        return;
      }
      onAdminAuthenticated(json.token, json.operator);
    } catch (err) {
      console.error(err);
      setLocalError(
        err instanceof Error
          ? err.message
          : 'تعذر تسجيل الدخول بحساب Google. تأكد من السماح بالنوافذ المنبثقة ثم أعد المحاولة.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySetupQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    setLoading(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/auth/admin/verify-setup-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken, code: totpCode }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'رمز التحقق غير صحيح.');
      onAdminAuthenticated(json.token, json.operator);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'رمز التحقق غير صحيح.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyLoginTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    setLoading(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/auth/admin/firebase-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken, totpCode }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'رمز Google Authenticator غير صحيح.');
      onAdminAuthenticated(json.token, json.operator);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'رمز التحقق غير صحيح.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopySecret = async () => {
    if (!manualSecret) return;
    try {
      await navigator.clipboard.writeText(manualSecret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const errorMessage = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Form Column */}
      <div className="flex-1 flex flex-col justify-between p-5 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between gap-2">
          <AbrazLogo />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={darkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="max-w-md w-full mx-auto py-8 sm:py-12">
          <p className="text-xs font-semibold text-sky-700 dark:text-sky-400 mb-2">
            نظام الأبرز لإدارة الإنترنت · دخول الإدارة فقط
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold leading-tight text-slate-900 dark:text-white text-balance">
            {step === 'setup_qr'
              ? 'ربط تطبيق Google Authenticator'
              : step === 'verify_totp'
                ? 'أدخل رمز التحقق الثنائي'
                : 'تسجيل دخول السوبر أدمن'}
          </h1>
          <p className="mt-3 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {step === 'setup_qr'
              ? <>امسح الباركود داخل تطبيق <bdi dir="ltr">Google Authenticator</bdi> لحماية بيانات الشبكة والمشتركين.</>
              : step === 'verify_totp'
                ? <>افتح تطبيق <bdi dir="ltr">Google Authenticator</bdi> وأدخل الرمز المكوّن من 6 أرقام للمتابعة.</>
                : 'النظام مخصص للإدارة فقط ومحصور بحساب Google المعتمد للسوبر أدمن مع حماية المصادقة الثنائية.'}
          </p>

          <div className="mt-7 space-y-4">
            {step === 'google' && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-3 py-3.5 px-5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white font-bold text-sm transition-colors shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <svg className="w-5 h-5 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                  </svg>
                  <span>{loading ? 'جارٍ التحقق من الحساب...' : 'تسجيل الدخول بحساب Google'}</span>
                </button>

                {!totpReady && (
                  <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-sky-800 dark:text-sky-300 text-xs flex items-start gap-2">
                    <QrCode className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>عند أول تسجيل دخول سيظهر لك باركود لتفعيل الحماية الثنائية عبر Google Authenticator.</span>
                  </div>
                )}

                <PWAInstallButton />
              </>
            )}

            {step === 'setup_qr' && (
              <form onSubmit={handleVerifySetupQr} className="space-y-4 text-xs">
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col items-center gap-3 text-center">
                  {qrCodeDataUrl && (
                    <img
                      src={qrCodeDataUrl}
                      alt="باركود Google Authenticator"
                      className="w-48 h-48 rounded-xl border border-slate-200 bg-white p-1.5"
                    />
                  )}
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    افتح تطبيق <strong>Google Authenticator</strong> وامسح الباركود، أو انسخ المفتاح يدوياً:
                  </p>
                  {manualSecret && (
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      dir="ltr"
                      className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xs tracking-wider cursor-pointer"
                    >
                      {copiedSecret ? 'تم نسخ المفتاح بنجاح' : manualSecret}
                    </button>
                  )}
                </div>

                <label className="block space-y-1.5">
                  <span className="font-medium">أدخل الرمز المكوّن من 6 أرقام</span>
                  <input
                    required
                    dir="ltr"
                    autoFocus
                    inputMode="numeric"
                    maxLength={8}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full px-4 py-3 text-center tracking-[0.45em] text-lg font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </label>

                <button
                  type="submit"
                  disabled={loading || totpCode.length < 6}
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm cursor-pointer"
                >
                  {loading ? 'جارٍ التفعيل...' : 'تفعيل Google Auth والدخول للوحة'}
                </button>
              </form>
            )}

            {step === 'verify_totp' && (
              <form onSubmit={handleVerifyLoginTotp} className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-sky-800 dark:text-sky-300 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>تم التحقق من حساب Google بنجاح. أدخل رمز التحقق الثنائي.</span>
                </div>

                <label className="block space-y-1.5">
                  <span className="font-medium">رمز Google Authenticator (6 أرقام)</span>
                  <input
                    required
                    dir="ltr"
                    autoFocus
                    inputMode="numeric"
                    maxLength={8}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full px-4 py-3 text-center tracking-[0.45em] text-lg font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </label>

                <button
                  type="submit"
                  disabled={loading || totpCode.length < 6}
                  className="w-full py-3.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white font-bold text-sm cursor-pointer"
                >
                  {loading ? 'جارٍ التحقق...' : 'دخول لوحة الإدارة'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStep('google');
                    setIdToken(null);
                    setTotpCode('');
                    setLocalError(null);
                  }}
                  className="w-full py-2 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  استخدام حساب آخر
                </button>
              </form>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs leading-relaxed"
              >
                {errorMessage}
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                حماية كاملة على مستوى الخادم: لا تظهر أي بيانات قبل التحقق من حساب السوبر أدمن المعتمد ورمز <bdi dir="ltr">Google Authenticator</bdi> الثنائي.
              </p>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-500 flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-4">
          <span>ABRAZ ISP Manager</span>
          <span className="tabular-nums">SUPER_ADMIN · RTL · PWA</span>
        </div>
      </div>

      {/* Editorial Photography Column */}
      <div className="relative lg:w-[46%] h-48 sm:h-64 lg:h-auto lg:min-h-screen bg-slate-900 overflow-hidden shrink-0">
        {!imgFailed ? (
          <img
            src={towerHeroImg}
            alt="برج اتصالات وألياف ضوئية حديث عند الغسق"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-sky-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/40 to-transparent flex items-end p-6 sm:p-10 lg:p-12">
          <div className="text-white max-w-md space-y-1.5 text-right">
            <p className="text-xs text-sky-300 font-medium">إدارة كاملة من الهاتف والكمبيوتر</p>
            <h2 className="text-base sm:text-xl lg:text-2xl font-semibold leading-snug text-balance">
              تسجيل الدفعات، وصولات PDF، واتساب فوري، وإدارة الأبراج والباقات بلمسة واحدة.
            </h2>
          </div>
        </div>
      </div>
    </div>
  );
}
