import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  ArrowRight,
  Download,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { LanguageToggle } from '@/components/LanguageToggle';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/lib/cn';
import { canRoleAccessPath, getHomePathForRole } from '@/lib/navigation';
import { isValidEmailAddress, normalizeLoginIdentifier } from '@/lib/schoolAuth';

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email or Admission / Employee ID is required.')
    .refine((value) => {
      const normalized = normalizeLoginIdentifier(value);
      return isValidEmailAddress(normalized);
    }, 'Please enter a valid email address or Admission / Employee ID.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  rememberMe: z.boolean().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

type LoginTabRole = 'admin' | 'teacher' | 'student';

interface RoleTabConfig {
  id: LoginTabRole;
  labelEn: string;
  labelHi: string;
  placeholder: string;
  icon: typeof ShieldCheck;
}

const ROLE_TABS: RoleTabConfig[] = [
  {
    id: 'admin',
    labelEn: 'Admin',
    labelHi: 'एडमिन',
    placeholder: 'principal@blossomsglobal.edu',
    icon: ShieldCheck,
  },
  {
    id: 'teacher',
    labelEn: 'Teacher',
    labelHi: 'शिक्षक',
    placeholder: 'EMP-001 or teacher@blossomsglobal.edu',
    icon: UserCheck,
  },
  {
    id: 'student',
    labelEn: 'Student',
    labelHi: 'छात्र',
    placeholder: 'BGS-2026-001',
    icon: GraduationCap,
  },
];

const APK_DOWNLOAD_URL = 'https://github.com/sy7302166297/blossom-global-school/releases/download/v1.0/blossom-app.apk.apk';



interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface LocationState {
  from?: {
    pathname?: string;
  };
}

export function LoginPage() {
  const [activeTab, setActiveTab] = useState<LoginTabRole>('admin');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotInfo, setShowForgotInfo] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, session, profile, isConfigured, isLoading, clearError } = useAuth();
  const { language, t } = useLanguage();

  const requestedPath = (location.state as LocationState | null)?.from?.pathname;

  // Redirect authenticated users to their dashboard (or requested path only if their role allows it)
  useEffect(() => {
    if (!isLoading && session && profile) {
      const target =
        requestedPath &&
        requestedPath !== '/login' &&
        requestedPath !== '/' &&
        canRoleAccessPath(profile.role, requestedPath)
          ? requestedPath
          : getHomePathForRole(profile.role);
      navigate(target, { replace: true });
    }
  }, [isLoading, session, profile, navigate, requestedPath]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
      rememberMe: true,
    },
  });

  const activeTabConfig =
    ROLE_TABS.find((tab) => tab.id === activeTab) ?? ROLE_TABS[0];

  const handleSelectRole = (tab: RoleTabConfig) => {
    setActiveTab(tab.id);
    setFormError(null);
    clearError();
  };

  const handleInstallClick = async () => {
    if (APK_DOWNLOAD_URL) {
      window.open(APK_DOWNLOAD_URL, '_blank', 'noopener,noreferrer');
      return;
    }

    if (deferredPrompt) {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      return;
    }

    setInstallNotice(
      language === 'hi'
        ? 'ऐप इंस्टॉल करने के लिए अपने ब्राउज़र मेनू से "Add to Home Screen / Install App" चुनें।'
        : 'Use your browser menu → "Add to Home Screen / Install App" to install the app on your device.'
    );
  };

  const onSubmit = async (values: LoginFormValues) => {
    setFormError(null);
    clearError();

    const resolvedEmail = normalizeLoginIdentifier(values.email);
    const { error: signInError } = await signIn(resolvedEmail, values.password);
    if (signInError) {
      setFormError(signInError);
      return;
    }
    // Role-aware redirect happens automatically in useEffect once profile.role is loaded.
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface-muted md:grid md:grid-cols-12">
      {/* Desktop & Tablet Left Full-Height Building Panel */}
      <section className="relative hidden overflow-hidden bg-navy-900 md:col-span-6 md:flex md:flex-col md:justify-between lg:col-span-6 xl:col-span-7">
        <img
          src="/images/school-building.jpeg"
          alt="The Blossoms Global School campus building"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />

        {/* Subtle dark navy top gradient overlay for crisp white text legibility */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-navy-950/90 via-navy-900/45 to-navy-950/85"
          aria-hidden="true"
        />

        {/* Top Identity Content */}
        <div className="relative z-10 p-8 lg:p-12">
          <div className="inline-flex items-center gap-2 rounded-full border border-accent-300/40 bg-navy-900/55 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-accent-100 backdrop-blur-md">
            <span className="h-2 w-2 rounded-full bg-accent-400" />
            <span>
              {language === 'hi'
                ? 'एकीकृत विद्यालय प्रबंधन पोर्टल'
                : 'Unified School Management Portal'}
            </span>
          </div>

          <h1 className="mt-5 max-w-xl font-display text-3xl font-extrabold tracking-tight text-white drop-shadow-sm lg:text-4xl xl:text-5xl">
            THE BLOSSOMS GLOBAL SCHOOL
          </h1>
          <p className="mt-2.5 flex items-center gap-2.5 text-sm font-medium tracking-wide text-accent-200 lg:text-base">
            <span className="inline-block h-[2px] w-8 rounded-full bg-accent-400" />
            <span>Modeling Excellence</span>
          </p>
        </div>

        {/* Subtle Bottom PWA Note */}
        <div className="relative z-10 p-8 lg:p-12">
          <div className="inline-flex items-center gap-2.5 rounded-2xl border border-white/15 bg-navy-950/55 px-4 py-2.5 text-xs font-medium text-white/90 backdrop-blur-md">
            <Smartphone className="h-4 w-4 shrink-0 text-accent-300" aria-hidden="true" />
            <span>
              {language === 'hi'
                ? 'प्रोग्रेसिव वेब ऐप (PWA) • Android, टैबलेट व डेस्कटॉप पर इंस्टॉल योग्य'
                : 'Progressive Web App (PWA) • Installable on Android, Tablet & Desktop'}
            </span>
          </div>
        </div>
      </section>

      {/* Mobile Compact Top Building Banner */}
      <section className="relative h-40 w-full overflow-hidden bg-navy-900 md:hidden">
        <img
          src="/images/school-building.jpeg"
          alt="The Blossoms Global School campus building"
          className="h-full w-full object-cover object-center"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-navy-950/85 via-navy-900/55 to-navy-950/80"
          aria-hidden="true"
        />
        <div className="absolute inset-0 flex flex-col justify-between p-4">
          <div className="flex items-start justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-300/35 bg-navy-900/60 px-2.5 py-1 text-[10px] font-semibold text-accent-100 backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-accent-400" />
              {language === 'hi' ? 'एकीकृत पोर्टल' : 'Unified Portal'}
            </span>
            <LanguageToggle variant="subtle" />
          </div>
          <div>
            <p className="font-display text-sm font-extrabold tracking-tight text-white">
              THE BLOSSOMS GLOBAL SCHOOL
            </p>
            <p className="text-[11px] font-medium text-accent-200">
              Modeling Excellence
            </p>
          </div>
        </div>
      </section>

      {/* Right Clean Auth Panel */}
      <section className="flex flex-1 flex-col justify-between bg-surface-muted px-4 py-5 sm:px-8 md:col-span-6 md:py-6 lg:col-span-6 xl:col-span-5">
        {/* Top Utility Bar */}
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <div className="hidden md:block">
            <LanguageToggle />
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center gap-1.5 rounded-xl border border-accent-200 bg-white px-3 py-2 text-xs font-semibold text-navy-800 shadow-sm transition-colors hover:border-accent-400 hover:bg-accent-50"
          >
            <Download className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
            <span>
              {APK_DOWNLOAD_URL
                ? language === 'hi'
                  ? 'ऐप इंस्टॉल / APK'
                  : 'Install App / Download APK'
                : language === 'hi'
                  ? 'ऐप इंस्टॉल करें'
                  : 'Install App'}
            </span>
          </button>
        </div>

        {/* Install App Info Toast */}
        {installNotice && (
          <div className="mx-auto mt-3 flex w-full max-w-md items-start justify-between gap-2 rounded-xl border border-accent-200 bg-accent-50 px-3.5 py-2.5 text-xs text-navy-800">
            <span>{installNotice}</span>
            <button
              type="button"
              onClick={() => setInstallNotice(null)}
              className="shrink-0 font-semibold text-accent-700 hover:text-navy-900"
            >
              {language === 'hi' ? 'ठीक है' : 'OK'}
            </button>
          </div>
        )}

        {/* Centered Rounded Login Card */}
        <div className="mx-auto my-5 w-full max-w-md md:my-auto md:py-6">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8">
            {/* Circular School Logo + Heading */}
            <div className="flex flex-col items-center text-center">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-white p-1 shadow-sm ring-2 ring-navy-100">
                <img
                  src="/images/school-logo.jpeg"
                  alt="The Blossoms Global School logo"
                  className="h-full w-full rounded-full object-contain"
                />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
                The Blossoms Global School
              </h2>
              <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                {language === 'hi'
                  ? 'अपने खाते से पोर्टल में साइन इन करें'
                  : 'Sign in to access your school portal'}
              </p>
            </div>

            {/* Role Hint Tabs (role itself is verified server-side from public.profiles) */}
            <div
              role="tablist"
              aria-label="Portal account type hint"
              className="mt-6 grid grid-cols-3 gap-1 rounded-2xl border border-slate-200/80 bg-surface-muted p-1"
            >
              {ROLE_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectRole(tab)}
                    className={cn(
                      'flex flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-semibold transition-all',
                      isActive
                        ? 'bg-navy-800 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-white/80 hover:text-navy-900'
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-3.5 w-3.5',
                        isActive ? 'text-accent-300' : 'text-slate-400'
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {language === 'hi' ? tab.labelHi : tab.labelEn}
                    </span>
                  </button>
                );
              })}
            </div>

            {!isConfigured && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {language === 'hi'
                    ? 'Supabase कॉन्फ़िगरेशन (.env) उपलब्ध नहीं है। कृपया VITE_SUPABASE_URL और VITE_SUPABASE_ANON_KEY सेट करें।'
                    : 'Supabase is not configured. Please verify VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.'}
                </span>
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            {/* Sign-In Form */}
            <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
              {/* Email Address */}
              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-xs font-semibold text-navy-800"
                >
                  {t.login.emailLabel}
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="email"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder={activeTabConfig.placeholder}
                    className="input-field pl-10"
                    aria-invalid={Boolean(errors.email)}
                    {...register('email')}
                  />
                </div>
                {errors.email && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600">
                    {errors.email.message}
                  </p>
                )}
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-xs font-semibold text-navy-800"
                >
                  {t.login.passwordLabel}
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder={t.login.passwordPlaceholder}
                    className="input-field pl-10 pr-11"
                    aria-invalid={Boolean(errors.password)}
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? language === 'hi'
                          ? 'पासवर्ड छिपाएं'
                          : 'Hide password'
                        : language === 'hi'
                          ? 'पासवर्ड दिखाएं'
                          : 'Show password'
                    }
                    className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-navy-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600">
                    {errors.password.message}
                  </p>
                )}
              </div>

              {/* Remember me & Forgot Password */}
              <div className="flex items-center justify-between pt-0.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
                    {...register('rememberMe')}
                  />
                  {t.login.rememberMe}
                </label>

                <button
                  type="button"
                  onClick={() => setShowForgotInfo((prev) => !prev)}
                  className="text-xs font-semibold text-accent-600 transition-colors hover:text-accent-700"
                >
                  {t.login.forgotPassword}
                </button>
              </div>

              {showForgotInfo && (
                <div className="rounded-xl border border-accent-200 bg-accent-50 px-3.5 py-2.5 text-xs text-navy-700">
                  {t.login.forgotNotice}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || !isConfigured}
                className="btn-primary mt-1 w-full py-3 shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>
                      {language === 'hi' ? 'साइन इन हो रहा है...' : 'Signing in...'}
                    </span>
                  </>
                ) : (
                  <>
                    <span>{t.login.signIn}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            {/* Security Note */}
            <div className="mt-5 flex items-start gap-2 rounded-2xl border border-slate-200/80 bg-surface-muted p-3">
              <ShieldCheck
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600"
                aria-hidden="true"
              />
              <p className="text-[11px] leading-relaxed text-slate-600">
                {t.login.demoNote}
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-[11px] text-slate-400">
          {t.login.footerNote}
        </p>
      </section>
    </div>
  );
}
