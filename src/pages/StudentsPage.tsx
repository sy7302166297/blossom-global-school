import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Bus,
  CheckCircle2,
  Eye,
  GraduationCap,
  KeyRound,
  Loader2,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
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
import { emptyToNull, formatCurrencyINR, formatDateShort, formatDbError, fullName } from '@/lib/dbErrors';
import {
  buildSchoolEmailFromId,
  extractEdgeFunctionError,
  getStudentAutoLoginPassword,
  isValidEmailAddress,
} from '@/lib/schoolAuth';
import { getSupabaseClient } from '@/lib/supabase';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type {
  AcademicSessionRow,
  ClassRow,
  FeeStructureRow,
  GenderType,
  SectionRow,
  StudentRow,
  StudentStatus,
} from '@/types/database';

const STATUS_OPTIONS: StudentStatus[] = [
  'active',
  'promoted',
  'transferred',
  'graduated',
  'withdrawn',
  'inactive',
];

const STATUS_TONE: Record<StudentStatus, 'emerald' | 'sky' | 'amber' | 'navy' | 'rose' | 'slate'> = {
  active: 'emerald',
  promoted: 'sky',
  transferred: 'amber',
  graduated: 'navy',
  withdrawn: 'rose',
  inactive: 'slate',
};

const EMPTY_FORM = {
  academic_session_id: '',
  class_id: '',
  section_id: '',
  admission_number: '',
  roll_number: '',
  first_name: '',
  last_name: '',
  gender: '' as '' | GenderType,
  date_of_birth: '',
  blood_group: '',
  email: '',
  phone: '',
  admission_date: new Date().toISOString().slice(0, 10),
  previous_school: '',
  address_line1: '',
  address_line2: '',
  city: '',
  state: '',
  postal_code: '',
  medical_notes: '',
  // Parent / Guardian fields stored directly inside student record
  father_name: '',
  father_phone: '',
  mother_name: '',
  mother_phone: '',
  guardian_name: '',
  guardian_phone: '',
  guardian_relation: '',
  guardian_email: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  uses_transport: false,
  transport_route: '',
  transport_fee_structure_id: '',
  photo_url: '',
  status: 'active' as StudentStatus,
};

