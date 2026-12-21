import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Building2,
  Calendar,
  CalendarOff,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FeedbackBanner, type FeedbackState } from '@/components/ui/FeedbackBanner';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useSchoolContext } from '@/hooks/useSchoolContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { logActivity } from '@/lib/activityLog';
import { cn } from '@/lib/cn';
import { emptyToNull, formatDateShort, formatDbError, fullName } from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import { ROLE_META, type UserRole } from '@/types';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type {
  LeaveApplicationRow,
  LeaveStatus,
  ProfileRow,
  StudentRow,
  TeacherRow,
} from '@/types/database';

function getTodayIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function daysBetweenInclusive(start: string, end: string): number {
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, diff + 1);
}

const LEAVE_TYPES = [
  { value: 'Sick Leave', hi: 'बीमारी अवकाश' },
  { value: 'Casual Leave', hi: 'आकस्मिक अवकाश' },
  { value: 'Medical Leave', hi: 'चिकित्सा अवकाश' },
  { value: 'Family Emergency', hi: 'पारिवारिक आपातकाल' },
  { value: 'Personal Leave', hi: 'व्यक्तिगत अवकाश' },
  { value: 'Duty / Official Leave', hi: 'कार्यालयी अवकाश' },
  { value: 'Other', hi: 'अन्य' },
];

const STATUS_META: Record<
  LeaveStatus,
  { en: string; hi: string; tone: 'amber' | 'emerald' | 'rose' | 'slate' }
> = {
  pending: { en: 'Pending', hi: 'लंबित', tone: 'amber' },
  approved: { en: 'Approved', hi: 'स्वीकृत', tone: 'emerald' },
  rejected: { en: 'Rejected', hi: 'अस्वीकृत', tone: 'rose' },
  cancelled: { en: 'Cancelled', hi: 'रद्द', tone: 'slate' },
};

