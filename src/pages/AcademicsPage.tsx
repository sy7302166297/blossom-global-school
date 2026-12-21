import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  BookOpen,
  Building2,
  CalendarRange,
  CheckCircle2,
  Layers,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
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
  SectionRow,
  SubjectRow,
  SubjectType,
  TeacherRow,
} from '@/types/database';

type TabKey = 'sessions' | 'classes' | 'sections' | 'subjects';

interface DeleteTarget {
  type: TabKey;
  id: string;
  label: string;
}

const SUBJECT_TYPE_LABELS: Record<SubjectType, { en: string; hi: string }> = {
  core: { en: 'Core', hi: 'मुख्य' },
  elective: { en: 'Elective', hi: 'वैकल्पिक' },
  co_curricular: { en: 'Co-curricular', hi: 'सह-पाठ्यक्रम' },
};

export function AcademicsPage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const { school, schoolId, isLoading: isSchoolLoading, error: schoolError, refreshSchool } =
    useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const isSuperAdmin = user.role === 'super_admin';

  const [activeTab, setActiveTab] = useState<TabKey>('sessions');
  const [searchQuery, setSearchQuery] = useState('');
  const [sessionFilter, setSessionFilter] = useState<string>('all');
  const [classFilter, setClassFilter] = useState<string>('all');

  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  // School creation modal (super_admin onboarding when schools table is empty)
  const [schoolModalOpen, setSchoolModalOpen] = useState(false);
  const [schoolForm, setSchoolForm] = useState({
    name: 'The Blossoms Global School',
    code: 'TBGS-01',
    city: '',
    state: '',
    email: '',
    phone: '',
  });

  // Session Modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<AcademicSessionRow | null>(null);
  const [sessionForm, setSessionForm] = useState({
    name: '',
    start_date: '',
    end_date: '',
    is_active: true,
  });

  // Class Modal
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassRow | null>(null);
  const [classForm, setClassForm] = useState({
    academic_session_id: '',
    name: '',
    numeric_level: '',
    description: '',
    is_active: true,
  });

  // Section Modal
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<SectionRow | null>(null);
  const [sectionForm, setSectionForm] = useState({
    class_id: '',
    name: '',
    room_number: '',
    capacity: '40',
    class_teacher_id: '',
    is_active: true,
  });

  // Subject Modal
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectRow | null>(null);
  const [subjectForm, setSubjectForm] = useState({
    class_id: '',
    name: '',
    code: '',
    subject_type: 'core' as SubjectType,
    max_marks: '100',
    passing_marks: '33',
    description: '',
    is_active: true,
  });

  const loadData = useCallback(async () => {
    if (!schoolId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [sessionsRes, classesRes, sectionsRes, subjectsRes, teachersRes] =
        await Promise.all([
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
          isAdmin
            ? supabase
                .from('teachers')
                .select('*')
                .eq('school_id', schoolId)
                .order('first_name', { ascending: true })
            : Promise.resolve({ data: [] as TeacherRow[], error: null }),
        ]);

      const err =
        sessionsRes.error ||
        classesRes.error ||
        sectionsRes.error ||
        subjectsRes.error ||
        teachersRes.error;
      if (err) {
        setFeedback({ type: 'error', message: formatDbError(err) });
      }

      setSessions(sessionsRes.data ?? []);
      setClasses(classesRes.data ?? []);
      setSections(sectionsRes.data ?? []);
      setSubjects(subjectsRes.data ?? []);
      setTeachers(teachersRes.data ?? []);
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, schoolId]);

  useEffect(() => {
    if (!isSchoolLoading) {
      void loadData();
    }
  }, [isSchoolLoading, loadData]);

  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const teacherMap = useMemo(() => new Map(teachers.map((tr) => [tr.id, tr])), [teachers]);
  const activeSession = useMemo(() => sessions.find((s) => s.is_active) ?? sessions[0] ?? null, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.name.toLowerCase().includes(q));
  }, [searchQuery, sessions]);

  const filteredClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classes.filter((c) => {
      if (sessionFilter !== 'all' && c.academic_session_id !== sessionFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.description?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [classes, searchQuery, sessionFilter]);

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sections.filter((sec) => {
      if (classFilter !== 'all' && sec.class_id !== classFilter) return false;
      if (!q) return true;
      const clsName = classMap.get(sec.class_id)?.name ?? '';
      return (
        sec.name.toLowerCase().includes(q) ||
        clsName.toLowerCase().includes(q) ||
        (sec.room_number?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [classFilter, classMap, searchQuery, sections]);

  const filteredSubjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subjects.filter((sub) => {
      if (classFilter !== 'all' && sub.class_id !== classFilter) return false;
      if (!q) return true;
      return (
        sub.name.toLowerCase().includes(q) ||
        sub.code.toLowerCase().includes(q) ||
        sub.subject_type.toLowerCase().includes(q)
      );
    });
  }, [classFilter, searchQuery, subjects]);

  // ---------- School Profile Create (Super Admin onboarding) ----------
  const handleCreateSchool = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolForm.name.trim() || !schoolForm.code.trim()) {
      setFeedback({ type: 'error', message: 'School name and code are required.' });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('schools').insert({
        name: schoolForm.name.trim(),
        code: schoolForm.code.trim().toUpperCase(),
        affiliation_number: null,
        motto: 'Modeling Excellence',
        city: emptyToNull(schoolForm.city),
        state: emptyToNull(schoolForm.state),
        address_line1: null,
        address_line2: null,
        postal_code: null,
        country: 'India',
        logo_url: null,
        website: null,
        timezone: 'Asia/Kolkata',
        default_language: 'en',
        email: emptyToNull(schoolForm.email),
        phone: emptyToNull(schoolForm.phone),
        is_active: true,
      });

      if (error) {
        setFeedback({ type: 'error', message: formatDbError(error) });
        return;
      }

      setSchoolModalOpen(false);
      setFeedback({ type: 'success', message: 'School profile created successfully.' });
      await refreshSchool();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  // ---------- Sessions CRUD ----------
  const openCreateSession = () => {
    setEditingSession(null);
    const year = new Date().getFullYear();
    setSessionForm({
      name: `${year}-${year + 1}`,
      start_date: `${year}-04-01`,
      end_date: `${year + 1}-03-31`,
      is_active: sessions.length === 0,
    });
    setSessionModalOpen(true);
  };

  const openEditSession = (row: AcademicSessionRow) => {
    setEditingSession(row);
    setSessionForm({
      name: row.name,
      start_date: row.start_date,
      end_date: row.end_date,
      is_active: row.is_active,
    });
    setSessionModalOpen(true);
  };

  const handleSaveSession = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId) return;
    if (!sessionForm.name.trim() || !sessionForm.start_date || !sessionForm.end_date) {
      setFeedback({ type: 'error', message: 'Please fill all required session fields.' });
      return;
    }
    if (sessionForm.end_date <= sessionForm.start_date) {
      setFeedback({ type: 'error', message: 'End date must be later than start date.' });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();

      // Avoid unique index conflict when promoting a session to active
      if (sessionForm.is_active) {
        let deactivateQuery = supabase
          .from('academic_sessions')
          .update({ is_active: false })
          .eq('school_id', schoolId)
          .eq('is_active', true);

        if (editingSession) {
          deactivateQuery = deactivateQuery.neq('id', editingSession.id);
        }
        const { error: deactErr } = await deactivateQuery;
        if (deactErr) {
          setFeedback({ type: 'error', message: formatDbError(deactErr) });
          return;
        }
      }

      if (editingSession) {
        const { error } = await supabase
          .from('academic_sessions')
          .update({
            name: sessionForm.name.trim(),
            start_date: sessionForm.start_date,
            end_date: sessionForm.end_date,
            is_active: sessionForm.is_active,
          })
          .eq('id', editingSession.id);

        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Academic session updated.' });
      } else {
        const { error } = await supabase.from('academic_sessions').insert({
          school_id: schoolId,
          name: sessionForm.name.trim(),
          start_date: sessionForm.start_date,
          end_date: sessionForm.end_date,
          is_active: sessionForm.is_active,
        });

        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Academic session created.' });
      }

      setSessionModalOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetActiveSession = async (row: AcademicSessionRow) => {
    if (!schoolId || row.is_active) return;
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error: deactErr } = await supabase
        .from('academic_sessions')
        .update({ is_active: false })
        .eq('school_id', schoolId)
        .eq('is_active', true);

      if (deactErr) {
        setFeedback({ type: 'error', message: formatDbError(deactErr) });
        return;
      }

      const { error } = await supabase
        .from('academic_sessions')
        .update({ is_active: true })
        .eq('id', row.id);

      if (error) {
        setFeedback({ type: 'error', message: formatDbError(error) });
        return;
      }

      setFeedback({ type: 'success', message: `${row.name} is now the active session.` });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  // ---------- Classes CRUD ----------
  const openCreateClass = () => {
    setEditingClass(null);
    setClassForm({
      academic_session_id: activeSession?.id ?? '',
      name: '',
      numeric_level: '',
      description: '',
      is_active: true,
    });
    setClassModalOpen(true);
  };

  const openEditClass = (row: ClassRow) => {
    setEditingClass(row);
    setClassForm({
      academic_session_id: row.academic_session_id,
      name: row.name,
      numeric_level: row.numeric_level !== null ? String(row.numeric_level) : '',
      description: row.description ?? '',
      is_active: row.is_active,
    });
    setClassModalOpen(true);
  };

  const handleSaveClass = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId) return;
    if (!classForm.academic_session_id || !classForm.name.trim()) {
      setFeedback({ type: 'error', message: 'Academic session and class name are required.' });
      return;
    }

    const levelVal = classForm.numeric_level.trim()
      ? Number(classForm.numeric_level)
      : null;
    if (levelVal !== null && (!Number.isInteger(levelVal) || levelVal < -3 || levelVal > 16)) {
      setFeedback({ type: 'error', message: 'Numeric level must be an integer between -3 and 16.' });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        academic_session_id: classForm.academic_session_id,
        name: classForm.name.trim(),
        numeric_level: levelVal,
        description: emptyToNull(classForm.description),
        is_active: classForm.is_active,
      };

      if (editingClass) {
        const { error } = await supabase
          .from('classes')
          .update(payload)
          .eq('id', editingClass.id);
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Class updated successfully.' });
      } else {
        const { error } = await supabase.from('classes').insert({
          school_id: schoolId,
          ...payload,
        });
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Class created successfully.' });
      }

      setClassModalOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  // ---------- Sections CRUD ----------
  const openCreateSection = () => {
    setEditingSection(null);
    setSectionForm({
      class_id: classes[0]?.id ?? '',
      name: '',
      room_number: '',
      capacity: '40',
      class_teacher_id: '',
      is_active: true,
    });
    setSectionModalOpen(true);
  };

  const openEditSection = (row: SectionRow) => {
    setEditingSection(row);
    setSectionForm({
      class_id: row.class_id,
      name: row.name,
      room_number: row.room_number ?? '',
      capacity: String(row.capacity),
      class_teacher_id: row.class_teacher_id ?? '',
      is_active: row.is_active,
    });
    setSectionModalOpen(true);
  };

  const handleSaveSection = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId) return;
    if (!sectionForm.class_id || !sectionForm.name.trim()) {
      setFeedback({ type: 'error', message: 'Class and section name are required.' });
      return;
    }

    const capacityNum = Number(sectionForm.capacity);
    if (!Number.isInteger(capacityNum) || capacityNum <= 0) {
      setFeedback({ type: 'error', message: 'Capacity must be a positive whole number.' });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        class_id: sectionForm.class_id,
        name: sectionForm.name.trim().toUpperCase(),
        room_number: emptyToNull(sectionForm.room_number),
        capacity: capacityNum,
        class_teacher_id: emptyToNull(sectionForm.class_teacher_id),
        is_active: sectionForm.is_active,
      };

      if (editingSection) {
        const { error } = await supabase
          .from('sections')
          .update(payload)
          .eq('id', editingSection.id);
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Section updated successfully.' });
      } else {
        const { error } = await supabase.from('sections').insert({
          school_id: schoolId,
          ...payload,
        });
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Section created successfully.' });
      }

      setSectionModalOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  // ---------- Subjects CRUD ----------
  const openCreateSubject = () => {
    setEditingSubject(null);
    setSubjectForm({
      class_id: '',
      name: '',
      code: '',
      subject_type: 'core',
      max_marks: '100',
      passing_marks: '33',
      description: '',
      is_active: true,
    });
    setSubjectModalOpen(true);
  };

  const openEditSubject = (row: SubjectRow) => {
    setEditingSubject(row);
    setSubjectForm({
      class_id: row.class_id ?? '',
      name: row.name,
      code: row.code,
      subject_type: row.subject_type,
      max_marks: String(row.max_marks),
      passing_marks: String(row.passing_marks),
      description: row.description ?? '',
      is_active: row.is_active,
    });
    setSubjectModalOpen(true);
  };

  const handleSaveSubject = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId) return;
    if (!subjectForm.name.trim() || !subjectForm.code.trim()) {
      setFeedback({ type: 'error', message: 'Subject name and code are required.' });
      return;
    }

    const maxMarks = Number(subjectForm.max_marks);
    const passingMarks = Number(subjectForm.passing_marks);
    if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
      setFeedback({ type: 'error', message: 'Max marks must be greater than 0.' });
      return;
    }
    if (!Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > maxMarks) {
      setFeedback({ type: 'error', message: 'Passing marks must be between 0 and max marks.' });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        class_id: emptyToNull(subjectForm.class_id),
        name: subjectForm.name.trim(),
        code: subjectForm.code.trim().toUpperCase(),
        subject_type: subjectForm.subject_type,
        max_marks: maxMarks,
        passing_marks: passingMarks,
        description: emptyToNull(subjectForm.description),
        is_active: subjectForm.is_active,
      };

      if (editingSubject) {
        const { error } = await supabase
          .from('subjects')
          .update(payload)
          .eq('id', editingSubject.id);
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Subject updated successfully.' });
      } else {
        const { error } = await supabase.from('subjects').insert({
          school_id: schoolId,
          ...payload,
        });
        if (error) {
          setFeedback({ type: 'error', message: formatDbError(error) });
          return;
        }
        setFeedback({ type: 'success', message: 'Subject created successfully.' });
      }

      setSubjectModalOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  // ---------- Delete Handler ----------
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const tableMap: Record<TabKey, 'academic_sessions' | 'classes' | 'sections' | 'subjects'> = {
        sessions: 'academic_sessions',
        classes: 'classes',
        sections: 'sections',
        subjects: 'subjects',
      };
      const { error } = await supabase
        .from(tableMap[deleteTarget.type])
        .delete()
        .eq('id', deleteTarget.id);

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

  const tabs: { key: TabKey; label: string; count: number; icon: typeof CalendarRange }[] = [
    {
      key: 'sessions',
      label: language === 'hi' ? 'शैक्षणिक सत्र' : 'Sessions',
      count: sessions.length,
      icon: CalendarRange,
    },
    {
      key: 'classes',
      label: language === 'hi' ? 'कक्षाएं' : 'Classes',
      count: classes.length,
      icon: Layers,
    },
    {
      key: 'sections',
      label: language === 'hi' ? 'सेक्शन' : 'Sections',
      count: sections.length,
      icon: LayoutGrid,
    },
    {
      key: 'subjects',
      label: language === 'hi' ? 'विषय' : 'Subjects',
      count: subjects.length,
      icon: BookOpen,
    },
  ];

  const handleAddAction = () => {
    if (activeTab === 'sessions') openCreateSession();
    if (activeTab === 'classes') openCreateClass();
    if (activeTab === 'sections') openCreateSection();
    if (activeTab === 'subjects') openCreateSubject();
  };

  const addButtonDisabled =
    (activeTab === 'classes' && sessions.length === 0) ||
    (activeTab === 'sections' && classes.length === 0);

  if (!isSchoolLoading && !schoolId) {
    return (
      <div className="space-y-6">
        <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
        {schoolError && (
          <FeedbackBanner
            feedback={{ type: 'error', message: schoolError }}
            onDismiss={() => undefined}
          />
        )}
        <EmptyState
          icon={Building2}
          title={t.common.noSchoolTitle}
          description={t.common.noSchoolBody}
          action={
            isSuperAdmin ? (
              <button
                type="button"
                onClick={() => setSchoolModalOpen(true)}
                className="btn-primary"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{language === 'hi' ? 'विद्यालय बनाएं' : 'Create School Profile'}</span>
              </button>
            ) : undefined
          }
        />

        <Modal
          open={schoolModalOpen}
          onClose={() => setSchoolModalOpen(false)}
          title={language === 'hi' ? 'विद्यालय प्रोफ़ाइल बनाएं' : 'Create School Profile'}
          subtitle="Initial school setup required before adding sessions, classes, students, and staff."
          size="md"
          footer={
            <>
              <button
                type="button"
                onClick={() => setSchoolModalOpen(false)}
                className="btn-secondary"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                form="create-school-form"
                disabled={isSaving}
                className="btn-primary"
              >
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{isSaving ? t.common.saving : t.common.save}</span>
              </button>
            </>
          }
        >
          <form id="create-school-form" onSubmit={handleCreateSchool} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                School Name *
              </label>
              <input
                type="text"
                required
                value={schoolForm.name}
                onChange={(e) => setSchoolForm((p) => ({ ...p, name: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                School Code *
              </label>
              <input
                type="text"
                required
                value={schoolForm.code}
                onChange={(e) => setSchoolForm((p) => ({ ...p, code: e.target.value }))}
                className="input-field"
                placeholder="TBGS-01"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">City</label>
                <input
                  type="text"
                  value={schoolForm.city}
                  onChange={(e) => setSchoolForm((p) => ({ ...p, city: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">State</label>
                <input
                  type="text"
                  value={schoolForm.state}
                  onChange={(e) => setSchoolForm((p) => ({ ...p, state: e.target.value }))}
                  className="input-field"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">Email</label>
                <input
                  type="email"
                  value={schoolForm.email}
                  onChange={(e) => setSchoolForm((p) => ({ ...p, email: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-800">Phone</label>
                <input
                  type="tel"
                  value={schoolForm.phone}
                  onChange={(e) => setSchoolForm((p) => ({ ...p, phone: e.target.value }))}
                  className="input-field"
                />
              </div>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={school ? `${school.name} (${school.code})` : t.brand.name}
              tone="navy"
            />
            {!isAdmin && <StatusBadge label={t.common.readOnly} tone="slate" />}
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-navy-900">
            {language === 'hi' ? 'स्कूल सेटअप व शिक्षण कार्य' : 'School Setup & Academics'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {language === 'hi'
              ? 'शैक्षणिक सत्र, कक्षाएं, सेक्शन और विषय प्रबंधित करें।'
              : 'Manage academic sessions, classes, sections, and subjects in Supabase.'}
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
              onClick={handleAddAction}
              disabled={addButtonDisabled}
              className="btn-primary"
              title={
                addButtonDisabled
                  ? activeTab === 'classes'
                    ? 'Create an academic session first'
                    : 'Create a class first'
                  : undefined
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>
                {activeTab === 'sessions'
                  ? language === 'hi'
                    ? 'सत्र जोड़ें'
                    : 'Add Session'
                  : activeTab === 'classes'
                    ? language === 'hi'
                      ? 'कक्षा जोड़ें'
                      : 'Add Class'
                    : activeTab === 'sections'
                      ? language === 'hi'
                        ? 'सेक्शन जोड़ें'
                        : 'Add Section'
                      : language === 'hi'
                        ? 'विषय जोड़ें'
                        : 'Add Subject'}
              </span>
            </button>
          )}
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Summary Strip */}
      <div className="school-card p-2">
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key);
                  setSearchQuery('');
                }}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
                  isActive
                    ? 'bg-navy-800 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11px] font-bold',
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters Toolbar */}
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

        <div className="flex flex-wrap gap-2">
          {activeTab === 'classes' && sessions.length > 0 && (
            <select
              value={sessionFilter}
              onChange={(e) => setSessionFilter(e.target.value)}
              aria-label="Filter by session"
              className="input-field w-full sm:w-auto sm:min-w-[160px]"
            >
              <option value="all">{language === 'hi' ? 'सभी सत्र' : 'All Sessions'}</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.is_active ? ` (${t.common.active})` : ''}
                </option>
              ))}
            </select>
          )}
          {(activeTab === 'sections' || activeTab === 'subjects') && classes.length > 0 && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label="Filter by class"
              className="input-field w-full sm:w-auto sm:min-w-[160px]"
            >
              <option value="all">{language === 'hi' ? 'सभी कक्षाएं' : 'All Classes'}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Main Content Card */}
      <div className="school-card overflow-hidden">
        {isLoading || isSchoolLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-navy-700" aria-hidden="true" />
            <p className="mt-2 text-sm">{t.common.loading}</p>
          </div>
        ) : activeTab === 'sessions' ? (
          filteredSessions.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={CalendarRange}
                title={language === 'hi' ? 'कोई शैक्षणिक सत्र नहीं' : 'No academic sessions yet'}
                description={
                  language === 'hi'
                    ? 'कक्षाएं और नामांकन शुरू करने के लिए अपना पहला सत्र (जैसे 2026-2027) बनाएं।'
                    : 'Create your first academic session (e.g., 2026-2027) to begin setting up classes and admissions.'
                }
                action={
                  isAdmin ? (
                    <button type="button" onClick={openCreateSession} className="btn-primary">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{language === 'hi' ? 'सत्र जोड़ें' : 'Add Session'}</span>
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
                    <th className="px-5 py-3.5">{language === 'hi' ? 'सत्र नाम' : 'Session'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'प्रारंभ' : 'Start Date'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'समाप्ति' : 'End Date'}</th>
                    <th className="px-5 py-3.5">{t.common.status}</th>
                    {isAdmin && (
                      <th className="px-5 py-3.5 text-right">{t.common.actions}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredSessions.map((row) => (
                    <tr key={row.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-3.5 font-semibold text-navy-900">
                        {row.name}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                        {formatDateShort(row.start_date, language)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                        {formatDateShort(row.end_date, language)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <StatusBadge
                          label={row.is_active ? t.common.active : t.common.inactive}
                          tone={row.is_active ? 'emerald' : 'slate'}
                        />
                      </td>
                      {isAdmin && (
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!row.is_active && (
                              <button
                                type="button"
                                onClick={() => void handleSetActiveSession(row)}
                                disabled={isSaving}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{language === 'hi' ? 'सक्रिय करें' : 'Set Active'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditSession(row)}
                              aria-label={`${t.common.edit} ${row.name}`}
                              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-accent-50 hover:text-accent-700"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({ type: 'sessions', id: row.id, label: row.name })
                              }
                              aria-label={`${t.common.delete} ${row.name}`}
                              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'classes' ? (
          filteredClasses.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Layers}
                title={language === 'hi' ? 'कोई कक्षा नहीं मिली' : 'No classes yet'}
                description={
                  sessions.length === 0
                    ? language === 'hi'
                      ? 'कक्षा जोड़ने से पहले एक शैक्षणिक सत्र बनाएं।'
                      : 'Create an academic session first before adding classes.'
                    : language === 'hi'
                      ? 'अपनी पहली कक्षा (जैसे Grade 1, Nursery) जोड़ें।'
                      : 'Add your first class (e.g., Nursery, Grade 1, Grade 10).'
                }
                action={
                  isAdmin && sessions.length > 0 ? (
                    <button type="button" onClick={openCreateClass} className="btn-primary">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{language === 'hi' ? 'कक्षा जोड़ें' : 'Add Class'}</span>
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
                    <th className="px-5 py-3.5">{language === 'hi' ? 'कक्षा नाम' : 'Class Name'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'सत्र' : 'Session'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'स्तर' : 'Level'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'सेक्शन' : 'Sections'}</th>
                    <th className="px-5 py-3.5">{t.common.status}</th>
                    {isAdmin && (
                      <th className="px-5 py-3.5 text-right">{t.common.actions}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredClasses.map((row) => {
                    const secCount = sections.filter((s) => s.class_id === row.id).length;
                    return (
                      <tr key={row.id} className="transition-colors hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-navy-900">{row.name}</p>
                          {row.description && (
                            <p className="text-xs text-slate-500">{row.description}</p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                          {sessionMap.get(row.academic_session_id)?.name ?? '—'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                          {row.numeric_level ?? '—'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <StatusBadge label={`${secCount}`} tone="sky" />
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <StatusBadge
                            label={row.is_active ? t.common.active : t.common.inactive}
                            tone={row.is_active ? 'emerald' : 'slate'}
                          />
                        </td>
                        {isAdmin && (
                          <td className="whitespace-nowrap px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditClass(row)}
                                aria-label={`${t.common.edit} ${row.name}`}
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-accent-50 hover:text-accent-700"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({ type: 'classes', id: row.id, label: row.name })
                                }
                                aria-label={`${t.common.delete} ${row.name}`}
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'sections' ? (
          filteredSections.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={LayoutGrid}
                title={language === 'hi' ? 'कोई सेक्शन नहीं मिला' : 'No sections yet'}
                description={
                  classes.length === 0
                    ? language === 'hi'
                      ? 'सेक्शन जोड़ने से पहले कम से कम एक कक्षा बनाएं।'
                      : 'Create at least one class before adding sections.'
                    : language === 'hi'
                      ? 'कक्षाओं के लिए सेक्शन (A, B, C) और कक्षा क्षमता जोड़ें।'
                      : 'Add sections (A, B, C), room numbers, and capacity for your classes.'
                }
                action={
                  isAdmin && classes.length > 0 ? (
                    <button type="button" onClick={openCreateSection} className="btn-primary">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{language === 'hi' ? 'सेक्शन जोड़ें' : 'Add Section'}</span>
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
                    <th className="px-5 py-3.5">{language === 'hi' ? 'कक्षा' : 'Class'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'सेक्शन' : 'Section'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'कक्ष' : 'Room'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'क्षमता' : 'Capacity'}</th>
                    <th className="px-5 py-3.5">{language === 'hi' ? 'कक्षा शिक्षक' : 'Class Teacher'}</th>
                    <th className="px-5 py-3.5">{t.common.status}</th>
                    {isAdmin && (
                      <th className="px-5 py-3.5 text-right">{t.common.actions}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredSections.map((row) => {
                    const cls = classMap.get(row.class_id);
                    const tr = row.class_teacher_id ? teacherMap.get(row.class_teacher_id) : null;
                    return (
                      <tr key={row.id} className="transition-colors hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-5 py-3.5 font-medium text-slate-700">
                          {cls?.name ?? '—'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-semibold text-navy-900">
                          {row.name}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                          {row.room_number ?? '—'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                          {row.capacity}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                          {tr ? fullName(tr.first_name, tr.last_name) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <StatusBadge
                            label={row.is_active ? t.common.active : t.common.inactive}
                            tone={row.is_active ? 'emerald' : 'slate'}
                          />
                        </td>
                        {isAdmin && (
                          <td className="whitespace-nowrap px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditSection(row)}
                                aria-label={`${t.common.edit} ${row.name}`}
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-accent-50 hover:text-accent-700"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    type: 'sections',
                                    id: row.id,
                                    label: `${cls?.name ?? 'Class'} - ${row.name}`,
                                  })
                                }
                                aria-label={`${t.common.delete} ${row.name}`}
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredSubjects.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={BookOpen}
              title={language === 'hi' ? 'कोई विषय नहीं मिला' : 'No subjects yet'}
              description={
                language === 'hi'
                  ? 'मुख्य, वैकल्पिक या सह-पाठ्यक्रम विषय जोड़ें।'
                  : 'Add core, elective, or co-curricular subjects with codes and mark rules.'
              }
              action={
                isAdmin ? (
                  <button type="button" onClick={openCreateSubject} className="btn-primary">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{language === 'hi' ? 'विषय जोड़ें' : 'Add Subject'}</span>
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
                  <th className="px-5 py-3.5">{language === 'hi' ? 'विषय' : 'Subject'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'कोड' : 'Code'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'कक्षा' : 'Class'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'प्रकार' : 'Type'}</th>
                  <th className="px-5 py-3.5">{language === 'hi' ? 'अंक' : 'Marks'}</th>
                  <th className="px-5 py-3.5">{t.common.status}</th>
                  {isAdmin && (
                    <th className="px-5 py-3.5 text-right">{t.common.actions}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredSubjects.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-navy-900">{row.name}</p>
                      {row.description && (
                        <p className="text-xs text-slate-500">{row.description}</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-semibold text-navy-700">
                      {row.code}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                      {row.class_id
                        ? classMap.get(row.class_id)?.name ?? '—'
                        : language === 'hi'
                          ? 'सभी कक्षाएं'
                          : 'All Classes'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <StatusBadge
                        label={
                          language === 'hi'
                            ? SUBJECT_TYPE_LABELS[row.subject_type].hi
                            : SUBJECT_TYPE_LABELS[row.subject_type].en
                        }
                        tone={
                          row.subject_type === 'core'
                            ? 'navy'
                            : row.subject_type === 'elective'
                              ? 'sky'
                              : 'amber'
                        }
                      />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                      {row.passing_marks} / {row.max_marks}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <StatusBadge
                        label={row.is_active ? t.common.active : t.common.inactive}
                        tone={row.is_active ? 'emerald' : 'slate'}
                      />
                    </td>
                    {isAdmin && (
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditSubject(row)}
                            aria-label={`${t.common.edit} ${row.name}`}
                            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-accent-50 hover:text-accent-700"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ type: 'subjects', id: row.id, label: row.name })
                            }
                            aria-label={`${t.common.delete} ${row.name}`}
                            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ---------- SESSION MODAL ---------- */}
      <Modal
        open={sessionModalOpen}
        onClose={() => setSessionModalOpen(false)}
        title={editingSession ? 'Edit Academic Session' : 'Add Academic Session'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSessionModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button type="submit" form="session-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="session-form" onSubmit={handleSaveSession} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-800">
              Session Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. 2026-2027"
              value={sessionForm.name}
              onChange={(e) => setSessionForm((p) => ({ ...p, name: e.target.value }))}
              className="input-field"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Start Date *
              </label>
              <input
                type="date"
                required
                value={sessionForm.start_date}
                onChange={(e) => setSessionForm((p) => ({ ...p, start_date: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                End Date *
              </label>
              <input
                type="date"
                required
                value={sessionForm.end_date}
                onChange={(e) => setSessionForm((p) => ({ ...p, end_date: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium text-navy-800">
            <input
              type="checkbox"
              checked={sessionForm.is_active}
              onChange={(e) => setSessionForm((p) => ({ ...p, is_active: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
            />
            <span>Set as the active academic session</span>
          </label>
        </form>
      </Modal>

      {/* ---------- CLASS MODAL ---------- */}
      <Modal
        open={classModalOpen}
        onClose={() => setClassModalOpen(false)}
        title={editingClass ? 'Edit Class' : 'Add Class'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button type="submit" form="class-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="class-form" onSubmit={handleSaveClass} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-800">
              Academic Session *
            </label>
            <select
              required
              value={classForm.academic_session_id}
              onChange={(e) => setClassForm((p) => ({ ...p, academic_session_id: e.target.value }))}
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Class Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Grade 1"
                value={classForm.name}
                onChange={(e) => setClassForm((p) => ({ ...p, name: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Numeric Level (-3 to 16)
              </label>
              <input
                type="number"
                min={-3}
                max={16}
                placeholder="e.g. 1"
                value={classForm.numeric_level}
                onChange={(e) => setClassForm((p) => ({ ...p, numeric_level: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-800">
              Description
            </label>
            <textarea
              rows={2}
              value={classForm.description}
              onChange={(e) => setClassForm((p) => ({ ...p, description: e.target.value }))}
              className="input-field"
              placeholder="Optional notes about this grade level"
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium text-navy-800">
            <input
              type="checkbox"
              checked={classForm.is_active}
              onChange={(e) => setClassForm((p) => ({ ...p, is_active: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
            />
            <span>Active</span>
          </label>
        </form>
      </Modal>

      {/* ---------- SECTION MODAL ---------- */}
      <Modal
        open={sectionModalOpen}
        onClose={() => setSectionModalOpen(false)}
        title={editingSection ? 'Edit Section' : 'Add Section'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSectionModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button type="submit" form="section-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="section-form" onSubmit={handleSaveSection} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-800">Class *</label>
            <select
              required
              value={sectionForm.class_id}
              onChange={(e) => setSectionForm((p) => ({ ...p, class_id: e.target.value }))}
              className="input-field"
            >
              <option value="">Select class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Section Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. A"
                value={sectionForm.name}
                onChange={(e) => setSectionForm((p) => ({ ...p, name: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Room Number
              </label>
              <input
                type="text"
                placeholder="e.g. 101"
                value={sectionForm.room_number}
                onChange={(e) => setSectionForm((p) => ({ ...p, room_number: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Capacity *
              </label>
              <input
                type="number"
                required
                min={1}
                value={sectionForm.capacity}
                onChange={(e) => setSectionForm((p) => ({ ...p, capacity: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-800">
              Class Teacher (optional)
            </label>
            <select
              value={sectionForm.class_teacher_id}
              onChange={(e) => setSectionForm((p) => ({ ...p, class_teacher_id: e.target.value }))}
              className="input-field"
            >
              <option value="">Unassigned</option>
              {teachers.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {fullName(tr.first_name, tr.last_name)} ({tr.employee_code})
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium text-navy-800">
            <input
              type="checkbox"
              checked={sectionForm.is_active}
              onChange={(e) => setSectionForm((p) => ({ ...p, is_active: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
            />
            <span>Active</span>
          </label>
        </form>
      </Modal>

      {/* ---------- SUBJECT MODAL ---------- */}
      <Modal
        open={subjectModalOpen}
        onClose={() => setSubjectModalOpen(false)}
        title={editingSubject ? 'Edit Subject' : 'Add Subject'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSubjectModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button type="submit" form="subject-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="subject-form" onSubmit={handleSaveSubject} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Subject Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Mathematics"
                value={subjectForm.name}
                onChange={(e) => setSubjectForm((p) => ({ ...p, name: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Subject Code *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. MATH-101"
                value={subjectForm.code}
                onChange={(e) => setSubjectForm((p) => ({ ...p, code: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Class (optional)
              </label>
              <select
                value={subjectForm.class_id}
                onChange={(e) => setSubjectForm((p) => ({ ...p, class_id: e.target.value }))}
                className="input-field"
              >
                <option value="">All Classes (School-wide)</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Type *
              </label>
              <select
                value={subjectForm.subject_type}
                onChange={(e) =>
                  setSubjectForm((p) => ({ ...p, subject_type: e.target.value as SubjectType }))
                }
                className="input-field"
              >
                <option value="core">Core</option>
                <option value="elective">Elective</option>
                <option value="co_curricular">Co-curricular</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Max Marks *
              </label>
              <input
                type="number"
                required
                min={1}
                step="0.5"
                value={subjectForm.max_marks}
                onChange={(e) => setSubjectForm((p) => ({ ...p, max_marks: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-800">
                Passing Marks *
              </label>
              <input
                type="number"
                required
                min={0}
                step="0.5"
                value={subjectForm.passing_marks}
                onChange={(e) => setSubjectForm((p) => ({ ...p, passing_marks: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-800">
              Description
            </label>
            <textarea
              rows={2}
              value={subjectForm.description}
              onChange={(e) => setSubjectForm((p) => ({ ...p, description: e.target.value }))}
              className="input-field"
              placeholder="Optional syllabus notes"
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium text-navy-800">
            <input
              type="checkbox"
              checked={subjectForm.is_active}
              onChange={(e) => setSubjectForm((p) => ({ ...p, is_active: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
            />
            <span>Active</span>
          </label>
        </form>
      </Modal>

      {/* ---------- DELETE CONFIRM ---------- */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={language === 'hi' ? 'रिकॉर्ड हटाएं?' : 'Delete record?'}
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.label}"? This action cannot be undone and may be blocked if dependent records exist.`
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
