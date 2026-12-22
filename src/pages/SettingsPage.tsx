import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Activity,
  Building2,
  ChevronDown,
  ChevronUp,
  Download,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Smartphone,
  User,
} from 'lucide-react';
import { AvatarUpload } from '@/components/ui/AvatarUpload';
import { EmptyState } from '@/components/ui/EmptyState';
import { FeedbackBanner, type FeedbackState } from '@/components/ui/FeedbackBanner';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ChangePasswordCard } from '@/components/ChangePasswordCard';
import { useAuth } from '@/contexts/AuthContext';
import { useSchoolContext } from '@/hooks/useSchoolContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { logActivity } from '@/lib/activityLog';
import { cn } from '@/lib/cn';
import { emptyToNull, formatDbError } from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import { ROLE_META, type Language } from '@/types';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type { ActivityLogRow, ProfileRow } from '@/types/database';

type SettingsTab = 'profile' | 'school' | 'logs';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const ACTION_TONE: Record<string, 'emerald' | 'sky' | 'rose' | 'amber' | 'slate'> = {
  create: 'emerald',
  approve: 'emerald',
  update: 'sky',
  delete: 'rose',
  reject: 'rose',
  cancel: 'amber',
};

function formatDateTime(iso: string, locale: Language): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function SettingsPage({ initialTab = 'profile' }: { initialTab?: SettingsTab }) {
  const { user } = useOutletContext<AppOutletContext>();
  const { refreshProfile } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const isHi = language === 'hi';
  const {
    school,
    schoolId,
    isLoading: isSchoolLoading,
    refreshSchool,
  } = useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const isSuperAdmin = user.role === 'super_admin';

  const [activeTab, setActiveTab] = useState<SettingsTab>(
    initialTab !== 'profile' && !isAdmin ? 'profile' : initialTab
  );
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Sync tab when navigating between /app/settings and /app/activity-logs
  useEffect(() => {
    setActiveTab(initialTab !== 'profile' && !isAdmin ? 'profile' : initialTab);
  }, [initialTab, isAdmin]);

  // PWA install prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    setIsStandalone(window.matchMedia('(display-mode: standalone)').matches);
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Profile form state
  const [profileForm, setProfileForm] = useState<{
    full_name: string;
    phone: string;
    designation: string;
    preferred_language: Language;
  }>({
    full_name: user.fullName,
    phone: user.phone ?? '',
    designation: user.designation ?? '',
    preferred_language: user.preferredLanguage ?? 'en',
  });

  useEffect(() => {
    setProfileForm({
      full_name: user.fullName,
      phone: user.phone ?? '',
      designation: user.designation ?? '',
      preferred_language: user.preferredLanguage ?? 'en',
    });
  }, [user]);

  // School form state
  const [schoolForm, setSchoolForm] = useState({
    name: '',
    code: '',
    affiliation_number: '',
    motto: '',
    email: '',
    phone: '',
    website: '',
    address_line1: '',
    address_line2: '',
    city: '',
    state: '',
    postal_code: '',
    country: 'India',
    timezone: 'Asia/Kolkata',
    default_language: 'en' as Language,
  });

  useEffect(() => {
    if (!school) return;
    setSchoolForm({
      name: school.name ?? '',
      code: school.code ?? '',
      affiliation_number: school.affiliation_number ?? '',
      motto: school.motto ?? '',
      email: school.email ?? '',
      phone: school.phone ?? '',
      website: school.website ?? '',
      address_line1: school.address_line1 ?? '',
      address_line2: school.address_line2 ?? '',
      city: school.city ?? '',
      state: school.state ?? '',
      postal_code: school.postal_code ?? '',
      country: school.country ?? 'India',
      timezone: school.timezone ?? 'Asia/Kolkata',
      default_language: school.default_language ?? 'en',
    });
  }, [school]);

  // Activity Logs state (Admin only)
  const [logs, setLogs] = useState<ActivityLogRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsLimit, setLogsLimit] = useState(50);
  const [logSearch, setLogSearch] = useState('');
  const [logActionFilter, setLogActionFilter] = useState('all');
  const [logEntityFilter, setLogEntityFilter] = useState('all');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!isAdmin) return;
    setLogsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [logsRes, profRes] = await Promise.all([
        supabase
          .from('activity_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(logsLimit),
        supabase.from('profiles').select('*'),
      ]);
      if (logsRes.error) throw logsRes.error;
      if (profRes.error) throw profRes.error;
      setLogs(logsRes.data ?? []);
      setProfiles(profRes.data ?? []);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(
          err,
          isHi ? 'गतिविधि लॉग लोड करने में त्रुटि।' : 'Failed to load activity logs.'
        ),
      });
    } finally {
      setLogsLoading(false);
    }
  }, [isAdmin, isHi, logsLimit]);

  useEffect(() => {
    if (activeTab === 'logs' && isAdmin) {
      void loadLogs();
    }
  }, [activeTab, isAdmin, loadLogs]);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const distinctActions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action))).sort(),
    [logs]
  );

  const distinctEntities = useMemo(
    () => Array.from(new Set(logs.map((l) => l.entity_type))).sort(),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((log) => {
      if (logActionFilter !== 'all' && log.action !== logActionFilter) return false;
      if (logEntityFilter !== 'all' && log.entity_type !== logEntityFilter) return false;
      if (q) {
        const actorName = log.actor_id ? profileMap.get(log.actor_id)?.full_name ?? '' : '';
        const hay = `${log.description ?? ''} ${log.action} ${log.entity_type} ${actorName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logActionFilter, logEntityFilter, logSearch, logs, profileMap]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const fullNameClean = profileForm.full_name.trim();
    if (!fullNameClean) {
      setFeedback({
        type: 'error',
        message: isHi ? 'पूरा नाम खाली नहीं हो सकता।' : 'Full name cannot be empty.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: fullNameClean,
          phone: emptyToNull(profileForm.phone),
          designation: emptyToNull(profileForm.designation),
          preferred_language: profileForm.preferred_language,
        })
        .eq('id', user.id);
      if (error) throw error;

      setLanguage(profileForm.preferred_language);
      await refreshProfile();

      void logActivity({
        user,
        schoolId,
        action: 'update',
        entityType: 'profiles',
        entityId: user.id,
        description: `Updated own profile preferences (${fullNameClean})`,
        metadata: { preferred_language: profileForm.preferred_language },
      });

      setFeedback({
        type: 'success',
        message: isHi
          ? 'आपकी प्रोफ़ाइल और भाषा प्राथमिकता सहेजी गई।'
          : 'Your profile and language preferences have been saved.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, isHi ? 'प्रोफ़ाइल सहेजने में विफल।' : 'Failed to update profile.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSchool = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    const name = schoolForm.name.trim();
    const code = schoolForm.code.trim();
    if (!name || !code) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'विद्यालय का नाम और कोड अनिवार्य हैं।'
          : 'School name and code are required.',
      });
      return;
    }

    const website = schoolForm.website.trim();
    if (website && !isSafeHttpUrl(website)) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'वेबसाइट URL http:// या https:// से शुरू होना चाहिए।'
          : 'Website URL must start with http:// or https://.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        name,
        code,
        affiliation_number: emptyToNull(schoolForm.affiliation_number),
        motto: emptyToNull(schoolForm.motto),
        email: emptyToNull(schoolForm.email),
        phone: emptyToNull(schoolForm.phone),
        website: emptyToNull(website),
        address_line1: emptyToNull(schoolForm.address_line1),
        address_line2: emptyToNull(schoolForm.address_line2),
        city: emptyToNull(schoolForm.city),
        state: emptyToNull(schoolForm.state),
        postal_code: emptyToNull(schoolForm.postal_code),
        country: schoolForm.country.trim() || 'India',
        timezone: schoolForm.timezone.trim() || 'Asia/Kolkata',
        default_language: schoolForm.default_language,
        logo_url: school?.logo_url ?? null,
      };

      if (school) {
        const { error } = await supabase.from('schools').update(payload).eq('id', school.id);
        if (error) throw error;

        void logActivity({
          user,
          schoolId: school.id,
          action: 'update',
          entityType: 'schools',
          entityId: school.id,
          description: `Updated school settings for "${name}"`,
        });
      } else if (isSuperAdmin) {
        const { data, error } = await supabase
          .from('schools')
          .insert({ ...payload, is_active: true })
          .select('id')
          .single();
        if (error) throw error;

        void logActivity({
          user,
          schoolId: data?.id ?? null,
          action: 'create',
          entityType: 'schools',
          entityId: data?.id ?? null,
          description: `Created school profile "${name}"`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: isHi
            ? 'नया विद्यालय बनाने की अनुमति केवल सुपर एडमिन को है।'
            : 'Only a Super Admin can create a new school profile.',
        });
        return;
      }

      await refreshSchool();
      setFeedback({
        type: 'success',
        message: isHi
          ? 'विद्यालय जानकारी सफलतापूर्वक सहेजी गई।'
          : 'School information saved successfully.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(
          err,
          isHi ? 'विद्यालय जानकारी सहेजने में विफल।' : 'Failed to save school information.'
        ),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const handleAvatarUploaded = async (publicUrl: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('profiles')
      .update({ avatar_url: publicUrl })
      .eq('id', user.id);
    if (error) {
      setFeedback({
        type: 'error',
        message: formatDbError(
          error,
          isHi ? 'प्रोफ़ाइल फ़ोटो सहेजने में विफल।' : 'Failed to save profile photo.'
        ),
      });
      return;
    }
    await refreshProfile();
    setFeedback({
      type: 'success',
      message: isHi
        ? 'प्रोफ़ाइल फ़ोटो सफलतापूर्वक अपडेट हो गई।'
        : 'Profile photo updated successfully.',
    });
  };

  const handleAvatarRemoved = async () => {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('profiles')
      .update({ avatar_url: null })
      .eq('id', user.id);
    if (error) {
      setFeedback({
        type: 'error',
        message: formatDbError(
          error,
          isHi ? 'फ़ोटो हटाने में विफल।' : 'Failed to remove profile photo.'
        ),
      });
      return;
    }
    await refreshProfile();
    setFeedback({
      type: 'success',
      message: isHi ? 'प्रोफ़ाइल फ़ोटो हटा दी गई।' : 'Profile photo removed.',
    });
  };

  const roleMeta = ROLE_META[user.role];

  const tabs: { key: SettingsTab; label: string; icon: typeof User; visible: boolean }[] = [
    {
      key: 'profile',
      label: isHi ? 'मेरी प्रोफ़ाइल' : 'My Profile',
      icon: User,
      visible: true,
    },
    {
      key: 'school',
      label: isHi ? 'विद्यालय जानकारी' : 'School Info',
      icon: Building2,
      visible: isAdmin,
    },
    {
      key: 'logs',
      label: isHi ? 'गतिविधि लॉग' : 'Activity Logs',
      icon: Activity,
      visible: isAdmin,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <StatusBadge label={t.common.liveTag} tone="emerald" />
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-navy-900">
            {isHi ? 'सेटिंग्स एवं गतिविधि लॉग' : 'Settings & Activity Logs'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin
              ? isHi
                ? 'अपनी प्रोफ़ाइल, विद्यालय जानकारी और हालिया ऑडिट गतिविधि फ़ीड प्रबंधित करें।'
                : 'Manage your profile, school details, and view the immutable admin audit trail.'
              : isHi
                ? 'अपनी व्यक्तिगत प्रोफ़ाइल, भाषा प्राथमिकता और विद्यालय जानकारी देखें।'
                : 'Update your profile preferences and view school contact details.'}
          </p>
        </div>

        {activeTab === 'logs' && isAdmin && (
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={logsLoading}
            className="btn-secondary px-3.5 py-2 text-xs"
          >
            <RefreshCw className={cn('h-4 w-4', logsLoading && 'animate-spin')} aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
        {tabs
          .filter((tab) => tab.visible)
          .map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key);
                  setFeedback(null);
                }}
                className={cn(
                  'flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors sm:text-sm',
                  isActive
                    ? 'bg-navy-800 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900'
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* TAB 1: MY PROFILE */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-1">
            <div className="school-card p-6 text-center">
              <div className="flex justify-center">
                <AvatarUpload
                  value={user.avatarUrl}
                  name={user.fullName}
                  initials={user.avatarInitials}
                  folderPath={user.id}
                  onUploaded={handleAvatarUploaded}
                  onRemove={handleAvatarRemoved}
                  size="xl"
                  toneClass="bg-navy-800 text-white"
                />
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-navy-900">
                {user.fullName}
              </h3>
              <p className="mt-0.5 truncate text-xs text-slate-500">{user.email}</p>
              <div className="mt-3 flex justify-center">
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold',
                    roleMeta.badgeClass
                  )}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {isHi ? roleMeta.labelHi : roleMeta.labelEn}
                </span>
              </div>
              <div className="mt-5 border-t border-slate-100 pt-4 text-left text-xs text-slate-600">
                <div className="flex items-center justify-between py-1">
                  <span className="text-slate-500">{t.common.status}</span>
                  <StatusBadge label={t.common.active} tone="emerald" />
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-slate-500">{isHi ? 'भाषा' : 'Language'}</span>
                  <span className="font-semibold text-navy-900">
                    {language === 'hi' ? 'हिंदी (HI)' : 'English (EN)'}
                  </span>
                </div>
              </div>
            </div>

            {/* PWA Status Card */}
            <div className="school-card p-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-50 text-accent-700">
                  <Smartphone className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="font-display text-sm font-bold text-navy-900">
                    {isHi ? 'मोबाइल ऐप (PWA)' : 'Installable Web App'}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {isStandalone
                      ? isHi
                        ? 'ऐप मोड में चल रहा है'
                        : 'Running as installed app'
                      : isHi
                        ? 'होम स्क्रीन पर इंस्टॉल के लिए तैयार'
                        : 'Ready to install on mobile & desktop'}
                  </p>
                </div>
              </div>
              {installPrompt && !isStandalone && (
                <button
                  type="button"
                  onClick={() => void handleInstallPwa()}
                  className="btn-primary mt-4 w-full py-2 text-xs"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{isHi ? 'ऐप इंस्टॉल करें' : 'Install App'}</span>
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="school-card p-5 sm:p-6 lg:col-span-2">
            <h3 className="font-display text-base font-bold text-navy-900">
              {isHi ? 'व्यक्तिगत विवरण व प्राथमिकताएं' : 'Personal Details & Preferences'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {isHi
                ? 'भूमिका और विद्यालय आईडी केवल सिस्टम प्रशासक द्वारा प्रबंधित की जाती हैं।'
                : 'Role and school assignment are securely managed by administrators via RLS.'}
            </p>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'पूरा नाम *' : 'Full Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.full_name}
                  onChange={(e) =>
                    setProfileForm((prev) => ({ ...prev, full_name: e.target.value }))
                  }
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'ईमेल (पठन-केवल)' : 'Email Address (Read-only)'}
                </label>
                <input
                  type="email"
                  value={user.email}
                  disabled
                  className="input-field bg-slate-50 text-slate-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'मोबाइल नंबर' : 'Phone Number'}
                </label>
                <input
                  type="tel"
                  value={profileForm.phone}
                  onChange={(e) =>
                    setProfileForm((prev) => ({ ...prev, phone: e.target.value }))
                  }
                  placeholder="+91 98765 43210"
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'पद / विवरण' : 'Designation'}
                </label>
                <input
                  type="text"
                  value={profileForm.designation}
                  onChange={(e) =>
                    setProfileForm((prev) => ({ ...prev, designation: e.target.value }))
                  }
                  placeholder={isHi ? 'उदा. वरिष्ठ शिक्षक' : 'e.g. Senior Teacher'}
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'पसंदीदा भाषा' : 'Preferred Language'}
                </label>
                <select
                  value={profileForm.preferred_language}
                  onChange={(e) =>
                    setProfileForm((prev) => ({
                      ...prev,
                      preferred_language: e.target.value as Language,
                    }))
                  }
                  className="input-field"
                >
                  <option value="en">English (EN)</option>
                  <option value="hi">हिंदी (HI)</option>
                </select>
              </div>
            </div>

            <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
              <button type="submit" disabled={isSaving} className="btn-primary">
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isSaving ? t.common.saving : t.common.save}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: SCHOOL INFO */}
      {activeTab === 'school' && (
        <>
          {isSchoolLoading ? (
            <div className="school-card flex h-64 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-navy-700" aria-hidden="true" />
            </div>
          ) : !school && !isSuperAdmin ? (
            <EmptyState
              icon={Building2}
              title={t.common.noSchoolTitle}
              description={t.common.noSchoolBody}
            />
          ) : !isAdmin && school ? (
            <div className="school-card p-6 sm:p-8">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
                  <img
                    src="/images/school-logo.jpeg"
                    alt={school.name}
                    className="h-full w-full rounded-xl object-contain"
                  />
                </div>
                <div>
                  <StatusBadge label={t.common.readOnly} tone="slate" />
                  <h3 className="mt-1.5 font-display text-xl font-bold text-navy-900">
                    {school.name}
                  </h3>
                  {school.motto && <p className="text-sm text-accent-700">{school.motto}</p>}
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                {school.email && (
                  <div className="flex items-start gap-2.5 text-sm">
                    <Mail className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden="true" />
                    <div>
                      <p className="text-xs text-slate-500">{isHi ? 'ईमेल' : 'Email'}</p>
                      <p className="font-medium text-navy-900">{school.email}</p>
                    </div>
                  </div>
                )}
                {school.phone && (
                  <div className="flex items-start gap-2.5 text-sm">
                    <Phone className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden="true" />
                    <div>
                      <p className="text-xs text-slate-500">{isHi ? 'फ़ोन' : 'Phone'}</p>
                      <p className="font-medium text-navy-900">{school.phone}</p>
                    </div>
                  </div>
                )}
                {school.website && isSafeHttpUrl(school.website) && (
                  <div className="flex items-start gap-2.5 text-sm">
                    <Globe className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden="true" />
                    <div>
                      <p className="text-xs text-slate-500">{isHi ? 'वेबसाइट' : 'Website'}</p>
                      <a
                        href={school.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-accent-700 hover:underline"
                      >
                        {school.website}
                      </a>
                    </div>
                  </div>
                )}
                {(school.address_line1 || school.city || school.state) && (
                  <div className="flex items-start gap-2.5 text-sm">
                    <MapPin className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden="true" />
                    <div>
                      <p className="text-xs text-slate-500">{isHi ? 'पता' : 'Address'}</p>
                      <p className="font-medium text-navy-900">
                        {[
                          school.address_line1,
                          school.address_line2,
                          school.city,
                          school.state,
                          school.postal_code,
                          school.country,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveSchool} className="school-card p-5 sm:p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-navy-900">
                    {school
                      ? isHi
                        ? 'विद्यालय प्रोफ़ाइल सेटिंग्स'
                        : 'School Profile Settings'
                      : isHi
                        ? 'नया विद्यालय बनाएं'
                        : 'Create School Profile'}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {isHi
                      ? 'यह जानकारी रिपोर्ट कार्ड, शुल्क रसीद और पोर्टल हेडर में प्रदर्शित होती है।'
                      : 'Used across report cards, printable fee receipts, and timetables.'}
                  </p>
                </div>
                {school && <StatusBadge label={school.code} tone="navy" />}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'विद्यालय का नाम *' : 'School Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={schoolForm.name}
                    onChange={(e) => setSchoolForm((prev) => ({ ...prev, name: e.target.value }))}
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'विद्यालय कोड *' : 'School Code *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={schoolForm.code}
                    onChange={(e) => setSchoolForm((prev) => ({ ...prev, code: e.target.value }))}
                    placeholder="BGS-001"
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'संबद्धता संख्या' : 'Affiliation Number'}
                  </label>
                  <input
                    type="text"
                    value={schoolForm.affiliation_number}
                    onChange={(e) =>
                      setSchoolForm((prev) => ({ ...prev, affiliation_number: e.target.value }))
                    }
                    className="input-field"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'आदर्श वाक्य (Motto)' : 'School Motto'}
                  </label>
                  <input
                    type="text"
                    value={schoolForm.motto}
                    onChange={(e) => setSchoolForm((prev) => ({ ...prev, motto: e.target.value }))}
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'ईमेल' : 'Official Email'}
                  </label>
                  <input
                    type="email"
                    value={schoolForm.email}
                    onChange={(e) => setSchoolForm((prev) => ({ ...prev, email: e.target.value }))}
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'फ़ोन नंबर' : 'Phone Number'}
                  </label>
                  <input
                    type="tel"
                    value={schoolForm.phone}
                    onChange={(e) => setSchoolForm((prev) => ({ ...prev, phone: e.target.value }))}
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'वेबसाइट' : 'Website'}
                  </label>
                  <input
                    type="url"
                    value={schoolForm.website}
                    onChange={(e) =>
                      setSchoolForm((prev) => ({ ...prev, website: e.target.value }))
                    }
                    placeholder="https://..."
                    className="input-field"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'पता पंक्ति 1' : 'Address Line 1'}
                  </label>
                  <input
                    type="text"
                    value={schoolForm.address_line1}
                    onChange={(e) =>
                      setSchoolForm((prev) => ({ ...prev, address_line1: e.target.value }))
                    }
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'पता पंक्ति 2' : 'Address Line 2'}
                  </label>
                  <input
                    type="text"
                    value={schoolForm.address_line2}
                    onChange={(e) =>
                      setSchoolForm((prev) => ({ ...prev, address_line2: e.target.value }))
                    }
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'शहर' : 'City'}
                  </label>
                  <input
                    type="text"
                    value={schoolForm.city}
                    onChange={(e) => setSchoolForm((prev) => ({ ...prev, city: e.target.value }))}
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'राज्य' : 'State'}
                  </label>
                  <input
                    type="text"
                    value={schoolForm.state}
                    onChange={(e) => setSchoolForm((prev) => ({ ...prev, state: e.target.value }))}
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'पिन कोड' : 'Postal Code'}
                  </label>
                  <input
                    type="text"
                    value={schoolForm.postal_code}
                    onChange={(e) =>
                      setSchoolForm((prev) => ({ ...prev, postal_code: e.target.value }))
                    }
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'देश' : 'Country'}
                  </label>
                  <input
                    type="text"
                    value={schoolForm.country}
                    onChange={(e) =>
                      setSchoolForm((prev) => ({ ...prev, country: e.target.value }))
                    }
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'समय क्षेत्र' : 'Timezone'}
                  </label>
                  <input
                    type="text"
                    value={schoolForm.timezone}
                    onChange={(e) =>
                      setSchoolForm((prev) => ({ ...prev, timezone: e.target.value }))
                    }
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'डिफ़ॉल्ट भाषा' : 'Default Language'}
                  </label>
                  <select
                    value={schoolForm.default_language}
                    onChange={(e) =>
                      setSchoolForm((prev) => ({
                        ...prev,
                        default_language: e.target.value as Language,
                      }))
                    }
                    className="input-field"
                  >
                    <option value="en">English (EN)</option>
                    <option value="hi">हिंदी (HI)</option>
                  </select>
                </div>
              </div>

              <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
                <button type="submit" disabled={isSaving} className="btn-primary">
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{isSaving ? t.common.saving : t.common.save}</span>
                </button>
              </div>
            </form>
          )}
        </>
      )}

      {/* TAB 3: ACTIVITY LOGS (ADMIN ONLY) */}
      {activeTab === 'logs' && isAdmin && (
        <div className="space-y-4">
          <div className="school-card p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <div className="relative md:col-span-2">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder={
                    isHi ? 'विवरण, मॉड्यूल या उपयोगकर्ता खोजें...' : 'Search description, actor, or table...'
                  }
                  className="input-field py-2 pl-9"
                />
              </div>

              <select
                value={logActionFilter}
                onChange={(e) => setLogActionFilter(e.target.value)}
                className="input-field py-2"
              >
                <option value="all">{isHi ? 'सभी क्रियाएं' : 'All Actions'}</option>
                {distinctActions.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>

              <select
                value={logEntityFilter}
                onChange={(e) => setLogEntityFilter(e.target.value)}
                className="input-field py-2"
              >
                <option value="all">{isHi ? 'सभी मॉड्यूल' : 'All Modules'}</option>
                {distinctEntities.map((ent) => (
                  <option key={ent} value={ent}>
                    {ent}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {isHi
                  ? `${filteredLogs.length} प्रविष्टियाँ दिखाई जा रही हैं (अपरिवर्तनीय ऑडिट लॉग)`
                  : `Showing ${filteredLogs.length} entries (read-only immutable audit log)`}
              </span>
              <div className="flex items-center gap-2">
                <label htmlFor="logs-limit">{isHi ? 'सीमा:' : 'Limit:'}</label>
                <select
                  id="logs-limit"
                  value={logsLimit}
                  onChange={(e) => setLogsLimit(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-navy-800"
                >
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value={200}>200</option>
                </select>
              </div>
            </div>
          </div>

          {logsLoading ? (
            <div className="school-card flex h-56 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-navy-700" aria-hidden="true" />
            </div>
          ) : filteredLogs.length === 0 ? (
            <EmptyState
              icon={Activity}
              title={isHi ? 'अभी कोई गतिविधि लॉग नहीं' : 'No Activity Logs Found'}
              description={
                logs.length === 0
                  ? isHi
                    ? 'समय-सारणी, सूचनाएं, अवकाश और सेटिंग्स में किए गए बदलाव यहाँ स्वतः रिकॉर्ड होंगे।'
                    : 'Actions performed across timetables, notices, leaves, and settings will appear here automatically.'
                  : isHi
                    ? 'चयनित फ़िल्टर से कोई लॉग मेल नहीं खाता।'
                    : 'No log entries match your current filters.'
              }
            />
          ) : (
            <div className="school-card divide-y divide-slate-100 overflow-hidden">
              {filteredLogs.map((log) => {
                const actor = log.actor_id ? profileMap.get(log.actor_id) : null;
                const roleInfo = log.actor_role ? ROLE_META[log.actor_role] : null;
                const hasMeta =
                  log.metadata &&
                  typeof log.metadata === 'object' &&
                  Object.keys(log.metadata).length > 0;
                const isExpanded = expandedLogId === log.id;

                return (
                  <div key={log.id} className="p-4 transition-colors hover:bg-surface-muted/50">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            label={log.action.toUpperCase()}
                            tone={ACTION_TONE[log.action] ?? 'slate'}
                          />
                          <StatusBadge label={log.entity_type} tone="navy" />
                          {roleInfo && (
                            <span className="text-[11px] font-medium text-slate-500">
                              {isHi ? roleInfo.labelHi : roleInfo.labelEn}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm font-medium text-navy-900">
                          {log.description || `${log.action} on ${log.entity_type}`}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {actor ? actor.full_name : isHi ? 'सिस्टम / अज्ञात' : 'System'} ·{' '}
                          {formatDateTime(log.created_at, language)}
                          {log.ip_address ? ` · ${log.ip_address}` : ''}
                        </p>
                      </div>

                      {hasMeta && (
                        <button
                          type="button"
                          onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                          className="inline-flex w-fit shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          <span>{isHi ? 'विवरण' : 'Metadata'}</span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>

                    {isExpanded && hasMeta && (
                      <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-slate-900 p-3 text-[11px] text-slate-100">
                        {JSON.stringify(log.metadata, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
            <ChangePasswordCard />

    </div>
  );
}
