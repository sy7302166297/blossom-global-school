import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useLanguage } from '@/i18n/LanguageContext';
import {
  buildSchoolEmailFromId,
  extractEdgeFunctionError,
  extractTenDigitPhone,
  formatDobAsPassword,
  getFirstValidPhone,
  isValidEmailAddress,
  normalizeLoginIdentifier,
} from '@/lib/schoolAuth';
import { getSupabaseClient } from '@/lib/supabase';

export interface LoginProvisionTarget {
  role: 'student' | 'teacher';
  recordId: string;
  schoolId: string;
  code: string;
  fullName: string;
  dateOfBirth?: string | null;
  phoneCandidates?: Array<string | null | undefined>;
  existingEmail?: string | null;
  designation?: string | null;
}

export interface ProvisionedLoginResult {
  user_id: string;
  email: string;
  role: 'student' | 'teacher';
  record_id: string;
  full_name: string;
  login_code?: string;
}

interface CreateLoginModalProps {
  open: boolean;
  target: LoginProvisionTarget | null;
  onClose: () => void;
  onProvisioned: (result: ProvisionedLoginResult) => void;
}

export function CreateLoginModal({
  open,
  target,
  onClose,
  onProvisioned,
}: CreateLoginModalProps) {
  const { language } = useLanguage();

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<ProvisionedLoginResult | null>(null);
  const [copiedField, setCopiedField] = useState<'all' | 'id' | 'email' | 'password' | null>(null);

  const syntheticEmail = useMemo(
    () => (target ? buildSchoolEmailFromId(target.code) : ''),
    [target]
  );

  const dobSuggestion = useMemo(
    () => formatDobAsPassword(target?.dateOfBirth),
    [target?.dateOfBirth]
  );

  const phoneSuggestion = useMemo(
    () =>
      target?.role === 'student'
        ? extractTenDigitPhone(target.phoneCandidates?.[0]) ||
          extractTenDigitPhone(target.phoneCandidates?.[1]) ||
          getFirstValidPhone(target.phoneCandidates ?? [])
        : getFirstValidPhone(target?.phoneCandidates ?? []),
    [target?.phoneCandidates, target?.role]
  );

  const realEmailSuggestion = useMemo(() => {
    const candidate = target?.existingEmail?.trim().toLowerCase() ?? '';
    return isValidEmailAddress(candidate) && candidate !== syntheticEmail
      ? candidate
      : '';
  }, [syntheticEmail, target?.existingEmail]);

  // Reset fields whenever modal opens for a new target
  useEffect(() => {
    if (!open || !target) return;
    setEmailInput(buildSchoolEmailFromId(target.code));
    const defaultPwd =
      target.role === 'student'
        ? extractTenDigitPhone(target.phoneCandidates?.[0]) ||
          extractTenDigitPhone(target.phoneCandidates?.[1]) ||
          getFirstValidPhone(target.phoneCandidates ?? []) ||
          formatDobAsPassword(target.dateOfBirth) ||
          ''
        : formatDobAsPassword(target.dateOfBirth) ||
          getFirstValidPhone(target.phoneCandidates ?? []) ||
          '';
    setPasswordInput(defaultPwd);
    setShowPassword(true);
    setIsSubmitting(false);
    setErrorMessage(null);
    setCreatedResult(null);
    setCopiedField(null);
  }, [open, target]);

  const resolvedEmail = normalizeLoginIdentifier(emailInput);

  const handleCopy = async (
    value: string,
    field: 'all' | 'id' | 'email' | 'password'
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;

    setErrorMessage(null);

    if (!isValidEmailAddress(resolvedEmail)) {
      setErrorMessage(
        language === 'hi'
          ? 'कृपया एक मान्य लॉगिन ईमेल या आईडी दर्ज करें।'
          : 'Please enter a valid login email address or ID.'
      );
      return;
    }

    if (passwordInput.length < 6) {
      setErrorMessage(
        language === 'hi'
          ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'
          : 'Password must be at least 6 characters long.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.functions.invoke<ProvisionedLoginResult>(
        'create-school-user',
        {
          body: {
            role: target.role,
            record_id: target.recordId,
            email: resolvedEmail,
            password: passwordInput,
            full_name: target.fullName,
            phone: getFirstValidPhone(target.phoneCandidates ?? []) || null,
            preferred_language: language,
          },
        }
      );

      if (error) {
        const message = await extractEdgeFunctionError(error, 'create-school-user');
        setErrorMessage(message);
        return;
      }

      if (!data?.user_id) {
        setErrorMessage(
          language === 'hi'
            ? 'खाता बनाने की पुष्टि नहीं मिल सकी। कृपया पुनः प्रयास करें।'
            : 'Unexpected response from create-school-user function.'
        );
        return;
      }

      setCreatedResult(data);
      onProvisioned(data);
    } catch (err) {
      setErrorMessage(await extractEdgeFunctionError(err, 'create-school-user'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!target) return null;

  const isStudent = target.role === 'student';
  const idLabel = isStudent
    ? language === 'hi'
      ? 'प्रवेश संख्या'
      : 'Admission No.'
    : language === 'hi'
      ? 'कर्मचारी आईडी'
      : 'Employee ID';

  const summaryText = createdResult
    ? [
        `${target.fullName} (${isStudent ? 'Student' : 'Teacher'})`,
        `${idLabel}: ${target.code}`,
        `Login Email: ${createdResult.email}`,
        `Password: ${passwordInput}`,
      ].join('\n')
    : '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={
        createdResult
          ? language === 'hi'
            ? 'लॉगिन सफलतापूर्वक बन गया'
            : 'Login Created Successfully'
          : isStudent
            ? language === 'hi'
              ? 'छात्र लॉगिन बनाएं'
              : 'Create Student Login'
            : language === 'hi'
              ? 'शिक्षक लॉगिन बनाएं'
              : 'Create Teacher Login'
      }
      subtitle={`${target.fullName} • ${idLabel}: ${target.code}`}
      footer={
        createdResult ? (
          <>
            <button
              type="button"
              onClick={() => void handleCopy(summaryText, 'all')}
              className="btn-secondary"
            >
              {copiedField === 'all' ? (
                <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {copiedField === 'all'
                  ? language === 'hi'
                    ? 'कॉपी हो गया'
                    : 'Copied!'
                  : language === 'hi'
                    ? 'विवरण कॉपी करें'
                    : 'Copy Credentials'}
              </span>
            </button>
            <button type="button" onClick={onClose} className="btn-primary">
              <span>{language === 'hi' ? 'पूर्ण' : 'Done'}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="btn-secondary"
            >
              {language === 'hi' ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              form="create-login-form"
              disabled={isSubmitting}
              className="btn-primary"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {isSubmitting
                  ? language === 'hi'
                    ? 'बनाया जा रहा है...'
                    : 'Creating...'
                  : language === 'hi'
                    ? 'लॉगिन बनाएं'
                    : 'Create Login'}
              </span>
            </button>
          </>
        )
      }
    >
      {createdResult ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                {language === 'hi'
                  ? 'खाता सक्रिय है और रिकॉर्ड से जुड़ चुका है।'
                  : 'Account is active and linked to this record.'}
              </p>
              <p className="text-xs text-emerald-800">
                {language === 'hi'
                  ? `उपयोगकर्ता सीधे ${target.code} (या नीचे दिए गए ईमेल) और पासवर्ड से लॉगिन कर सकता है। आपका एडमिन सत्र सुरक्षित रहा।`
                  : `They can sign in immediately using "${target.code}" (or the email below) and the password. Your admin session stays logged in.`}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-surface-muted p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {idLabel} ({language === 'hi' ? 'आसान लॉगिन' : 'Quick Login'})
                </p>
                <p className="truncate font-mono text-sm font-bold text-navy-900">
                  {target.code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy(target.code, 'id')}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-navy-900"
                aria-label="Copy ID"
              >
                {copiedField === 'id' ? (
                  <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {language === 'hi' ? 'लॉगिन ईमेल' : 'Auth Email'}
                </p>
                <p className="truncate font-mono text-xs font-semibold text-navy-800">
                  {createdResult.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy(createdResult.email, 'email')}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-navy-900"
                aria-label="Copy email"
              >
                {copiedField === 'email' ? (
                  <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {language === 'hi' ? 'अस्थायी पासवर्ड' : 'Initial Password'}
                </p>
                <p className="truncate font-mono text-sm font-bold text-navy-900">
                  {passwordInput}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy(passwordInput, 'password')}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-navy-900"
                aria-label="Copy password"
              >
                {copiedField === 'password' ? (
                  <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            {language === 'hi'
              ? 'कृपया यह पासवर्ड सुरक्षित रूप से साझा करें। यह डायलॉग बंद होने के बाद पासवर्ड दोबारा नहीं दिखेगा।'
              : 'Save or share these credentials now. For security, the password is not stored in the database and cannot be viewed again after closing this dialog.'}
          </p>
        </div>
      ) : (
        <form id="create-login-form" onSubmit={handleSubmit} className="space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Account Summary */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-accent-200/80 bg-accent-50/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-800 text-white">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-navy-900">{target.fullName}</p>
                <p className="text-xs text-slate-600">
                  {idLabel}: <span className="font-mono font-semibold">{target.code}</span>
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold capitalize text-navy-800 ring-1 ring-slate-200">
              {target.role}
            </span>
          </div>

          {/* Login Email */}
          <div>
            <label
              htmlFor="provision-email"
              className="mb-1.5 block text-xs font-semibold text-navy-800"
            >
              {language === 'hi' ? 'लॉगिन ईमेल (ऑटो-फ़िल्ड)' : 'Login Email (Auto-filled)'} *
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="provision-email"
                type="text"
                required
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="input-field pl-10 font-mono text-xs"
                placeholder={syntheticEmail}
              />
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {syntheticEmail && (
                <button
                  type="button"
                  onClick={() => setEmailInput(syntheticEmail)}
                  className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-navy-800 transition-colors hover:bg-slate-200"
                >
                  {language === 'hi' ? 'आईडी ईमेल उपयोग करें' : 'Use ID email'}:{' '}
                  <span className="font-mono">{syntheticEmail}</span>
                </button>
              )}
              {realEmailSuggestion && (
                <button
                  type="button"
                  onClick={() => setEmailInput(realEmailSuggestion)}
                  className="rounded-lg bg-accent-50 px-2 py-1 text-[11px] font-medium text-navy-800 ring-1 ring-accent-200 transition-colors hover:bg-accent-100"
                >
                  {language === 'hi' ? 'मौजूदा ईमेल' : 'Use record email'}:{' '}
                  <span className="font-mono">{realEmailSuggestion}</span>
                </button>
              )}
            </div>

            {resolvedEmail && resolvedEmail !== emailInput.trim().toLowerCase() && (
              <p className="mt-1 text-[11px] text-slate-500">
                {language === 'hi' ? 'इस रूप में सहेजा जाएगा:' : 'Will be created as:'}{' '}
                <span className="font-mono font-semibold text-navy-800">{resolvedEmail}</span>
              </p>
            )}
          </div>

          {/* Password */}
          <div>
            <label
              htmlFor="provision-password"
              className="mb-1.5 block text-xs font-semibold text-navy-800"
            >
              {language === 'hi' ? 'डिफ़ॉल्ट पासवर्ड' : 'Initial Password'} *
            </label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="provision-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="input-field pl-10 pr-11 font-mono text-sm"
                placeholder={
                  language === 'hi' ? 'कम से कम 6 अक्षर' : 'Minimum 6 characters'
                }
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-navy-800"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {dobSuggestion && (
                <button
                  type="button"
                  onClick={() => setPasswordInput(dobSuggestion)}
                  className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-navy-800 transition-colors hover:bg-slate-200"
                >
                  {language === 'hi' ? 'जन्मतिथि (DDMMYYYY)' : 'DOB (DDMMYYYY)'}:{' '}
                  <span className="font-mono">{dobSuggestion}</span>
                </button>
              )}
              {phoneSuggestion && (
                <button
                  type="button"
                  onClick={() => setPasswordInput(phoneSuggestion)}
                  className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-navy-800 transition-colors hover:bg-slate-200"
                >
                  {isStudent
                    ? language === 'hi'
                      ? 'अभिभावक फ़ोन'
                      : 'Parent Phone'
                    : language === 'hi'
                      ? 'फ़ोन नंबर'
                      : 'Phone'}
                  : <span className="font-mono">{phoneSuggestion}</span>
                </button>
              )}
              {!dobSuggestion && !phoneSuggestion && (
                <p className="text-[11px] text-amber-700">
                  {language === 'hi'
                    ? 'इस रिकॉर्ड में जन्मतिथि या फ़ोन नहीं है। कृपया कम से कम 6 अक्षरों का पासवर्ड लिखें।'
                    : 'No DOB or phone number on file. Please enter a password (at least 6 characters).'}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-slate-200/80 bg-surface-muted p-3 text-[11px] text-slate-600">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" aria-hidden="true" />
            <span>
              {language === 'hi'
                ? 'यह Supabase Edge Function (create-school-user) द्वारा सुरक्षित रूप से बनाया जाता है — आपका एडमिन सत्र लॉग आउट नहीं होगा।'
                : 'Provisioned server-side via the create-school-user Edge Function — your Admin session will stay signed in, and the role & profile link automatically.'}
            </span>
          </div>
        </form>
      )}
    </Modal>
  );
}