export function LeaveApplicationsPage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const { schoolId, isLoading: isSchoolLoading, error: schoolError } = useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const isTeacher = user.role === 'teacher';
  const isStudent = user.role === 'student';

  const [applications, setApplications] = useState<LeaveApplicationRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [myTeacher, setMyTeacher] = useState<TeacherRow | null>(null);
  const [myStudent, setMyStudent] = useState<StudentRow | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<LeaveStatus | 'all'>('all');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
  const [teacherTab, setTeacherTab] = useState<'all' | 'mine' | 'students'>('all');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Apply modal
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyForm, setApplyForm] = useState({
    leave_type: 'Sick Leave',
    start_date: getTodayIso(),
    end_date: getTodayIso(),
    reason: '',
  });

  // Review modal (Admin)
  const [reviewTarget, setReviewTarget] = useState<LeaveApplicationRow | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');

  // Confirm cancel / delete
  const [cancelTarget, setCancelTarget] = useState<LeaveApplicationRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LeaveApplicationRow | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const appsRes = await supabase
        .from('leave_applications')
        .select('*')
        .order('created_at', { ascending: false });

      if (appsRes.error) throw appsRes.error;
      setApplications(appsRes.data ?? []);

      if (isAdmin) {
        const [profRes, tchRes, stuRes] = await Promise.all([
          supabase.from('profiles').select('*'),
          supabase.from('teachers').select('*'),
          supabase.from('students').select('*'),
        ]);
        const lookupErr = profRes.error || tchRes.error || stuRes.error;
        if (lookupErr) throw lookupErr;
        setProfiles(profRes.data ?? []);
        setTeachers(tchRes.data ?? []);
        setStudents(stuRes.data ?? []);
      } else if (isTeacher) {
        const [tchRes, stuRes] = await Promise.all([
          supabase.from('teachers').select('*').eq('profile_id', user.id).maybeSingle(),
          supabase.from('students').select('*'),
        ]);
        if (tchRes.error) throw tchRes.error;
        if (stuRes.error) throw stuRes.error;
        setMyTeacher(tchRes.data ?? null);
        setTeachers(tchRes.data ? [tchRes.data] : []);
        setStudents(stuRes.data ?? []);
      } else if (isStudent) {
        const stuRes = await supabase
          .from('students')
          .select('*')
          .eq('profile_id', user.id)
          .maybeSingle();
        if (stuRes.error) throw stuRes.error;
        setMyStudent(stuRes.data ?? null);
        setStudents(stuRes.data ? [stuRes.data] : []);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(
          err,
          isHi ? 'अवकाश आवेदन लोड करने में त्रुटि।' : 'Failed to load leave applications.'
        ),
      });
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, isHi, isStudent, isTeacher, user.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const teacherMap = useMemo(() => new Map(teachers.map((tRow) => [tRow.id, tRow])), [teachers]);
  const studentMap = useMemo(() => new Map(students.map((sRow) => [sRow.id, sRow])), [students]);

  const getApplicantDisplay = useCallback(
    (app: LeaveApplicationRow): { name: string; subtitle: string } => {
      if (app.applicant_profile_id === user.id) {
        return {
          name: user.fullName,
          subtitle: isHi ? 'स्वयं (आप)' : 'You',
        };
      }
      if (app.teacher_id) {
        const tch = teacherMap.get(app.teacher_id);
        if (tch) {
          return {
            name: fullName(tch.first_name, tch.last_name),
            subtitle: `${tch.designation} · ${tch.employee_code}`,
          };
        }
      }
      if (app.student_id) {
        const stu = studentMap.get(app.student_id);
        if (stu) {
          return {
            name: fullName(stu.first_name, stu.last_name),
            subtitle: `${isHi ? 'प्रवेश सं.' : 'Adm.'} ${stu.admission_number}`,
          };
        }
      }
      const prof = profileMap.get(app.applicant_profile_id);
      if (prof) {
        return { name: prof.full_name, subtitle: prof.email };
      }
      return {
        name: isHi ? ROLE_META[app.applicant_role].labelHi : ROLE_META[app.applicant_role].labelEn,
        subtitle: '',
      };
    },
    [isHi, profileMap, studentMap, teacherMap, user.fullName, user.id]
  );

  const canApply =
    (isTeacher && Boolean(myTeacher)) || (isStudent && Boolean(myStudent));

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (isAdmin && roleFilter !== 'all' && app.applicant_role !== roleFilter) return false;
      if (isTeacher) {
        if (teacherTab === 'mine' && app.applicant_profile_id !== user.id) return false;
        if (teacherTab === 'students' && !app.student_id) return false;
      }
      if (q) {
        const applicant = getApplicantDisplay(app);
        const hay = `${applicant.name} ${applicant.subtitle} ${app.leave_type} ${app.reason} ${app.review_notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    applications,
    getApplicantDisplay,
    isAdmin,
    isTeacher,
    roleFilter,
    searchQuery,
    statusFilter,
    teacherTab,
    user.id,
  ]);

  const kpis = useMemo(
    () => ({
      total: applications.length,
      pending: applications.filter((a) => a.status === 'pending').length,
      approved: applications.filter((a) => a.status === 'approved').length,
      rejected: applications.filter((a) => a.status === 'rejected').length,
    }),
    [applications]
  );

  const handleOpenApply = () => {
    setApplyForm({
      leave_type: 'Sick Leave',
      start_date: getTodayIso(),
      end_date: getTodayIso(),
      reason: '',
    });
    setApplyOpen(true);
  };

  const handleSubmitLeave = async (e: FormEvent) => {
    e.preventDefault();
    if (!schoolId) return;

    if (!applyForm.reason.trim()) {
      setFeedback({
        type: 'error',
        message: isHi ? 'कृपया अवकाश का कारण दर्ज करें।' : 'Please provide a reason for leave.',
      });
      return;
    }
    if (applyForm.end_date < applyForm.start_date) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'समाप्ति तिथि प्रारंभ तिथि से पहले नहीं हो सकती।'
          : 'End date cannot be earlier than start date.',
      });
      return;
    }

    if (isTeacher && !myTeacher) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'आपके खाते से कोई शिक्षक रिकॉर्ड जुड़ा नहीं है। कृपया एडमिन से संपर्क करें।'
          : 'No teacher record is linked to your account. Please contact your School Administrator.',
      });
      return;
    }

    if (isStudent && !myStudent) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'आपके खाते से कोई छात्र रिकॉर्ड जुड़ा नहीं है। कृपया एडमिन से संपर्क करें।'
          : 'No student record is linked to your account. Please contact your School Administrator.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        school_id: schoolId,
        applicant_profile_id: user.id,
        applicant_role: user.role,
        teacher_id: isTeacher ? myTeacher?.id ?? null : null,
        student_id: isStudent ? myStudent?.id ?? null : null,
        leave_type: applyForm.leave_type,
        start_date: applyForm.start_date,
        end_date: applyForm.end_date,
        reason: applyForm.reason.trim(),
        status: 'pending' as LeaveStatus,
        reviewed_by: null,
        reviewed_at: null,
        review_notes: null,
      };

      const { data, error } = await supabase
        .from('leave_applications')
        .insert(payload)
        .select('id')
        .single();
      if (error) throw error;

      void logActivity({
        user,
        schoolId,
        action: 'create',
        entityType: 'leave_applications',
        entityId: data?.id ?? null,
        description: `Submitted ${applyForm.leave_type} (${applyForm.start_date} to ${applyForm.end_date})`,
        metadata: { leave_type: applyForm.leave_type, start_date: applyForm.start_date, end_date: applyForm.end_date },
      });

      setApplyOpen(false);
      setFeedback({
        type: 'success',
        message: isHi
          ? 'अवकाश आवेदन सफलतापूर्वक जमा कर दिया गया।'
          : 'Leave application submitted successfully.',
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(
          err,
          isHi ? 'अवकाश आवेदन जमा करने में विफल।' : 'Failed to submit leave application.'
        ),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReviewDecision = async (decision: 'approved' | 'rejected') => {
    if (!reviewTarget || !isAdmin) return;
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('leave_applications')
        .update({
          status: decision,
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
          review_notes: emptyToNull(reviewNotes),
        })
        .eq('id', reviewTarget.id);
      if (error) throw error;

      const applicant = getApplicantDisplay(reviewTarget);
      void logActivity({
        user,
        schoolId,
        action: decision === 'approved' ? 'approve' : 'reject',
        entityType: 'leave_applications',
        entityId: reviewTarget.id,
        description: `${decision === 'approved' ? 'Approved' : 'Rejected'} ${reviewTarget.leave_type} for ${applicant.name}`,
        metadata: { decision, review_notes: emptyToNull(reviewNotes) },
      });

      setReviewTarget(null);
      setReviewNotes('');
      setFeedback({
        type: 'success',
        message:
          decision === 'approved'
            ? isHi
              ? 'अवकाश आवेदन स्वीकृत किया गया।'
              : 'Leave application approved.'
            : isHi
              ? 'अवकाश आवेदन अस्वीकृत किया गया।'
              : 'Leave application rejected.',
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, 'Failed to review leave application.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('leave_applications')
        .update({ status: 'cancelled' })
        .eq('id', cancelTarget.id);
      if (error) throw error;

      void logActivity({
        user,
        schoolId,
        action: 'cancel',
        entityType: 'leave_applications',
        entityId: cancelTarget.id,
        description: `Cancelled ${cancelTarget.leave_type} (${cancelTarget.start_date} to ${cancelTarget.end_date})`,
      });

      setCancelTarget(null);
      setFeedback({
        type: 'success',
        message: isHi ? 'अवकाश आवेदन रद्द किया गया।' : 'Leave application cancelled.',
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, 'Failed to cancel leave application.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !isAdmin) return;
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('leave_applications')
        .delete()
        .eq('id', deleteTarget.id);
      if (error) throw error;

      void logActivity({
        user,
        schoolId,
        action: 'delete',
        entityType: 'leave_applications',
        entityId: deleteTarget.id,
        description: `Deleted leave application (${deleteTarget.leave_type})`,
      });

      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        message: isHi ? 'अवकाश आवेदन हटा दिया गया।' : 'Leave application deleted.',
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, 'Failed to delete leave application.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (!isSchoolLoading && !schoolId) {
    return (
      <div className="space-y-4">
        <FeedbackBanner feedback={schoolError ? { type: 'error', message: schoolError } : null} onDismiss={() => undefined} />
        <EmptyState
          icon={Building2}
          title={t.common.noSchoolTitle}
          description={t.common.noSchoolBody}
          action={
            isAdmin ? (
              <Link to="/app/academics" className="btn-primary">
                {t.common.setupSchoolBtn}
              </Link>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <StatusBadge label={t.common.liveTag} tone="emerald" />
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-navy-900">
            {isHi ? 'अवकाश आवेदन' : 'Leave Applications'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin
              ? isHi
                ? 'शिक्षकों और छात्रों के अवकाश आवेदनों की समीक्षा करें, स्वीकृत या अस्वीकृत करें।'
                : 'Review, approve, or reject leave requests from teachers and students.'
              : isTeacher
                ? isHi
                  ? 'अपना अवकाश आवेदन जमा करें और अपनी कक्षा के छात्रों के आवेदन देखें।'
                  : 'Submit your leave requests and view pending leaves from your class students.'
                : isHi
                  ? 'ऑनलाइन अवकाश आवेदन जमा करें और उसकी स्वीकृति स्थिति ट्रैक करें।'
                  : 'Apply for leave and track approval status in real time.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="btn-secondary px-3.5 py-2 text-xs"
          >
            <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>
          {!isAdmin && (
            <button
              type="button"
              onClick={handleOpenApply}
              disabled={!canApply}
              className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{isHi ? 'अवकाश के लिए आवेदन' : 'Apply for Leave'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Warning if teacher/student account isn't linked yet */}
      {!isLoading && !isAdmin && !canApply && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 sm:text-sm">
          {isHi
            ? `आपके खाते से अभी कोई सक्रिय ${isTeacher ? 'शिक्षक' : 'छात्र'} रिकॉर्ड लिंक नहीं है। आवेदन करने से पहले स्कूल एडमिन से प्रोफ़ाइल लिंक करने का अनुरोध करें।`
            : `Your login account is not yet linked to an active ${isTeacher ? 'teacher' : 'student'} record. Please ask your School Administrator to link your profile before applying.`}
        </div>
      )}

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="school-card p-4">
          <p className="text-xs font-medium text-slate-500">{isHi ? 'कुल आवेदन' : 'Total Requests'}</p>
          <p className="mt-1 font-display text-2xl font-bold text-navy-900">
            {isLoading ? '—' : kpis.total}
          </p>
        </div>
        <div className="school-card p-4">
          <p className="text-xs font-medium text-slate-500">{isHi ? 'लंबित' : 'Pending Review'}</p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-600">
            {isLoading ? '—' : kpis.pending}
          </p>
        </div>
        <div className="school-card p-4">
          <p className="text-xs font-medium text-slate-500">{isHi ? 'स्वीकृत' : 'Approved'}</p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-600">
            {isLoading ? '—' : kpis.approved}
          </p>
        </div>
        <div className="school-card p-4">
          <p className="text-xs font-medium text-slate-500">{isHi ? 'अस्वीकृत' : 'Rejected'}</p>
          <p className="mt-1 font-display text-2xl font-bold text-rose-600">
            {isLoading ? '—' : kpis.rejected}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="school-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isHi ? 'नाम, प्रकार या कारण से खोजें...' : 'Search by applicant, type, or reason...'
              }
              className="input-field py-2 pl-9"
            />
          </div>

          {isAdmin && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as UserRole | 'all')}
              className="input-field py-2 md:w-44"
            >
              <option value="all">{isHi ? 'सभी भूमिकाएं' : 'All Roles'}</option>
              <option value="teacher">{isHi ? 'शिक्षक' : 'Teachers'}</option>
              <option value="student">{isHi ? 'छात्र' : 'Students'}</option>
              <option value="school_admin">{isHi ? 'स्कूल एडमिन' : 'School Admins'}</option>
            </select>
          )}

          {isTeacher && (
            <div className="flex rounded-xl border border-slate-200 bg-surface-muted p-1">
              {(
                [
                  { key: 'all', en: 'All', hi: 'सभी' },
                  { key: 'mine', en: 'My Leaves', hi: 'मेरे आवेदन' },
                  { key: 'students', en: 'Class Students', hi: 'कक्षा छात्र' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTeacherTab(tab.key)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap',
                    teacherTab === tab.key
                      ? 'bg-navy-800 text-white shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  )}
                >
                  {isHi ? tab.hi : tab.en}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: 'all', label: t.common.all },
              { key: 'pending', label: isHi ? STATUS_META.pending.hi : STATUS_META.pending.en },
              { key: 'approved', label: isHi ? STATUS_META.approved.hi : STATUS_META.approved.en },
              { key: 'rejected', label: isHi ? STATUS_META.rejected.hi : STATUS_META.rejected.en },
              { key: 'cancelled', label: isHi ? STATUS_META.cancelled.hi : STATUS_META.cancelled.en },
            ] as { key: LeaveStatus | 'all'; label: string }[]
          ).map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => setStatusFilter(chip.key)}
              className={cn(
                'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                statusFilter === chip.key
                  ? 'bg-navy-800 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              )}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Applications List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="school-card h-28 animate-pulse bg-slate-100/70" />
          ))}
        </div>
      ) : filteredApplications.length === 0 ? (
        <EmptyState
          icon={CalendarOff}
          title={isHi ? 'कोई अवकाश आवेदन नहीं मिला' : 'No Leave Applications Found'}
          description={
            applications.length === 0
              ? isHi
                ? 'अभी तक कोई अवकाश आवेदन जमा नहीं किया गया है।'
                : 'No leave requests have been submitted yet.'
              : isHi
                ? 'चयनित फ़िल्टर से कोई आवेदन मेल नहीं खाता।'
                : 'Try changing the status filter or search query.'
          }
          action={
            applications.length === 0 && canApply ? (
              <button type="button" onClick={handleOpenApply} className="btn-primary">
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{isHi ? 'अवकाश के लिए आवेदन' : 'Apply for Leave'}</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredApplications.map((app) => {
            const st = STATUS_META[app.status];
            const roleMeta = ROLE_META[app.applicant_role];
            const applicant = getApplicantDisplay(app);
            const duration = daysBetweenInclusive(app.start_date, app.end_date);
            const isOwnPending = app.applicant_profile_id === user.id && app.status === 'pending';
            const leaveTypeInfo = LEAVE_TYPES.find((l) => l.value === app.leave_type);

            return (
              <div key={app.id} className="school-card-hover p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge label={isHi ? st.hi : st.en} tone={st.tone} />
                      <StatusBadge
                        label={isHi ? roleMeta.labelHi : roleMeta.labelEn}
                        tone="navy"
                      />
                      <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-navy-700 ring-1 ring-slate-200/70">
                        {isHi && leaveTypeInfo ? leaveTypeInfo.hi : app.leave_type}
                      </span>
                    </div>

                    <div className="mt-2.5">
                      <h3 className="font-display text-base font-bold text-navy-900">
                        {applicant.name}
                      </h3>
                      {applicant.subtitle && (
                        <p className="text-xs text-slate-500">{applicant.subtitle}</p>
                      )}
                    </div>

                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {app.reason}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-medium text-navy-700">
                        <Calendar className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
                        {formatDateShort(app.start_date, language)}
                        {app.end_date !== app.start_date
                          ? ` — ${formatDateShort(app.end_date, language)}`
                          : ''}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {duration} {isHi ? 'दिन' : duration === 1 ? 'day' : 'days'}
                      </span>
                      <span>
                        {isHi ? 'आवेदन तिथि:' : 'Applied:'}{' '}
                        {formatDateShort(app.created_at, language)}
                      </span>
                    </div>

                    {(app.review_notes || app.reviewed_at) && (
                      <div className="mt-3 rounded-xl border border-slate-200/80 bg-surface-muted/70 px-3.5 py-2.5 text-xs">
                        <p className="font-semibold text-navy-800">
                          {isHi ? 'समीक्षा टिप्पणी:' : 'Admin Review Note:'}
                          {app.reviewed_at && (
                            <span className="ml-2 font-normal text-slate-500">
                              {formatDateShort(app.reviewed_at, language)}
                            </span>
                          )}
                        </p>
                        {app.review_notes && (
                          <p className="mt-0.5 text-slate-600">{app.review_notes}</p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2 self-end sm:self-start">
                    {isAdmin && app.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewTarget(app);
                          setReviewNotes(app.review_notes ?? '');
                        }}
                        className="btn-primary px-3.5 py-2 text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isHi ? 'समीक्षा करें' : 'Review'}</span>
                      </button>
                    )}

                    {isOwnPending && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(app)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isHi ? 'रद्द करें' : 'Cancel'}</span>
                      </button>
                    )}

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(app)}
                        aria-label={t.common.delete}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Apply Leave Modal */}
      <Modal
        open={applyOpen}
        onClose={() => !isSaving && setApplyOpen(false)}
        title={isHi ? 'अवकाश आवेदन जमा करें' : 'Apply for Leave'}
        subtitle={
          isHi
            ? 'आपका आवेदन समीक्षा के लिए स्कूल प्रशासन को भेजा जाएगा।'
            : 'Your request will be sent to the School Administrator for approval.'
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setApplyOpen(false)}
              disabled={isSaving}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button type="submit" form="leave-apply-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isHi ? 'आवेदन जमा करें' : 'Submit Application'}</span>
            </button>
          </>
        }
      >
        <form id="leave-apply-form" onSubmit={handleSubmitLeave} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-700">
              {isHi ? 'अवकाश का प्रकार *' : 'Leave Type *'}
            </label>
            <select
              value={applyForm.leave_type}
              onChange={(e) => setApplyForm((prev) => ({ ...prev, leave_type: e.target.value }))}
              className="input-field"
            >
              {LEAVE_TYPES.map((lt) => (
                <option key={lt.value} value={lt.value}>
                  {isHi ? lt.hi : lt.value}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'प्रारंभ तिथि *' : 'Start Date *'}
              </label>
              <input
                type="date"
                required
                value={applyForm.start_date}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setApplyForm((prev) => ({
                    ...prev,
                    start_date: nextStart,
                    end_date: prev.end_date < nextStart ? nextStart : prev.end_date,
                  }));
                }}
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'समाप्ति तिथि *' : 'End Date *'}
              </label>
              <input
                type="date"
                required
                min={applyForm.start_date}
                value={applyForm.end_date}
                onChange={(e) => setApplyForm((prev) => ({ ...prev, end_date: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>

          <div className="rounded-xl bg-accent-50/70 px-3.5 py-2 text-xs font-semibold text-accent-800">
            {isHi ? 'कुल अवधि:' : 'Total duration:'}{' '}
            {daysBetweenInclusive(applyForm.start_date, applyForm.end_date)}{' '}
            {isHi
              ? 'दिन'
              : daysBetweenInclusive(applyForm.start_date, applyForm.end_date) === 1
                ? 'day'
                : 'days'}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-700">
              {isHi ? 'कारण *' : 'Reason *'}
            </label>
            <textarea
              required
              rows={4}
              value={applyForm.reason}
              onChange={(e) => setApplyForm((prev) => ({ ...prev, reason: e.target.value }))}
              placeholder={
                isHi
                  ? 'अवकाश का कारण स्पष्ट रूप से लिखें...'
                  : 'Briefly explain the reason for your leave request...'
              }
              className="input-field resize-y"
            />
          </div>
        </form>
      </Modal>

      {/* Admin Review Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => !isSaving && setReviewTarget(null)}
        title={isHi ? 'अवकाश आवेदन की समीक्षा' : 'Review Leave Application'}
        subtitle={
          reviewTarget
            ? `${getApplicantDisplay(reviewTarget).name} · ${reviewTarget.leave_type}`
            : undefined
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReviewTarget(null)}
              disabled={isSaving}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleReviewDecision('rejected')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              <span>{isHi ? 'अस्वीकृत करें' : 'Reject'}</span>
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleReviewDecision('approved')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isHi ? 'स्वीकृत करें' : 'Approve'}</span>
            </button>
          </>
        }
      >
        {reviewTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-surface-muted/70 p-3.5 text-xs">
              <p className="font-semibold text-navy-800">
                {formatDateShort(reviewTarget.start_date, language)}
                {reviewTarget.end_date !== reviewTarget.start_date
                  ? ` — ${formatDateShort(reviewTarget.end_date, language)}`
                  : ''}{' '}
                ({daysBetweenInclusive(reviewTarget.start_date, reviewTarget.end_date)}{' '}
                {isHi ? 'दिन' : 'days'})
              </p>
              <p className="mt-1.5 whitespace-pre-line text-sm text-slate-700">
                {reviewTarget.reason}
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'समीक्षा टिप्पणी (वैकल्पिक)' : 'Review Notes (optional)'}
              </label>
              <textarea
                rows={3}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder={
                  isHi
                    ? 'स्वीकृति या अस्वीकृति पर कोई टिप्पणी...'
                    : 'Add an optional note visible to the applicant...'
                }
                className="input-field resize-y"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Cancel Confirm */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={isHi ? 'अवकाश आवेदन रद्द करें?' : 'Cancel Leave Application?'}
        description={
          isHi
            ? 'क्या आप वाकई अपना यह लंबित अवकाश आवेदन रद्द करना चाहते हैं?'
            : 'Are you sure you want to cancel your pending leave application?'
        }
        confirmLabel={isHi ? 'हाँ, रद्द करें' : 'Cancel Leave'}
        cancelLabel={t.common.close}
        isLoading={isSaving}
        onConfirm={() => void handleConfirmCancel()}
        onClose={() => setCancelTarget(null)}
      />

      {/* Delete Confirm (Admin) */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={isHi ? 'अवकाश आवेदन हटाएं?' : 'Delete Leave Application?'}
        description={
          isHi
            ? 'यह अवकाश रिकॉर्ड स्थायी रूप से हट जाएगा।'
            : 'This leave application record will be permanently deleted.'
        }
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        isLoading={isSaving}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
