import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CreateLoginModal,
  type LoginProvisionTarget,
  type ProvisionedLoginResult,
} from '@/components/auth/CreateLoginModal';
import { Avatar } from '@/components/ui/Avatar';
import { AvatarUpload } from '@/components/ui/AvatarUpload';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FeedbackBanner, type FeedbackState } from '@/components/ui/FeedbackBanner';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useSchoolContext } from '@/hooks/useSchoolContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/lib/cn';
import { emptyToNull, formatDateShort, formatDbError, fullName } from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type {
  AcademicSessionRow,
  ClassRow,
  GenderType,
  SectionRow,
  SubjectRow,
  TeacherAssignmentRow,
  TeacherRow,
  TeacherStatus,
} from '@/types/database';

type TabKey = 'teachers' | 'assignments';

const TEACHER_STATUS_OPTIONS: TeacherStatus[] = ['active', 'on_leave', 'resigned', 'inactive'];

const TEACHER_STATUS_TONE: Record<TeacherStatus, 'emerald' | 'amber' | 'rose' | 'slate'> = {
  active: 'emerald',
  on_leave: 'amber',
  resigned: 'rose',
  inactive: 'slate',
};

const EMPTY_TEACHER_FORM = {
  employee_code: '',
  first_name: '',
  last_name: '',
  gender: '' as '' | GenderType,
  date_of_birth: '',
  email: '',
  phone: '',
  alternate_phone: '',
  department: '',
  designation: 'Teacher',
  qualification: '',
  specialization: '',
  experience_years: '0',
  joining_date: new Date().toISOString().slice(0, 10),
  address: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  blood_group: '',
  photo_url: '',
  status: 'active' as TeacherStatus,
};

const EMPTY_ASSIGNMENT_FORM = {
  academic_session_id: '',
  teacher_id: '',
  class_id: '',
  section_id: '',
  subject_id: '',
  is_class_teacher: false,
  is_active: true,
};

interface DeleteTarget {
  type: TabKey;
  id: string;
  label: string;
}