export function StudentsPage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const { schoolId, isLoading: isSchoolLoading } = useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [transportStructures, setTransportStructures] = useState<FeeStructureRow[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRow | null>(null);
  const [viewingStudent, setViewingStudent] = useState<StudentRow | null>(null);
  const [loginTarget, setLoginTarget] = useState<LoginProvisionTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const openCreateLogin = (st: StudentRow) => {
    if (!schoolId) return;
    setLoginTarget({
      role: 'student',
      recordId: st.id,
      schoolId,
      code: st.admission_number,
      fullName: fullName(st.first_name, st.last_name),
      dateOfBirth: st.date_of_birth,
      phoneCandidates: [
        st.phone,
        st.father_phone,
        st.mother_phone,
        st.guardian_phone,
        st.emergency_contact_phone,
      ],
      existingEmail: st.email || st.guardian_email,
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
    setViewingStudent((prev) =>
      prev && prev.id === result.record_id ? { ...prev, profile_id: result.user_id } : prev
    );
  };

  const loadData = useCallback(async () => {
    if (!schoolId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [studentsRes, sessionsRes, classesRes, sectionsRes, transportRes] = await Promise.all([
        supabase
          .from('students')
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
          .from('fee_structures')
          .select('*')
          .eq('school_id', schoolId)
          .eq('fee_type', 'transport')
          .eq('is_active', true)
          .order('name', { ascending: true }),
      ]);

      const err =
        studentsRes.error || sessionsRes.error || classesRes.error || sectionsRes.error;
      if (err) {
        setFeedback({ type: 'error', message: formatDbError(err) });
      }

      setStudents(studentsRes.data ?? []);
      setSessions(sessionsRes.data ?? []);
      setClasses(classesRes.data ?? []);
      setSections(sectionsRes.data ?? []);
      setTransportStructures(transportRes.error ? [] : (transportRes.data ?? []));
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

  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((sec) => [sec.id, sec])), [sections]);
  const activeSession = useMemo(() => sessions.find((s) => s.is_active) ?? sessions[0] ?? null, [sessions]);

  const filterSections = useMemo(() => {
    if (classFilter === 'all') return sections;
    return sections.filter((sec) => sec.class_id === classFilter);
  }, [classFilter, sections]);

  const formClasses = useMemo(() => {
    if (!form.academic_session_id) return classes;
    return classes.filter((c) => c.academic_session_id === form.academic_session_id);
  }, [classes, form.academic_session_id]);

  const formSections = useMemo(() => {
    if (!form.class_id) return [];
    return sections.filter((sec) => sec.class_id === form.class_id);
  }, [form.class_id, sections]);

  const transportStructureMap = useMemo(
    () => new Map(transportStructures.map((fs) => [fs.id, fs])),
    [transportStructures]
  );

  // Prioritize routes defined for the selected class, then show other active transport routes
  const formTransportOptions = useMemo(() => {
    const classRoutes = transportStructures.filter(
      (fs) => !form.class_id || fs.class_id === form.class_id
    );
    const otherRoutes = transportStructures.filter(
      (fs) => Boolean(form.class_id) && fs.class_id !== form.class_id
    );
    return { classRoutes, otherRoutes };
  }, [form.class_id, transportStructures]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((st) => {
      if (classFilter !== 'all' && st.class_id !== classFilter) return false;
      if (sectionFilter !== 'all' && st.section_id !== sectionFilter) return false;
      if (statusFilter !== 'all' && st.status !== statusFilter) return false;
      if (!q) return true;
      const name = fullName(st.first_name, st.last_name).toLowerCase();
      return (
        name.includes(q) ||
        st.admission_number.toLowerCase().includes(q) ||
        (st.roll_number?.toLowerCase().includes(q) ?? false) ||
        (st.father_name?.toLowerCase().includes(q) ?? false) ||
        (st.father_phone?.toLowerCase().includes(q) ?? false) ||
        (st.mother_name?.toLowerCase().includes(q) ?? false) ||
        (st.guardian_name?.toLowerCase().includes(q) ?? false) ||
        (st.guardian_phone?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [classFilter, searchQuery, sectionFilter, statusFilter, students]);

  const prerequisitesReady = sessions.length > 0 && classes.length > 0 && sections.length > 0;

  const openCreate = () => {
    const defaultSession = activeSession?.id ?? sessions[0]?.id ?? '';
    const defaultClass =
      classes.find((c) => c.academic_session_id === defaultSession)?.id ?? classes[0]?.id ?? '';
    const defaultSection = sections.find((sec) => sec.class_id === defaultClass)?.id ?? '';

    setEditingStudent(null);
    setForm({
      ...EMPTY_FORM,
      academic_session_id: defaultSession,
      class_id: defaultClass,
      section_id: defaultSection,
      admission_date: new Date().toISOString().slice(0, 10),
    });
    setModalOpen(true);
  };

  const openEdit = (st: StudentRow) => {
    setEditingStudent(st);
    setForm({
      academic_session_id: st.academic_session_id,
      class_id: st.class_id,
      section_id: st.section_id,
      admission_number: st.admission_number,
      roll_number: st.roll_number ?? '',
      first_name: st.first_name,
      last_name: st.last_name ?? '',
      gender: st.gender ?? '',
      date_of_birth: st.date_of_birth ?? '',
      blood_group: st.blood_group ?? '',
      email: st.email ?? '',
      phone: st.phone ?? '',
      admission_date: st.admission_date,
      previous_school: st.previous_school ?? '',
      address_line1: st.address_line1 ?? '',
      address_line2: st.address_line2 ?? '',
      city: st.city ?? '',
      state: st.state ?? '',
      postal_code: st.postal_code ?? '',
      medical_notes: st.medical_notes ?? '',
      father_name: st.father_name ?? '',
      father_phone: st.father_phone ?? '',
      mother_name: st.mother_name ?? '',
      mother_phone: st.mother_phone ?? '',
      guardian_name: st.guardian_name ?? '',
      guardian_phone: st.guardian_phone ?? '',
      guardian_relation: st.guardian_relation ?? '',
      guardian_email: st.guardian_email ?? '',
      emergency_contact_name: st.emergency_contact_name ?? '',
      emergency_contact_phone: st.emergency_contact_phone ?? '',
      uses_transport: Boolean(st.uses_transport),
      transport_route: st.transport_route ?? '',
      transport_fee_structure_id: st.transport_fee_structure_id ?? '',
      photo_url: st.photo_url ?? '',
      status: st.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId) return;
    if (
      !form.academic_session_id ||
      !form.class_id ||
      !form.section_id ||
      !form.admission_number.trim() ||
      !form.first_name.trim()
    ) {
      setFeedback({
        type: 'error',
        message: 'Session, class, section, admission number, and first name are required.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        academic_session_id: form.academic_session_id,
        class_id: form.class_id,
        section_id: form.section_id,
        admission_number: form.admission_number.trim().toUpperCase(),
        roll_number: emptyToNull(form.roll_number),
        first_name: form.first_name.trim(),
        last_name: emptyToNull(form.last_name),
        gender: form.gender ? form.gender : null,
        date_of_birth: emptyToNull(form.date_of_birth),
        blood_group: emptyToNull(form.blood_group),
        email: emptyToNull(form.email),
        phone: emptyToNull(form.phone),
        admission_date: form.admission_date || new Date().toISOString().slice(0, 10),
        previous_school: emptyToNull(form.previous_school),
        address_line1: emptyToNull(form.address_line1),
        address_line2: emptyToNull(form.address_line2),
        city: emptyToNull(form.city),
        state: emptyToNull(form.state),
        postal_code: emptyToNull(form.postal_code),
        medical_notes: emptyToNull(form.medical_notes),
        father_name: emptyToNull(form.father_name),
        father_phone: emptyToNull(form.father_phone),
        mother_name: emptyToNull(form.mother_name),
        mother_phone: emptyToNull(form.mother_phone),
        guardian_name: emptyToNull(form.guardian_name),
        guardian_phone: emptyToNull(form.guardian_phone),
        guardian_relation: emptyToNull(form.guardian_relation),
        guardian_email: emptyToNull(form.guardian_email),
        emergency_contact_name: emptyToNull(form.emergency_contact_name),
        emergency_contact_phone: emptyToNull(form.emergency_contact_phone),
        uses_transport: form.uses_transport,
        transport_route: form.uses_transport ? emptyToNull(form.transport_route) : null,
        transport_fee_structure_id: form.uses_transport
          ? emptyToNull(form.transport_fee_structure_id)
          : null,
        photo_url: emptyToNull(form.photo_url),
        status: form.status,
      };

      const isCreating = !editingStudent;
      let targetStudentId = '';
      let needsLoginProvision = false;

      if (editingStudent) {
        const { error } = await supabase
          .from('students')
          .update(payload)
          .eq('id', editingStudent.id);
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        if (editingStudent.profile_id && editingStudent.photo_url !== payload.photo_url) {
          await supabase
            .from('profiles')
            .update({ avatar_url: payload.photo_url })
            .eq('id', editingStudent.profile_id);
        }
        targetStudentId = editingStudent.id;
        needsLoginProvision = !editingStudent.profile_id;
      } else {
        const { data: insertedStudent, error } = await supabase
          .from('students')
          .insert({
            school_id: schoolId,
            profile_id: null,
            ...payload,
          })
          .select('id, profile_id')
          .single();
        if (error || !insertedStudent) {
          setFeedback({
            type: 'error',
            message: formatDbError(error ?? 'Failed to retrieve newly created student record.'),
          });
          return;
        }
        targetStudentId = insertedStudent.id;
        needsLoginProvision = !insertedStudent.profile_id;
      }

      // Auto-provision portal login in the background when unlinked
      if (needsLoginProvision && isAdmin) {
        const admCode = payload.admission_number;
        const loginEmail = buildSchoolEmailFromId(admCode);
        const defaultPassword = getStudentAutoLoginPassword(
          payload.phone,
          payload.father_phone
        );
        const studentDisplayName = fullName(payload.first_name, payload.last_name);

        if (isValidEmailAddress(loginEmail) && defaultPassword) {
          const { data: provisioned, error: fnError } =
            await supabase.functions.invoke<ProvisionedLoginResult>(
              'create-school-user',
              {
                body: {
                  role: 'student',
                  record_id: targetStudentId,
                  email: loginEmail,
                  password: defaultPassword,
                  full_name: studentDisplayName,
                  phone: defaultPassword,
                  preferred_language: language,
                },
              }
            );

          if (fnError || !provisioned?.user_id) {
            const fnMessage = fnError
              ? await extractEdgeFunctionError(fnError, 'create-school-user')
              : 'Unexpected response from create-school-user.';
            setFeedback({
              type: 'warning',
              message:
                language === 'hi'
                  ? `छात्र ${isCreating ? 'जोड़ा गया' : 'अपडेट हुआ'}, लेकिन ऑटो-लॉगिन नहीं बन सका (${fnMessage})। कृपया पंक्ति पर "लॉगिन बनाएं" बटन से पुनः प्रयास करें।`
                  : `Student ${isCreating ? 'enrolled' : 'updated'}, but auto-login could not be created (${fnMessage}). Use the "Create Login" button on the row to retry.`,
            });
          } else {
            setFeedback({
              type: 'success',
              message:
                language === 'hi'
                  ? `छात्र सहेजा गया और लॉगिन तैयार है — ID: ${admCode} | पासवर्ड: ${defaultPassword}`
                  : `Student saved & login ready — ID: ${admCode} | Password: ${defaultPassword}`,
            });
          }
        } else {
          setFeedback({
            type: 'warning',
            message:
              language === 'hi'
                ? `छात्र ${isCreating ? 'जोड़ा गया' : 'अपडेट हुआ'}। ऑटो-लॉगिन के लिए मान्य 10-अंकीय मोबाइल नंबर (छात्र या पिता का फ़ोन) जोड़ें, या "लॉगिन बनाएं" का उपयोग करें।`
                : `Student ${isCreating ? 'enrolled' : 'updated'}. Add a valid 10-digit mobile number (student or father phone) to auto-create login, or use "Create Login".`,
          });
        }
      } else {
        setFeedback({
          type: 'success',
          message: isCreating
            ? 'Student enrolled successfully.'
            : 'Student record updated.',
        });
      }

      setModalOpen(false);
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
      const { error } = await supabase.from('students').delete().eq('id', deleteTarget.id);
      if (error) {
        setFeedback({ type: 'error', message: formatDbError(error) });
        return;
      }
      setFeedback({
        type: 'success',
        message: `Deleted student "${fullName(deleteTarget.first_name, deleteTarget.last_name)}".`,
      });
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
              label={`${students.length} ${language === 'hi' ? 'छात्र' : 'students'}`}
              tone="sky"
            />
            {!isAdmin && <StatusBadge label={t.common.readOnly} tone="slate" />}
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-navy-900">
            {language === 'hi' ? 'छात्र प्रबंधन (SIS)' : 'Student Directory'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {language === 'hi'
              ? 'माता-पिता / अभिभावक संपर्क विवरण छात्र प्रोफ़ाइल के भीतर ही सुरक्षित हैं।'
              : 'Parent/guardian contact details are stored directly inside each student record.'}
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
          {isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              disabled={!prerequisitesReady}
              className="btn-primary"
              title={
                prerequisitesReady
                  ? undefined
                  : 'Create an academic session, class, and section first.'
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{language === 'hi' ? 'छात्र जोड़ें' : 'Add Student'}</span>
            </button>
          )}
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Setup notice when session/class/section missing */}
      {isAdmin && !isLoading && !prerequisitesReady && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-900 sm:flex-row sm:items-center">
          <p className="font-medium">
            {language === 'hi'
              ? 'छात्र जोड़ने से पहले स्कूल सेटअप में कम से कम एक सत्र, कक्षा और सेक्शन बनाएं।'
              : 'Before enrolling students, please create at least one academic session, class, and section in School Setup.'}
          </p>
          <Link
            to="/app/academics"
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
          >
            <span>{t.common.setupSchoolBtn}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              language === 'hi'
                ? 'नाम, प्रवेश नं., अभिभावक खोजें...'
                : 'Search name, adm no., parent...'
            }
            className="input-field pl-9"
          />
        </div>

        <select
          value={classFilter}
          onChange={(e) => {
            setClassFilter(e.target.value);
            setSectionFilter('all');
          }}
          aria-label="Filter by class"
          className="input-field"
        >
          <option value="all">{language === 'hi' ? 'सभी कक्षाएं' : 'All Classes'}</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={sectionFilter}
          onChange={(e) => setSectionFilter(e.target.value)}
          aria-label="Filter by section"
          className="input-field"
        >
          <option value="all">{language === 'hi' ? 'सभी सेक्शन' : 'All Sections'}</option>
          {filterSections.map((sec) => (
            <option key={sec.id} value={sec.id}>
              {classMap.get(sec.class_id)?.name ?? ''} - {sec.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="input-field"
        >
          <option value="all">{language === 'hi' ? 'सभी स्थितियाँ' : 'All Statuses'}</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st} className="capitalize">
              {st.charAt(0).toUpperCase() + st.slice(1)}
            </option>
          ))}
        </select>
      </div>

      {/* Students Table */}
      <div className="school-card overflow-hidden">
        {isLoading || isSchoolLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-navy-700" aria-hidden="true" />
            <p className="mt-2 text-sm">{t.common.loading}</p>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={GraduationCap}
              title={language === 'hi' ? 'कोई छात्र रिकॉर्ड नहीं' : 'No students found'}
              description={
                students.length === 0
                  ? language === 'hi'
                    ? 'अभिभावक विवरण सहित अपना पहला छात्र रिकॉर्ड जोड़ें।'
                    : 'Enroll your first student along with parent/guardian contact details.'
                  : language === 'hi'
                    ? 'खोज या फ़िल्टर बदलकर पुनः प्रयास करें।'
                    : 'Try adjusting your search query or filters.'
              }
              action={
                isAdmin && prerequisitesReady && students.length === 0 ? (
                  <button type="button" onClick={openCreate} className="btn-primary">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{language === 'hi' ? 'छात्र जोड़ें' : 'Add Student'}</span>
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
                  <th className="px-5 py-3.5">{language === 'hi' ? 'छात्र' : 'Student'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'प्रवेश / रोल' : 'Adm / Roll'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'कक्षा व सेक्शन' : 'Class / Section'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'अभिभावक संपर्क' : 'Parent / Guardian'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'पोर्टल लॉगिन' : 'Portal Login'}</th>
                  <th className="px-5 py-3.5">{t.common.status}</th>
                  <th className="px-5 py-3.5 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredStudents.map((st) => {
                  const displayName = fullName(st.first_name, st.last_name);
                  const clsName = classMap.get(st.class_id)?.name ?? '—';
                  const secName = sectionMap.get(st.section_id)?.name ?? '';
                  const parentName = st.father_name || st.mother_name || st.guardian_name || '—';
                  const parentPhone =
                    st.father_phone || st.mother_phone || st.guardian_phone || st.emergency_contact_phone;

                  return (
                    <tr key={st.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <Avatar
                            src={st.photo_url}
                            name={displayName}
                            size="md"
                            toneClass="bg-accent-100 text-navy-800"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-navy-900">{displayName}</p>
                            <p className="truncate text-xs text-slate-500">
                              {st.gender ? `${st.gender.charAt(0).toUpperCase()}${st.gender.slice(1)}` : '—'}
                              {st.date_of_birth ? ` • ${formatDateShort(st.date_of_birth, language)}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <p className="font-mono text-xs font-semibold text-navy-800">
                          {st.admission_number}
                        </p>
                        <p className="text-xs text-slate-500">
                          {st.roll_number ? `Roll: ${st.roll_number}` : 'No roll'}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <p className="font-medium text-navy-900">
                          {clsName}
                          {secName ? ` - ${secName}` : ''}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-slate-500">
                            {sessionMap.get(st.academic_session_id)?.name ?? '—'}
                          </span>
                          {st.uses_transport && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                              <Bus className="h-2.5 w-2.5" aria-hidden="true" />
                              {st.transport_route || (language === 'hi' ? 'बस' : 'Bus')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-800">{parentName}</p>
                        {parentPhone ? (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500">
                            <Phone className="h-3 w-3" aria-hidden="true" />
                            <span>{parentPhone}</span>
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400">No phone</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        {st.profile_id ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{language === 'hi' ? 'लिंक सक्रिय' : 'Linked'}</span>
                          </span>
                        ) : isAdmin ? (
                          <button
                            type="button"
                            onClick={() => openCreateLogin(st)}
                            title={
                              language === 'hi'
                                ? 'वैकल्पिक: लॉगिन बनाएं या पुनः प्रयास करें'
                                : 'Fallback: create or retry portal login'
                            }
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
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <StatusBadge
                          label={st.status.charAt(0).toUpperCase() + st.status.slice(1)}
                          tone={STATUS_TONE[st.status]}
                        />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingStudent(st)}
                            aria-label={`View ${displayName}`}
                            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-navy-800"
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(st)}
                                aria-label={`Edit ${displayName}`}
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-accent-50 hover:text-accent-700"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(st)}
                                aria-label={`Delete ${displayName}`}
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </>
                          )}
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

      {/* ---------- CREATE / EDIT STUDENT MODAL ---------- */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingStudent
            ? `Edit Student — ${fullName(editingStudent.first_name, editingStudent.last_name)}`
            : 'Enroll New Student'
        }
        subtitle="Parent/guardian contact info is saved directly in this student record."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button type="submit" form="student-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="student-form" onSubmit={handleSave} className="space-y-6">
          {/* Student Profile Photo */}
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-100 bg-surface-muted/60 p-4 sm:flex-row sm:items-center sm:gap-5">
            <AvatarUpload
              value={form.photo_url}
              name={fullName(form.first_name, form.last_name) || 'Student'}
              folderPath={`students/${editingStudent?.id ?? 'new'}`}
              onUploaded={(url) => setForm((p) => ({ ...p, photo_url: url }))}
              onRemove={() => setForm((p) => ({ ...p, photo_url: '' }))}
              size="lg"
              toneClass="bg-accent-100 text-navy-800"
            />
            <div className="text-center sm:text-left">
              <p className="text-sm font-bold text-navy-900">
                {language === 'hi' ? 'छात्र प्रोफ़ाइल फ़ोटो' : 'Student Profile Photo'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {language === 'hi'
                  ? 'यह फ़ोटो छात्र सूची, प्रोफ़ाइल और डैशबोर्ड पर दिखाई देगी।'
                  : 'Shown across the student directory, profile card, and student portal.'}
              </p>
            </div>
          </div>

          {/* Academic Placement */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-bold uppercase tracking-wider text-navy-700">
              Academic Placement
            </legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Academic Session *
                </label>
                <select
                  required
                  value={form.academic_session_id}
                  onChange={(e) => {
                    const nextSession = e.target.value;
                    const nextClass =
                      classes.find((c) => c.academic_session_id === nextSession)?.id ?? '';
                    const nextSection =
                      sections.find((sec) => sec.class_id === nextClass)?.id ?? '';
                    setForm((p) => ({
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
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Class *
                </label>
                <select
                  required
                  value={form.class_id}
                  onChange={(e) => {
                    const nextClass = e.target.value;
                    const nextSection =
                      sections.find((sec) => sec.class_id === nextClass)?.id ?? '';
                    setForm((p) => ({ ...p, class_id: nextClass, section_id: nextSection }));
                  }}
                  className="input-field"
                >
                  <option value="">Select class</option>
                  {formClasses.map((c) => (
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
                  value={form.section_id}
                  onChange={(e) => setForm((p) => ({ ...p, section_id: e.target.value }))}
                  className="input-field"
                >
                  <option value="">Select section</option>
                  {formSections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Admission No. *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. ADM-2026-001"
                  value={form.admission_number}
                  onChange={(e) => setForm((p) => ({ ...p, admission_number: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Roll Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. 01"
                  value={form.roll_number}
                  onChange={(e) => setForm((p) => ({ ...p, roll_number: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Admission Date
                </label>
                <input
                  type="date"
                  value={form.admission_date}
                  onChange={(e) => setForm((p) => ({ ...p, admission_date: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value as StudentStatus }))
                  }
                  className="input-field"
                >
                  {STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st.charAt(0).toUpperCase() + st.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          {/* Student Details */}
          <fieldset className="space-y-4 border-t border-slate-100 pt-5">
            <legend className="text-xs font-bold uppercase tracking-wider text-navy-700">
              Student Information
            </legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  First Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.first_name}
                  onChange={(e) => setForm((p) => ({ ...p, first_name: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Last Name
                </label>
                <input
                  type="text"
                  value={form.last_name}
                  onChange={(e) => setForm((p) => ({ ...p, last_name: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">Gender</label>
                <select
                  value={form.gender}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, gender: e.target.value as '' | GenderType }))
                  }
                  className="input-field"
                >
                  <option value="">Select</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={form.date_of_birth}
                  onChange={(e) => setForm((p) => ({ ...p, date_of_birth: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Blood Group
                </label>
                <input
                  type="text"
                  placeholder="e.g. O+"
                  value={form.blood_group}
                  onChange={(e) => setForm((p) => ({ ...p, blood_group: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">Phone</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  className="input-field"
                />
              </div>
            </div>
          </fieldset>

          {/* Parent / Guardian Details (stored directly on students table) */}
          <fieldset className="space-y-4 rounded-2xl border border-accent-200/70 bg-accent-50/40 p-4">
            <legend className="px-1 text-xs font-bold uppercase tracking-wider text-navy-800">
              Parent / Guardian Contact Details (Record Only — No Separate Login)
            </legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Father&apos;s Name
                </label>
                <input
                  type="text"
                  value={form.father_name}
                  onChange={(e) => setForm((p) => ({ ...p, father_name: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Father&apos;s Phone
                </label>
                <input
                  type="tel"
                  value={form.father_phone}
                  onChange={(e) => setForm((p) => ({ ...p, father_phone: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Mother&apos;s Name
                </label>
                <input
                  type="text"
                  value={form.mother_name}
                  onChange={(e) => setForm((p) => ({ ...p, mother_name: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Mother&apos;s Phone
                </label>
                <input
                  type="tel"
                  value={form.mother_phone}
                  onChange={(e) => setForm((p) => ({ ...p, mother_phone: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Guardian Name (if different)
                </label>
                <input
                  type="text"
                  value={form.guardian_name}
                  onChange={(e) => setForm((p) => ({ ...p, guardian_name: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Guardian Phone
                </label>
                <input
                  type="tel"
                  value={form.guardian_phone}
                  onChange={(e) => setForm((p) => ({ ...p, guardian_phone: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Guardian Relation
                </label>
                <input
                  type="text"
                  placeholder="e.g. Uncle, Grandfather"
                  value={form.guardian_relation}
                  onChange={(e) => setForm((p) => ({ ...p, guardian_relation: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Guardian Email
                </label>
                <input
                  type="email"
                  value={form.guardian_email}
                  onChange={(e) => setForm((p) => ({ ...p, guardian_email: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Emergency Contact Name
                </label>
                <input
                  type="text"
                  value={form.emergency_contact_name}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, emergency_contact_name: e.target.value }))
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
                  value={form.emergency_contact_phone}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, emergency_contact_phone: e.target.value }))
                  }
                  className="input-field"
                />
              </div>
            </div>
          </fieldset>

          {/* Address & Notes */}
          <fieldset className="space-y-4 border-t border-slate-100 pt-5">
            <legend className="text-xs font-bold uppercase tracking-wider text-navy-700">
              Address & Additional Info
            </legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Address Line 1
                </label>
                <input
                  type="text"
                  value={form.address_line1}
                  onChange={(e) => setForm((p) => ({ ...p, address_line1: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Address Line 2
                </label>
                <input
                  type="text"
                  value={form.address_line2}
                  onChange={(e) => setForm((p) => ({ ...p, address_line2: e.target.value }))}
                  className="input-field"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">City</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">State</label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Postal Code
                </label>
                <input
                  type="text"
                  value={form.postal_code}
                  onChange={(e) => setForm((p) => ({ ...p, postal_code: e.target.value }))}
                  className="input-field"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Previous School
                </label>
                <input
                  type="text"
                  value={form.previous_school}
                  onChange={(e) => setForm((p) => ({ ...p, previous_school: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                  Medical Notes
                </label>
                <input
                  type="text"
                  value={form.medical_notes}
                  onChange={(e) => setForm((p) => ({ ...p, medical_notes: e.target.value }))}
                  className="input-field"
                  placeholder="Allergies, conditions, etc."
                />
              </div>
            </div>

            {/* School Bus / Transport Opt-In */}
            <div className="space-y-3 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={form.uses_transport}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        uses_transport: e.target.checked,
                        transport_route: e.target.checked ? p.transport_route : '',
                        transport_fee_structure_id: e.target.checked
                          ? p.transport_fee_structure_id
                          : '',
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                  />
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
                      <Bus className="h-4 w-4 text-amber-600" aria-hidden="true" />
                      <span>
                        {language === 'hi'
                          ? 'स्कूल बस / परिवहन सेवा का उपयोग करता है'
                          : 'Uses School Bus / Transport'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {language === 'hi'
                        ? 'सक्षम होने पर चुने गए रूट का बस शुल्क हर महीने स्वतः जुड़ जाएगा।'
                        : 'When enabled, the exact Bus Fee for the selected route is auto-added during fee generation & collection.'}
                    </p>
                  </div>
                </label>
              </div>

              {form.uses_transport && (
                <div className="grid gap-3 border-t border-amber-200/60 pt-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-navy-800">
                      {language === 'hi'
                        ? 'परिवहन / बस रूट चुनें'
                        : 'Transport / Bus Route (from Fee Structures)'}
                    </label>
                    <select
                      value={form.transport_fee_structure_id}
                      onChange={(e) => {
                        const selectedId = e.target.value;
                        const matched = transportStructures.find((fs) => fs.id === selectedId);
                        setForm((p) => ({
                          ...p,
                          transport_fee_structure_id: selectedId,
                          transport_route: matched
                            ? matched.route_label || matched.name
                            : p.transport_route,
                        }));
                      }}
                      className="input-field bg-white py-2 text-xs"
                    >
                      <option value="">
                        {transportStructures.length > 0
                          ? language === 'hi'
                            ? 'बस रूट चुनें...'
                            : 'Select a Bus Fee route...'
                          : language === 'hi'
                            ? 'कोई बस शुल्क संरचना नहीं मिली'
                            : 'No Bus Fee structures yet'}
                      </option>
                      {formTransportOptions.classRoutes.length > 0 && (
                        <optgroup
                          label={
                            language === 'hi' ? 'इस कक्षा के रूट' : 'Routes for Selected Class'
                          }
                        >
                          {formTransportOptions.classRoutes.map((fs) => (
                            <option key={fs.id} value={fs.id}>
                              {fs.route_label ? `${fs.route_label} — ` : ''}
                              {fs.name} ({formatCurrencyINR(Number(fs.amount))}/{fs.frequency})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {formTransportOptions.otherRoutes.length > 0 && (
                        <optgroup
                          label={language === 'hi' ? 'अन्य रूट' : 'Other Active Bus Routes'}
                        >
                          {formTransportOptions.otherRoutes.map((fs) => (
                            <option key={fs.id} value={fs.id}>
                              [{classMap.get(fs.class_id)?.name ?? ''}] {fs.route_label || fs.name}{' '}
                              ({formatCurrencyINR(Number(fs.amount))}/{fs.frequency})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    {transportStructures.length === 0 && (
                      <p className="mt-1 text-[11px] text-amber-800">
                        {language === 'hi'
                          ? 'रूट जोड़ने के लिए शुल्क व बिलिंग → शुल्क संरचना में जाएं।'
                          : 'Create Transport / Bus Fee structures in Fees & Billing to populate routes.'}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-navy-800">
                      {language === 'hi'
                        ? 'रूट / स्टॉप नाम (वैकल्पिक)'
                        : 'Route / Stop Label'}
                    </label>
                    <input
                      type="text"
                      value={form.transport_route}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, transport_route: e.target.value }))
                      }
                      placeholder={
                        language === 'hi'
                          ? 'उदा. Route A - Main Chowk'
                          : 'e.g., Route A — Main Chowk'
                      }
                      className="input-field bg-white py-2 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          </fieldset>
        </form>
      </Modal>

      {/* ---------- VIEW STUDENT PROFILE MODAL ---------- */}
      <Modal
        open={Boolean(viewingStudent)}
        onClose={() => setViewingStudent(null)}
        title={
          viewingStudent
            ? fullName(viewingStudent.first_name, viewingStudent.last_name)
            : 'Student Details'
        }
        subtitle={
          viewingStudent
            ? `Admission No: ${viewingStudent.admission_number} • ${classMap.get(viewingStudent.class_id)?.name ?? ''} - ${sectionMap.get(viewingStudent.section_id)?.name ?? ''}`
            : undefined
        }
        size="lg"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <div>
              {viewingStudent && !viewingStudent.profile_id && isAdmin ? (
                <button
                  type="button"
                  onClick={() => openCreateLogin(viewingStudent)}
                  title={
                    language === 'hi'
                      ? 'वैकल्पिक: लॉगिन बनाएं या पुनः प्रयास करें'
                      : 'Fallback: create or retry portal login'
                  }
                  className="btn-primary"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>{language === 'hi' ? 'लॉगिन बनाएं' : 'Create Login'}</span>
                </button>
              ) : viewingStudent?.profile_id ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{language === 'hi' ? 'पोर्टल लॉगिन सक्रिय' : 'Portal Login Linked'}</span>
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setViewingStudent(null)}
              className="btn-secondary"
            >
              {t.common.close}
            </button>
          </div>
        }
      >
        {viewingStudent && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center gap-4 rounded-xl border border-slate-100 bg-white p-3.5">
              <Avatar
                src={viewingStudent.photo_url}
                name={fullName(viewingStudent.first_name, viewingStudent.last_name)}
                size="lg"
                toneClass="bg-accent-100 text-navy-800"
                className="ring-2 ring-slate-100"
              />
              <div>
                <p className="font-display text-base font-bold text-navy-900">
                  {fullName(viewingStudent.first_name, viewingStudent.last_name)}
                </p>
                <p className="font-mono text-xs text-slate-500">
                  {viewingStudent.admission_number}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 rounded-xl bg-surface-muted p-4 sm:grid-cols-3">
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Session</p>
                <p className="mt-0.5 font-semibold text-navy-900">
                  {sessionMap.get(viewingStudent.academic_session_id)?.name ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Roll Number</p>
                <p className="mt-0.5 font-semibold text-navy-900">
                  {viewingStudent.roll_number ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Status</p>
                <div className="mt-0.5">
                  <StatusBadge
                    label={viewingStudent.status}
                    tone={STATUS_TONE[viewingStudent.status]}
                  />
                </div>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Date of Birth</p>
                <p className="mt-0.5 text-navy-900">
                  {formatDateShort(viewingStudent.date_of_birth, language)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Blood Group</p>
                <p className="mt-0.5 text-navy-900">{viewingStudent.blood_group ?? '—'}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Admission Date</p>
                <p className="mt-0.5 text-navy-900">
                  {formatDateShort(viewingStudent.admission_date, language)}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  School Bus / Transport
                </p>
                <div className="mt-0.5 flex items-center gap-2">
                  <StatusBadge
                    label={
                      viewingStudent.uses_transport
                        ? language === 'hi'
                          ? 'हाँ — बस सेवा सक्रिय'
                          : 'Opted In (Uses Bus)'
                        : language === 'hi'
                          ? 'नहीं — कोई परिवहन शुल्क नहीं'
                          : 'Opted Out (No Bus)'
                    }
                    tone={viewingStudent.uses_transport ? 'amber' : 'slate'}
                  />
                  {viewingStudent.uses_transport && (
                    <span className="text-xs font-medium text-navy-800">
                      {viewingStudent.transport_route ??
                        transportStructureMap.get(viewingStudent.transport_fee_structure_id ?? '')
                          ?.route_label ??
                        transportStructureMap.get(viewingStudent.transport_fee_structure_id ?? '')
                          ?.name ??
                        ''}
                      {viewingStudent.transport_fee_structure_id &&
                      transportStructureMap.get(viewingStudent.transport_fee_structure_id)
                        ? ` (${formatCurrencyINR(Number(transportStructureMap.get(viewingStudent.transport_fee_structure_id)!.amount))})`
                        : ''}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div>
              <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-navy-700">
                Parent / Guardian Contact Details
              </h4>
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-accent-100 bg-accent-50/40 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-slate-500">Father</p>
                  <p className="font-semibold text-navy-900">
                    {viewingStudent.father_name ?? '—'}
                  </p>
                  <p className="text-xs text-slate-600">{viewingStudent.father_phone ?? '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Mother</p>
                  <p className="font-semibold text-navy-900">
                    {viewingStudent.mother_name ?? '—'}
                  </p>
                  <p className="text-xs text-slate-600">{viewingStudent.mother_phone ?? '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">
                    Guardian {viewingStudent.guardian_relation ? `(${viewingStudent.guardian_relation})` : ''}
                  </p>
                  <p className="font-semibold text-navy-900">
                    {viewingStudent.guardian_name ?? '—'}
                  </p>
                  <p className="text-xs text-slate-600">
                    {viewingStudent.guardian_phone ?? '—'}
                    {viewingStudent.guardian_email ? ` • ${viewingStudent.guardian_email}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Emergency Contact</p>
                  <p className="font-semibold text-navy-900">
                    {viewingStudent.emergency_contact_name ?? '—'}
                  </p>
                  <p className="text-xs text-slate-600">
                    {viewingStudent.emergency_contact_phone ?? '—'}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold text-slate-500">Address</p>
                <p className="mt-0.5 text-navy-900">
                  {[
                    viewingStudent.address_line1,
                    viewingStudent.address_line2,
                    viewingStudent.city,
                    viewingStudent.state,
                    viewingStudent.postal_code,
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">Medical Notes</p>
                <p className="mt-0.5 text-navy-900">{viewingStudent.medical_notes ?? '—'}</p>
              </div>
            </div>
          </div>
        )}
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
        title={language === 'hi' ? 'छात्र रिकॉर्ड हटाएं?' : 'Delete student record?'}
        description={
          deleteTarget
            ? `Are you sure you want to delete "${fullName(deleteTarget.first_name, deleteTarget.last_name)}" (${deleteTarget.admission_number})? Attendance, fee, or mark records linked to this student may block deletion.`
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