export function StaffPage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const { schoolId, isLoading: isSchoolLoading } = useSchoolContext(user);
  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';

  const [activeTab, setActiveTab] = useState<TabKey>('teachers');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [teacherFilter, setTeacherFilter] = useState('all');

  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignmentRow[]>([]);
  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  // Teacher Modal
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<TeacherRow | null>(null);
  const [teacherForm, setTeacherForm] = useState(EMPTY_TEACHER_FORM);
  const [loginTarget, setLoginTarget] = useState<LoginProvisionTarget | null>(null);

  const openCreateLogin = (tr: TeacherRow) => {
    if (!schoolId) return;
    setLoginTarget({
      role: 'teacher',
      recordId: tr.id,
      schoolId,
      code: tr.employee_code,
      fullName: fullName(tr.first_name, tr.last_name),
      dateOfBirth: tr.date_of_birth,
      phoneCandidates: [tr.phone, tr.alternate_phone, tr.emergency_contact_phone],
      existingEmail: tr.email,
      designation: tr.designation,
    });
  };

  const handleLoginProvisioned = async (result: ProvisionedLoginResult) => {
    setFeedback({
      type: 'success',
      message:
        language === 'hi'
          ? `${result.full_name} के लिए पोर्टल लॉगिन (${result.email}) सफलतापूर्वक बन गया और लिंक हो गया।`
          : `Portal login created and linked for ${result.full_name} (${result.email}).`,
    });
    await loadData();
  };

  // Assignment Modal
  const [assignmentModalOpen, setAssignmentModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<TeacherAssignmentRow | null>(null);
  const [assignmentForm, setAssignmentForm] = useState(EMPTY_ASSIGNMENT_FORM);

  const loadData = useCallback(async () => {
    if (!schoolId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [
        teachersRes,
        assignmentsRes,
        sessionsRes,
        classesRes,
        sectionsRes,
        subjectsRes,
      ] = await Promise.all([
        supabase
          .from('teachers')
          .select('*')
          .eq('school_id', schoolId)
          .order('first_name', { ascending: true }),
        supabase
          .from('teacher_assignments')
          .select('*')
          .eq('school_id', schoolId)
          .order('created_at', { ascending: false }),
        supabase
          .from('academic_sessions')
          .select('*')
          .eq('school_id', schoolId)
          .order('is_active', { ascending: false })
          .order('start_date', { ascending: false }),
        supabase
          .from('classes')
          .select('*')
          .eq('school_id', schoolId)
          .order('numeric_level', { ascending: true, nullsFirst: false })
          .order('name', { ascending: true }),
        supabase
          .from('sections')
          .select('*')
          .eq('school_id', schoolId)
          .order('name', { ascending: true }),
        supabase
          .from('subjects')
          .select('*')
          .eq('school_id', schoolId)
          .order('name', { ascending: true }),
      ]);

      const err =
        teachersRes.error ||
        assignmentsRes.error ||
        sessionsRes.error ||
        classesRes.error ||
        sectionsRes.error ||
        subjectsRes.error;
      if (err) {
        setFeedback({ type: 'error', message: formatDbError(err) });
      }

      setTeachers(teachersRes.data ?? []);
      setAssignments(assignmentsRes.data ?? []);
      setSessions(sessionsRes.data ?? []);
      setClasses(classesRes.data ?? []);
      setSections(sectionsRes.data ?? []);
      setSubjects(subjectsRes.data ?? []);
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    if (!isSchoolLoading) {
      void loadData();
    }
  }, [isSchoolLoading, loadData]);

  const teacherMap = useMemo(() => new Map(teachers.map((tr) => [tr.id, tr])), [teachers]);
  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((sec) => [sec.id, sec])), [sections]);
  const subjectMap = useMemo(() => new Map(subjects.map((sub) => [sub.id, sub])), [subjects]);
  const activeSession = useMemo(() => sessions.find((s) => s.is_active) ?? sessions[0] ?? null, [sessions]);

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachers.filter((tr) => {
      if (statusFilter !== 'all' && tr.status !== statusFilter) return false;
      if (!q) return true;
      return (
        fullName(tr.first_name, tr.last_name).toLowerCase().includes(q) ||
        tr.employee_code.toLowerCase().includes(q) ||
        (tr.department?.toLowerCase().includes(q) ?? false) ||
        tr.designation.toLowerCase().includes(q) ||
        (tr.email?.toLowerCase().includes(q) ?? false) ||
        (tr.phone?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [searchQuery, statusFilter, teachers]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      if (teacherFilter !== 'all' && a.teacher_id !== teacherFilter) return false;
      if (!q) return true;
      const tr = teacherMap.get(a.teacher_id);
      const cls = classMap.get(a.class_id);
      const sec = sectionMap.get(a.section_id);
      const sub = a.subject_id ? subjectMap.get(a.subject_id) : null;
      const hay = [
        tr ? fullName(tr.first_name, tr.last_name) : '',
        tr?.employee_code ?? '',
        cls?.name ?? '',
        sec?.name ?? '',
        sub?.name ?? '',
        sub?.code ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [assignments, classMap, searchQuery, sectionMap, subjectMap, teacherFilter, teacherMap]);

  const assignmentClasses = useMemo(() => {
    if (!assignmentForm.academic_session_id) return classes;
    return classes.filter((c) => c.academic_session_id === assignmentForm.academic_session_id);
  }, [assignmentForm.academic_session_id, classes]);

  const assignmentSections = useMemo(() => {
    if (!assignmentForm.class_id) return [];
    return sections.filter((sec) => sec.class_id === assignmentForm.class_id);
  }, [assignmentForm.class_id, sections]);

  const assignmentSubjects = useMemo(() => {
    if (!assignmentForm.class_id) return subjects;
    return subjects.filter((sub) => !sub.class_id || sub.class_id === assignmentForm.class_id);
  }, [assignmentForm.class_id, subjects]);

  const assignmentPrereqsReady =
    teachers.length > 0 && sessions.length > 0 && classes.length > 0 && sections.length > 0;

  // ---------- Teachers CRUD ----------
  const openCreateTeacher = () => {
    setEditingTeacher(null);
    setTeacherForm({
      ...EMPTY_TEACHER_FORM,
      joining_date: new Date().toISOString().slice(0, 10),
    });
    setTeacherModalOpen(true);
  };

  const openEditTeacher = (row: TeacherRow) => {
    setEditingTeacher(row);
    setTeacherForm({
      employee_code: row.employee_code,
      first_name: row.first_name,
      last_name: row.last_name ?? '',
      gender: row.gender ?? '',
      date_of_birth: row.date_of_birth ?? '',
      email: row.email ?? '',
      phone: row.phone ?? '',
      alternate_phone: row.alternate_phone ?? '',
      department: row.department ?? '',
      designation: row.designation,
      qualification: row.qualification ?? '',
      specialization: row.specialization ?? '',
      experience_years: row.experience_years !== null ? String(row.experience_years) : '0',
      joining_date: row.joining_date,
      address: row.address ?? '',
      emergency_contact_name: row.emergency_contact_name ?? '',
      emergency_contact_phone: row.emergency_contact_phone ?? '',
      blood_group: row.blood_group ?? '',
      photo_url: row.photo_url ?? '',
      status: row.status,
    });
    setTeacherModalOpen(true);
  };

  const handleSaveTeacher = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId) return;
    if (!teacherForm.employee_code.trim() || !teacherForm.first_name.trim()) {
      setFeedback({ type: 'error', message: 'Employee code and first name are required.' });
      return;
    }

    const expVal = teacherForm.experience_years.trim()
      ? Number(teacherForm.experience_years)
      : 0;
    if (!Number.isFinite(expVal) || expVal < 0) {
      setFeedback({ type: 'error', message: 'Experience years cannot be negative.' });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        employee_code: teacherForm.employee_code.trim().toUpperCase(),
        first_name: teacherForm.first_name.trim(),
        last_name: emptyToNull(teacherForm.last_name),
        gender: teacherForm.gender ? teacherForm.gender : null,
        date_of_birth: emptyToNull(teacherForm.date_of_birth),
        email: emptyToNull(teacherForm.email),
        phone: emptyToNull(teacherForm.phone),
        alternate_phone: emptyToNull(teacherForm.alternate_phone),
        department: emptyToNull(teacherForm.department),
        designation: teacherForm.designation.trim() || 'Teacher',
        qualification: emptyToNull(teacherForm.qualification),
        specialization: emptyToNull(teacherForm.specialization),
        experience_years: expVal,
        joining_date: teacherForm.joining_date || new Date().toISOString().slice(0, 10),
        address: emptyToNull(teacherForm.address),
        emergency_contact_name: emptyToNull(teacherForm.emergency_contact_name),
        emergency_contact_phone: emptyToNull(teacherForm.emergency_contact_phone),
        blood_group: emptyToNull(teacherForm.blood_group),
        photo_url: emptyToNull(teacherForm.photo_url),
        status: teacherForm.status,
      };

      if (editingTeacher) {
        const { error } = await supabase
          .from('teachers')
          .update(payload)
          .eq('id', editingTeacher.id);
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        if (editingTeacher.profile_id && editingTeacher.photo_url !== payload.photo_url) {
          await supabase
            .from('profiles')
            .update({ avatar_url: payload.photo_url })
            .eq('id', editingTeacher.profile_id);
        }
        setFeedback({ type: 'success', message: 'Staff member updated.' });
      } else {
        const { error } = await supabase.from('teachers').insert({
          school_id: schoolId,
          profile_id: null,
          ...payload,
        });
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Staff member added successfully.' });
      }

      setTeacherModalOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  // ---------- Teacher Assignments CRUD ----------
  const openCreateAssignment = () => {
    const defaultSession = activeSession?.id ?? sessions[0]?.id ?? '';
    const defaultClass =
      classes.find((c) => c.academic_session_id === defaultSession)?.id ?? classes[0]?.id ?? '';
    const defaultSection = sections.find((sec) => sec.class_id === defaultClass)?.id ?? '';

    setEditingAssignment(null);
    setAssignmentForm({
      academic_session_id: defaultSession,
      teacher_id: teachers[0]?.id ?? '',
      class_id: defaultClass,
      section_id: defaultSection,
      subject_id: '',
      is_class_teacher: false,
      is_active: true,
    });
    setAssignmentModalOpen(true);
  };

  const openEditAssignment = (row: TeacherAssignmentRow) => {
    setEditingAssignment(row);
    setAssignmentForm({
      academic_session_id: row.academic_session_id,
      teacher_id: row.teacher_id,
      class_id: row.class_id,
      section_id: row.section_id,
      subject_id: row.subject_id ?? '',
      is_class_teacher: row.is_class_teacher,
      is_active: row.is_active,
    });
    setAssignmentModalOpen(true);
  };

  const handleSaveAssignment = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId) return;
    if (
      !assignmentForm.academic_session_id ||
      !assignmentForm.teacher_id ||
      !assignmentForm.class_id ||
      !assignmentForm.section_id
    ) {
      setFeedback({
        type: 'error',
        message: 'Session, teacher, class, and section are required.',
      });
      return;
    }

    if (!assignmentForm.subject_id && !assignmentForm.is_class_teacher) {
      setFeedback({
        type: 'error',
        message: 'Select a subject or mark the teacher as Class Teacher.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        academic_session_id: assignmentForm.academic_session_id,
        teacher_id: assignmentForm.teacher_id,
        class_id: assignmentForm.class_id,
        section_id: assignmentForm.section_id,
        subject_id: emptyToNull(assignmentForm.subject_id),
        is_class_teacher: assignmentForm.is_class_teacher,
        is_active: assignmentForm.is_active,
      };

      if (editingAssignment) {
        const { error } = await supabase
          .from('teacher_assignments')
          .update(payload)
          .eq('id', editingAssignment.id);
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Teacher assignment updated.' });
      } else {
        const { error } = await supabase.from('teacher_assignments').insert({
          school_id: schoolId,
          ...payload,
        });
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Teacher assigned successfully.' });
      }

      setAssignmentModalOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const table = deleteTarget.type === 'teachers' ? 'teachers' : 'teacher_assignments';
      const { error } = await supabase.from(table).delete().eq('id', deleteTarget.id);
      if (error) {
        setFeedback({ type: 'error', message: formatDbError(error) });
        return;
      }
      setFeedback({ type: 'success', message: `Deleted "${deleteTarget.label}".` });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  if (!isSchoolLoading && !schoolId) {
    return (
      <EmptyState
        icon={Building2}
        title={t.common.noSchoolTitle}
        description={t.common.noSchoolBody}
        action={
          <Link to="/app/academics" className="btn-primary">
            <span>{t.common.setupSchoolBtn}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={`${teachers.length} ${language === 'hi' ? 'स्टाफ' : 'staff'}`}
              tone="navy"
            />
            <StatusBadge
              label={`${assignments.length} ${language === 'hi' ? 'असाइनमेंट' : 'assignments'}`}
              tone="sky"
            />
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-navy-900">
            {language === 'hi' ? 'शिक्षक, स्टाफ व असाइनमेंट' : 'Faculty, Staff & Assignments'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {language === 'hi'
              ? 'शिक्षक/स्टाफ प्रोफ़ाइल और कक्षा/विषय असाइनमेंट प्रबंधित करें।'
              : 'Manage teacher profiles, designations, and class/section/subject assignments.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="btn-secondary"
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{t.common.refresh}</span>
          </button>
          <button
            type="button"
            onClick={activeTab === 'teachers' ? openCreateTeacher : openCreateAssignment}
            disabled={activeTab === 'assignments' && !assignmentPrereqsReady}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>
              {activeTab === 'teachers'
                ? language === 'hi'
                  ? 'स्टाफ जोड़ें'
                  : 'Add Staff'
                : language === 'hi'
                  ? 'असाइनमेंट जोड़ें'
                  : 'Assign Teacher'}
            </span>
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Tabs */}
      <div className="school-card p-2">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('teachers');
              setSearchQuery('');
            }}
            className={cn(
              'flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all',
              activeTab === 'teachers'
                ? 'bg-navy-800 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900'
            )}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>{language === 'hi' ? 'शिक्षक व स्टाफ' : 'Faculty & Staff'}</span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-[11px] font-bold',
                activeTab === 'teachers' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              )}
            >
              {teachers.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('assignments');
              setSearchQuery('');
            }}
            className={cn(
              'flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all',
              activeTab === 'assignments'
                ? 'bg-navy-800 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900'
            )}
          >
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            <span>{language === 'hi' ? 'शिक्षक असाइनमेंट' : 'Teacher Assignments'}</span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-[11px] font-bold',
                activeTab === 'assignments'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-600'
              )}
            >
              {assignments.length}
            </span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.common.search}
            className="input-field pl-9"
          />
        </div>

        {activeTab === 'teachers' ? (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="input-field w-full sm:w-auto sm:min-w-[160px]"
          >
            <option value="all">{language === 'hi' ? 'सभी स्थितियाँ' : 'All Statuses'}</option>
            {TEACHER_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
              </option>
            ))}
          </select>
        ) : (
          <select
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            aria-label="Filter by teacher"
            className="input-field w-full sm:w-auto sm:min-w-[200px]"
          >
            <option value="all">{language === 'hi' ? 'सभी शिक्षक' : 'All Teachers'}</option>
            {teachers.map((tr) => (
              <option key={tr.id} value={tr.id}>
                {fullName(tr.first_name, tr.last_name)} ({tr.employee_code})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Table Card */}
      <div className="school-card overflow-hidden">
        {isLoading || isSchoolLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-navy-700" aria-hidden="true" />
            <p className="mt-2 text-sm">{t.common.loading}</p>
          </div>
        ) : activeTab === 'teachers' ? (
          filteredTeachers.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Users}
                title={language === 'hi' ? 'कोई स्टाफ रिकॉर्ड नहीं' : 'No faculty or staff found'}
                description={
                  teachers.length === 0
                    ? language === 'hi'
                      ? 'अपने पहले शिक्षक या स्टाफ सदस्य का रिकॉर्ड जोड़ें।'
                      : 'Add your first teacher or staff member to build the school directory.'
                    : language === 'hi'
                      ? 'खोज या फ़िल्टर बदलकर पुनः प्रयास करें।'
                      : 'Try adjusting your search query or status filter.'
                }
                action={
                  teachers.length === 0 ? (
                    <button type="button" onClick={openCreateTeacher} className="btn-primary">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{language === 'hi' ? 'स्टाफ जोड़ें' : 'Add Staff'}</span>
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                <thead className="bg-surface-muted/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'नाम' : 'Staff Member'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'कोड' : 'Emp Code'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'पद / विभाग' : 'Role / Dept'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'संपर्क' : 'Contact'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'पोर्टल लॉगिन' : 'Portal Login'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'नियुक्ति' : 'Joined'}</th>
                    <th className="px-5 py-3.5">{t.common.status}</th>
                    <th className="px-5 py-3.5 text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredTeachers.map((tr) => {
                    const displayName = fullName(tr.first_name, tr.last_name);
                    return (
                      <tr key={tr.id} className="transition-colors hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <Avatar
                              src={tr.photo_url}
                              name={displayName}
                              size="md"
                              toneClass="bg-navy-800 text-white"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-navy-900">{displayName}</p>
                              <p className="truncate text-xs text-slate-500">
                                {tr.qualification || tr.specialization || '—'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-semibold text-navy-700">
                          {tr.employee_code}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-navy-900">{tr.designation}</p>
                          <p className="text-xs text-slate-500">{tr.department ?? 'General'}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          {tr.phone && (
                            <p className="inline-flex items-center gap-1 text-xs text-slate-700">
                              <Phone className="h-3 w-3 text-slate-400" aria-hidden="true" />
                              <span>{tr.phone}</span>
                            </p>
                          )}
                          {tr.email && (
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                              <Mail className="h-3 w-3 text-slate-400" aria-hidden="true" />
                              <span className="truncate max-w-[180px]">{tr.email}</span>
                            </p>
                          )}
                          {!tr.phone && !tr.email && (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          {tr.profile_id ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{language === 'hi' ? 'लिंक सक्रिय' : 'Linked'}</span>
                            </span>
                          ) : isAdmin ? (
                            <button
                              type="button"
                              onClick={() => openCreateLogin(tr)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-accent-300 bg-accent-50 px-2.5 py-1.5 text-xs font-semibold text-navy-800 transition-colors hover:border-navy-700 hover:bg-navy-800 hover:text-white"
                            >
                              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{language === 'hi' ? 'लॉगिन बनाएं' : 'Create Login'}</span>
                            </button>
                          ) : (
                            <StatusBadge
                              label={language === 'hi' ? 'लॉगिन नहीं' : 'Not linked'}
                              tone="slate"
                            />
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                          {formatDateShort(tr.joining_date, language)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <StatusBadge
                            label={tr.status.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
                            tone={TEACHER_STATUS_TONE[tr.status]}
                          />
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditTeacher(tr)}
                              aria-label={`Edit ${displayName}`}
                              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-accent-50 hover:text-accent-700"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  type: 'teachers',
                                  id: tr.id,
                                  label: displayName,
                                })
                              }
                              aria-label={`Delete ${displayName}`}
                              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredAssignments.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ClipboardList}
              title={
                language === 'hi' ? 'कोई शिक्षक असाइनमेंट नहीं' : 'No teacher assignments yet'
              }
              description={
                assignmentPrereqsReady
                  ? language === 'hi'
                    ? 'शिक्षकों को कक्षा, सेक्शन और विषय से जोड़ें।'
                    : 'Assign teachers as class teachers or subject teachers for sections.'
                  : language === 'hi'
                    ? 'असाइनमेंट बनाने से पहले शिक्षक, सत्र, कक्षा और सेक्शन बनाएं।'
                    : 'Add teachers plus academic sessions, classes, and sections before assigning.'
              }
              action={
                assignmentPrereqsReady ? (
                  <button type="button" onClick={openCreateAssignment} className="btn-primary">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{language === 'hi' ? 'असाइनमेंट जोड़ें' : 'Assign Teacher'}</span>
                  </button>
                ) : (
                  <Link to="/app/academics" className="btn-secondary">
                    <span>{t.common.setupSchoolBtn}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
              <thead className="bg-surface-muted/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'शिक्षक' : 'Teacher'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'सत्र' : 'Session'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'कक्षा / सेक्शन' : 'Class / Section'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'विषय' : 'Subject'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'भूमिका' : 'Role'}</th>
                  <th className="px-5 py-3.5">{t.common.status}</th>
                  <th className="px-5 py-3.5 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredAssignments.map((row) => {
                  const tr = teacherMap.get(row.teacher_id);
                  const trName = tr ? fullName(tr.first_name, tr.last_name) : '—';
                  const cls = classMap.get(row.class_id);
                  const sec = sectionMap.get(row.section_id);
                  const sub = row.subject_id ? subjectMap.get(row.subject_id) : null;
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-navy-900">{trName}</p>
                        {tr && (
                          <p className="font-mono text-[11px] text-slate-500">
                            {tr.employee_code}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                        {sessionMap.get(row.academic_session_id)?.name ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-medium text-navy-900">
                        {cls?.name ?? '—'}
                        {sec ? ` - ${sec.name}` : ''}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-slate-700">
                        {sub ? `${sub.name} (${sub.code})` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <StatusBadge
                          label={row.is_class_teacher ? 'Class Teacher' : 'Subject Teacher'}
                          tone={row.is_class_teacher ? 'navy' : 'sky'}
                        />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <StatusBadge
                          label={row.is_active ? t.common.active : t.common.inactive}
                          tone={row.is_active ? 'emerald' : 'slate'}
                        />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditAssignment(row)}
                            aria-label={`Edit assignment for ${trName}`}
                            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-accent-50 hover:text-accent-700"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                type: 'assignments',
                                id: row.id,
                                label: `${trName} → ${cls?.name ?? ''}-${sec?.name ?? ''}`,
                              })
                            }
                            aria-label={`Delete assignment for ${trName}`}
                            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ---------- TEACHER MODAL ---------- */}
      <Modal
        open={teacherModalOpen}
        onClose={() => setTeacherModalOpen(false)}
        title={editingTeacher ? 'Edit Staff Member' : 'Add Faculty / Staff Member'}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTeacherModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button type="submit" form="teacher-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="teacher-form" onSubmit={handleSaveTeacher} className="space-y-5">
          {/* Staff Profile Photo */}
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-100 bg-surface-muted/60 p-4 sm:flex-row sm:items-center sm:gap-5">
            <AvatarUpload
              value={teacherForm.photo_url}
              name={fullName(teacherForm.first_name, teacherForm.last_name) || 'Teacher'}
              folderPath={`teachers/${editingTeacher?.id ?? 'new'}`}
              onUploaded={(url) => setTeacherForm((p) => ({ ...p, photo_url: url }))}
              onRemove={() => setTeacherForm((p) => ({ ...p, photo_url: '' }))}
              size="lg"
              toneClass="bg-navy-800 text-white"
            />
            <div className="text-center sm:text-left">
              <p className="text-sm font-bold text-navy-900">
                {language === 'hi' ? 'शिक्षक / स्टाफ फ़ोटो' : 'Faculty / Staff Photo'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {language === 'hi'
                  ? 'यह फ़ोटो स्टाफ सूची, समय-सारणी और शिक्षक प्रोफ़ाइल में दिखाई देगी।'
                  : 'Shown across the staff directory, timetables, and teacher portal.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Employee Code *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. EMP-001"
                value={teacherForm.employee_code}
                onChange={(e) => setTeacherForm((p) => ({ ...p, employee_code: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                First Name *
              </label>
              <input
                type="text"
                required
                value={teacherForm.first_name}
                onChange={(e) => setTeacherForm((p) => ({ ...p, first_name: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Last Name
              </label>
              <input
                type="text"
                value={teacherForm.last_name}
                onChange={(e) => setTeacherForm((p) => ({ ...p, last_name: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">Status</label>
              <select
                value={teacherForm.status}
                onChange={(e) =>
                  setTeacherForm((p) => ({ ...p, status: e.target.value as TeacherStatus }))
                }
                className="input-field"
              >
                {TEACHER_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Designation *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Senior Teacher, HOD"
                value={teacherForm.designation}
                onChange={(e) => setTeacherForm((p) => ({ ...p, designation: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Department
              </label>
              <input
                type="text"
                placeholder="e.g. Mathematics, Science"
                value={teacherForm.department}
                onChange={(e) => setTeacherForm((p) => ({ ...p, department: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Joining Date
              </label>
              <input
                type="date"
                value={teacherForm.joining_date}
                onChange={(e) => setTeacherForm((p) => ({ ...p, joining_date: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Qualification
              </label>
              <input
                type="text"
                placeholder="e.g. M.Sc., B.Ed."
                value={teacherForm.qualification}
                onChange={(e) => setTeacherForm((p) => ({ ...p, qualification: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Specialization
              </label>
              <input
                type="text"
                placeholder="e.g. Physics"
                value={teacherForm.specialization}
                onChange={(e) => setTeacherForm((p) => ({ ...p, specialization: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Experience (Years)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={teacherForm.experience_years}
                onChange={(e) =>
                  setTeacherForm((p) => ({ ...p, experience_years: e.target.value }))
                }
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">Email</label>
              <input
                type="email"
                value={teacherForm.email}
                onChange={(e) => setTeacherForm((p) => ({ ...p, email: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">Phone</label>
              <input
                type="tel"
                value={teacherForm.phone}
                onChange={(e) => setTeacherForm((p) => ({ ...p, phone: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Alternate Phone
              </label>
              <input
                type="tel"
                value={teacherForm.alternate_phone}
                onChange={(e) => setTeacherForm((p) => ({ ...p, alternate_phone: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">Gender</label>
              <select
                value={teacherForm.gender}
                onChange={(e) =>
                  setTeacherForm((p) => ({ ...p, gender: e.target.value as '' | GenderType }))
                }
                className="input-field"
              >
                <option value="">Select</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Date of Birth
              </label>
              <input
                type="date"
                value={teacherForm.date_of_birth}
                onChange={(e) => setTeacherForm((p) => ({ ...p, date_of_birth: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Blood Group
              </label>
              <input
                type="text"
                placeholder="e.g. A+"
                value={teacherForm.blood_group}
                onChange={(e) => setTeacherForm((p) => ({ ...p, blood_group: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">Address</label>
              <input
                type="text"
                value={teacherForm.address}
                onChange={(e) => setTeacherForm((p) => ({ ...p, address: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Emergency Contact Name
              </label>
              <input
                type="text"
                value={teacherForm.emergency_contact_name}
                onChange={(e) =>
                  setTeacherForm((p) => ({ ...p, emergency_contact_name: e.target.value }))
                }
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Emergency Contact Phone
              </label>
              <input
                type="tel"
                value={teacherForm.emergency_contact_phone}
                onChange={(e) =>
                  setTeacherForm((p) => ({ ...p, emergency_contact_phone: e.target.value }))
                }
                className="input-field"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* ---------- ASSIGNMENT MODAL ---------- */}
      <Modal
        open={assignmentModalOpen}
        onClose={() => setAssignmentModalOpen(false)}
        title={editingAssignment ? 'Edit Teacher Assignment' : 'Assign Teacher'}
        subtitle="Map a teacher to a class section as a subject teacher and/or class teacher."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignmentModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="assignment-form"
              disabled={isSaving}
              className="btn-primary"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="assignment-form" onSubmit={handleSaveAssignment} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-800">
              Academic Session *
            </label>
            <select
              required
              value={assignmentForm.academic_session_id}
              onChange={(e) => {
                const nextSession = e.target.value;
                const nextClass =
                  classes.find((c) => c.academic_session_id === nextSession)?.id ?? '';
                const nextSection =
                  sections.find((sec) => sec.class_id === nextClass)?.id ?? '';
                setAssignmentForm((p) => ({
                  ...p,
                  academic_session_id: nextSession,
                  class_id: nextClass,
                  section_id: nextSection,
                }));
              }}
              className="input-field"
            >
              <option value="">Select session</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.is_active ? ' (Active)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-800">Teacher *</label>
            <select
              required
              value={assignmentForm.teacher_id}
              onChange={(e) => setAssignmentForm((p) => ({ ...p, teacher_id: e.target.value }))}
              className="input-field"
            >
              <option value="">Select teacher</option>
              {teachers.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {fullName(tr.first_name, tr.last_name)} ({tr.employee_code})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">Class *</label>
              <select
                required
                value={assignmentForm.class_id}
                onChange={(e) => {
                  const nextClass = e.target.value;
                  const nextSection =
                    sections.find((sec) => sec.class_id === nextClass)?.id ?? '';
                  setAssignmentForm((p) => ({
                    ...p,
                    class_id: nextClass,
                    section_id: nextSection,
                    subject_id: '',
                  }));
                }}
                className="input-field"
              >
                <option value="">Select class</option>
                {assignmentClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Section *
              </label>
              <select
                required
                value={assignmentForm.section_id}
                onChange={(e) => setAssignmentForm((p) => ({ ...p, section_id: e.target.value }))}
                className="input-field"
              >
                <option value="">Select section</option>
                {assignmentSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-800">
              Subject (leave blank for Class Teacher only)
            </label>
            <select
              value={assignmentForm.subject_id}
              onChange={(e) => setAssignmentForm((p) => ({ ...p, subject_id: e.target.value }))}
              className="input-field"
            >
              <option value="">— No Subject (Class Teacher) —</option>
              {assignmentSubjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name} ({sub.code})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-2.5 text-sm font-medium text-navy-800">
              <input
                type="checkbox"
                checked={assignmentForm.is_class_teacher}
                onChange={(e) =>
                  setAssignmentForm((p) => ({ ...p, is_class_teacher: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
              />
              <span>Assign as Class Teacher</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-medium text-navy-800">
              <input
                type="checkbox"
                checked={assignmentForm.is_active}
                onChange={(e) =>
                  setAssignmentForm((p) => ({ ...p, is_active: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
              />
              <span>Active Assignment</span>
            </label>
          </div>
        </form>
      </Modal>

      {/* ---------- CREATE LOGIN MODAL ---------- */}
      <CreateLoginModal
        open={Boolean(loginTarget)}
        target={loginTarget}
        onClose={() => setLoginTarget(null)}
        onProvisioned={(result) => void handleLoginProvisioned(result)}
      />

      {/* ---------- DELETE CONFIRM ---------- */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={language === 'hi' ? 'रिकॉर्ड हटाएं?' : 'Delete record?'}
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.label}"? This action cannot be undone.`
            : ''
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
