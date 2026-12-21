import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Building2,
  Calendar,
  ClipboardList,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Paperclip,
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
import { emptyToNull, formatDateShort, formatDbError, fullName } from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type {
  AcademicSessionRow,
  ClassRow,
  HomeworkAttachmentRow,
  HomeworkRow,
  SectionRow,
  SubjectRow,
  TeacherAssignmentRow,
  TeacherRow,
} from '@/types/database';

function getTodayIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function HomeworkPage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const { schoolId, isLoading: isSchoolLoading, error: schoolError } = useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const isTeacher = user.role === 'teacher';
  const isStudent = user.role === 'student';
  const canCreate = isAdmin || isTeacher;

  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [myTeacher, setMyTeacher] = useState<TeacherRow | null>(null);
  const [myAssignments, setMyAssignments] = useState<TeacherAssignmentRow[]>([]);

  const [homeworkList, setHomeworkList] = useState<HomeworkRow[]>([]);
  const [attachments, setAttachments] = useState<HomeworkAttachmentRow[]>([]);

  const [classFilter, setClassFilter] = useState<string>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Create / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingHomework, setEditingHomework] = useState<HomeworkRow | null>(null);
  const [form, setForm] = useState({
    class_id: '',
    section_id: '',
    subject_id: '',
    teacher_id: '',
    title: '',
    description: '',
    assigned_date: getTodayIso(),
    due_date: getTodayIso(),
    max_marks: '',
    is_published: true,
  });

  // Detail / Attachments Modal
  const [selectedHomework, setSelectedHomework] = useState<HomeworkRow | null>(null);
  const [attachmentForm, setAttachmentForm] = useState({
    file_name: '',
    file_url: '',
    mime_type: '',
  });

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'homework' | 'attachment';
    id: string;
    label: string;
  } | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.is_active) ?? sessions[0] ?? null,
    [sessions]
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [sessRes, clsRes, secRes, subRes, hwRes, attRes] = await Promise.all([
        supabase
          .from('academic_sessions')
          .select('*')
          .order('is_active', { ascending: false })
          .order('start_date', { ascending: false }),
        supabase.from('classes').select('*').eq('is_active', true).order('numeric_level').order('name'),
        supabase.from('sections').select('*').eq('is_active', true).order('name'),
        supabase.from('subjects').select('*').eq('is_active', true).order('name'),
        supabase
          .from('homework')
          .select('*')
          .order('due_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase.from('homework_attachments').select('*').order('created_at', { ascending: false }),
      ]);

      if (sessRes.error) throw sessRes.error;
      if (clsRes.error) throw clsRes.error;
      if (secRes.error) throw secRes.error;
      if (subRes.error) throw subRes.error;
      if (hwRes.error) throw hwRes.error;
      if (attRes.error) throw attRes.error;

      setSessions(sessRes.data ?? []);
      setClasses(clsRes.data ?? []);
      setSections(secRes.data ?? []);
      setSubjects(subRes.data ?? []);
      setHomeworkList(hwRes.data ?? []);
      setAttachments(attRes.data ?? []);

      if (isAdmin) {
        const tchRes = await supabase
          .from('teachers')
          .select('*')
          .in('status', ['active', 'on_leave'])
          .order('first_name', { ascending: true });
        if (tchRes.error) throw tchRes.error;
        setTeachers(tchRes.data ?? []);
      } else if (isTeacher) {
        const [tchRes, assignRes] = await Promise.all([
          supabase.from('teachers').select('*').eq('profile_id', user.id).maybeSingle(),
          supabase.from('teacher_assignments').select('*').eq('is_active', true),
        ]);
        if (tchRes.error) throw tchRes.error;
        if (assignRes.error) throw assignRes.error;
        setMyTeacher(tchRes.data ?? null);
        setTeachers(tchRes.data ? [tchRes.data] : []);
        setMyAssignments(assignRes.data ?? []);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to load homework data.') });
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, isTeacher, user.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherMap = useMemo(() => new Map(teachers.map((tch) => [tch.id, tch])), [teachers]);

  const attachmentsByHomework = useMemo(() => {
    const map = new Map<string, HomeworkAttachmentRow[]>();
    for (const att of attachments) {
      const existing = map.get(att.homework_id) ?? [];
      existing.push(att);
      map.set(att.homework_id, existing);
    }
    return map;
  }, [attachments]);

  // Options for teacher assignment-scoped creation
  const assignableSections = useMemo(() => {
    if (isAdmin) return sections;
    if (isTeacher) {
      const secIds = new Set(myAssignments.filter((a) => a.subject_id).map((a) => a.section_id));
      return sections.filter((s) => secIds.has(s.id));
    }
    return [];
  }, [isAdmin, isTeacher, myAssignments, sections]);

  const assignableClasses = useMemo(() => {
    if (isAdmin) return classes;
    const clsIds = new Set(assignableSections.map((s) => s.class_id));
    return classes.filter((c) => clsIds.has(c.id));
  }, [assignableSections, classes, isAdmin]);

  const formSections = useMemo(
    () => assignableSections.filter((s) => s.class_id === form.class_id),
    [assignableSections, form.class_id]
  );

  const formSubjects = useMemo(() => {
    if (!form.class_id) return [];
    const classSubjects = subjects.filter((s) => !s.class_id || s.class_id === form.class_id);
    if (isAdmin) return classSubjects;
    if (isTeacher && form.section_id) {
      const assignedSubIds = new Set(
        myAssignments
          .filter((a) => a.section_id === form.section_id && a.subject_id)
          .map((a) => a.subject_id as string)
      );
      return classSubjects.filter((s) => assignedSubIds.has(s.id));
    }
    return [];
  }, [form.class_id, form.section_id, isAdmin, isTeacher, myAssignments, subjects]);

  const canManageHomework = useCallback(
    (hw: HomeworkRow) => {
      if (isAdmin) return true;
      if (isTeacher && myTeacher && hw.teacher_id === myTeacher.id) return true;
      return false;
    },
    [isAdmin, isTeacher, myTeacher]
  );

  const filterSections = useMemo(() => {
    if (classFilter === 'all') return sections;
    return sections.filter((s) => s.class_id === classFilter);
  }, [classFilter, sections]);

  const filteredHomework = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return homeworkList.filter((hw) => {
      if (classFilter !== 'all' && hw.class_id !== classFilter) return false;
      if (sectionFilter !== 'all' && hw.section_id !== sectionFilter) return false;
      if (subjectFilter !== 'all' && hw.subject_id !== subjectFilter) return false;
      if (q) {
        const subjectName = subjectMap.get(hw.subject_id)?.name.toLowerCase() ?? '';
        const className = classMap.get(hw.class_id)?.name.toLowerCase() ?? '';
        return (
          hw.title.toLowerCase().includes(q) ||
          (hw.description ?? '').toLowerCase().includes(q) ||
          subjectName.includes(q) ||
          className.includes(q)
        );
      }
      return true;
    });
  }, [classFilter, classMap, homeworkList, searchQuery, sectionFilter, subjectFilter, subjectMap]);

  const stats = useMemo(() => {
    const today = getTodayIso();
    const total = homeworkList.length;
    const active = homeworkList.filter((h) => h.due_date >= today && h.is_published).length;
    const overdue = homeworkList.filter((h) => h.due_date < today && h.is_published).length;
    const drafts = homeworkList.filter((h) => !h.is_published).length;
    return { total, active, overdue, drafts };
  }, [homeworkList]);

  const openCreateModal = () => {
    const defaultClassId = assignableClasses[0]?.id ?? '';
    const defaultSectionId =
      assignableSections.find((s) => s.class_id === defaultClassId)?.id ?? '';
    const defaultTeacherId = isTeacher ? myTeacher?.id ?? '' : teachers[0]?.id ?? '';
    const defaultSubjectId = isAdmin
      ? subjects.find((s) => !s.class_id || s.class_id === defaultClassId)?.id ?? ''
      : myAssignments.find((a) => a.section_id === defaultSectionId && a.subject_id)?.subject_id ?? '';

    setEditingHomework(null);
    setForm({
      class_id: defaultClassId,
      section_id: defaultSectionId,
      subject_id: defaultSubjectId,
      teacher_id: defaultTeacherId,
      title: '',
      description: '',
      assigned_date: getTodayIso(),
      due_date: getTodayIso(),
      max_marks: '',
      is_published: true,
    });
    setFormOpen(true);
  };

  const openEditModal = (hw: HomeworkRow) => {
    setEditingHomework(hw);
    setForm({
      class_id: hw.class_id,
      section_id: hw.section_id,
      subject_id: hw.subject_id,
      teacher_id: hw.teacher_id,
      title: hw.title,
      description: hw.description ?? '',
      assigned_date: hw.assigned_date,
      due_date: hw.due_date,
      max_marks: hw.max_marks !== null ? String(hw.max_marks) : '',
      is_published: hw.is_published,
    });
    setFormOpen(true);
  };

  const handleSaveHomework = async (e: FormEvent) => {
    e.preventDefault();
    if (!schoolId || !activeSession) {
      setFeedback({
        type: 'error',
        message: 'School profile and active academic session are required.',
      });
      return;
    }
    if (!form.title.trim() || !form.class_id || !form.section_id || !form.subject_id || !form.teacher_id) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'कृपया सभी आवश्यक फ़ील्ड भरें।'
            : 'Please fill in all required homework fields.',
      });
      return;
    }
    if (form.due_date < form.assigned_date) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'जमा करने की तिथि असाइन तिथि से पहले नहीं हो सकती।'
            : 'Due date cannot be earlier than the assigned date.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      const supabase = getSupabaseClient();
      const maxMarksVal = form.max_marks.trim() ? Number(form.max_marks) : null;
      const payload = {
        school_id: schoolId,
        academic_session_id: activeSession.id,
        class_id: form.class_id,
        section_id: form.section_id,
        subject_id: form.subject_id,
        teacher_id: isTeacher && myTeacher ? myTeacher.id : form.teacher_id,
        title: form.title.trim(),
        description: emptyToNull(form.description),
        assigned_date: form.assigned_date,
        due_date: form.due_date,
        max_marks: maxMarksVal,
        is_published: form.is_published,
      };

      if (editingHomework) {
        const { error } = await supabase
          .from('homework')
          .update(payload)
          .eq('id', editingHomework.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('homework').insert(payload);
        if (error) throw error;
      }

      setFormOpen(false);
      setFeedback({
        type: 'success',
        message: editingHomework
          ? language === 'hi'
            ? 'गृहकार्य अपडेट किया गया।'
            : 'Homework updated successfully.'
          : language === 'hi'
            ? 'नया गृहकार्य असाइन किया गया।'
            : 'Homework assigned successfully.',
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to save homework.') });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddAttachment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedHomework || !schoolId) return;
    if (!attachmentForm.file_name.trim() || !attachmentForm.file_url.trim()) return;

    if (!isSafeHttpUrl(attachmentForm.file_url)) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'कृपया http:// या https:// से शुरू होने वाला मान्य URL दर्ज करें।'
            : 'Please enter a valid URL starting with http:// or https://.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('homework_attachments').insert({
        school_id: schoolId,
        homework_id: selectedHomework.id,
        file_name: attachmentForm.file_name.trim(),
        file_url: attachmentForm.file_url.trim(),
        mime_type: emptyToNull(attachmentForm.mime_type),
        file_size_bytes: null,
        uploaded_by: user.id,
      });
      if (error) throw error;

      setAttachmentForm({ file_name: '', file_url: '', mime_type: '' });
      setFeedback({
        type: 'success',
        message: language === 'hi' ? 'अटैचमेंट जोड़ा गया।' : 'Attachment added.',
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to add attachment.') });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);
    setFeedback(null);

    try {
      const supabase = getSupabaseClient();
      const table = deleteTarget.type === 'homework' ? 'homework' : 'homework_attachments';
      const { error } = await supabase.from(table).delete().eq('id', deleteTarget.id);
      if (error) throw error;

      if (deleteTarget.type === 'homework' && selectedHomework?.id === deleteTarget.id) {
        setSelectedHomework(null);
      }
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        message:
          deleteTarget.type === 'homework'
            ? language === 'hi'
              ? 'गृहकार्य हटाया गया।'
              : 'Homework deleted.'
            : language === 'hi'
              ? 'अटैचमेंट हटाया गया।'
              : 'Attachment removed.',
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to delete record.') });
    } finally {
      setIsSaving(false);
    }
  };

  if (isSchoolLoading || isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-navy-700" aria-label={t.common.loading} />
      </div>
    );
  }

  if (schoolError) {
    return (
      <div className="school-card p-6">
        <FeedbackBanner feedback={{ type: 'error', message: schoolError }} onDismiss={() => undefined} />
      </div>
    );
  }

  if (!schoolId && isAdmin) {
    return (
      <EmptyState
        icon={Building2}
        title={t.common.noSchoolTitle}
        description={t.common.noSchoolBody}
        action={
          <Link to="/app/academics" className="btn-primary">
            {t.common.setupSchoolBtn}
          </Link>
        }
      />
    );
  }

  const todayIso = getTodayIso();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-navy-900 sm:text-2xl">
            {language === 'hi' ? 'गृहकार्य व असाइनमेंट' : 'Homework & Assignments'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            {isStudent
              ? language === 'hi'
                ? 'अपनी कक्षा के लिए प्रकाशित गृहकार्य और अध्ययन सामग्री देखें।'
                : 'View published homework and attachment resources for your class.'
              : language === 'hi'
                ? 'कक्षा, सेक्शन और विषय के अनुसार गृहकार्य व अटैचमेंट प्रबंधित करें।'
                : 'Assign homework by class, section, and subject with attachments.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void loadData()} className="btn-secondary">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              disabled={!activeSession || assignableClasses.length === 0 || (isAdmin && teachers.length === 0)}
              className="btn-primary"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{language === 'hi' ? 'गृहकार्य असाइन करें' : 'Assign Homework'}</span>
            </button>
          )}
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="school-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {language === 'hi' ? 'कुल गृहकार्य' : 'Total Assignments'}
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold text-navy-900">{stats.total}</p>
        </div>
        <div className="school-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600">
            {language === 'hi' ? 'सक्रिय / आगामी' : 'Active / Upcoming'}
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold text-emerald-700">{stats.active}</p>
        </div>
        <div className="school-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-600">
            {language === 'hi' ? 'देय तिथि बीत चुकी' : 'Past Due'}
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold text-rose-700">{stats.overdue}</p>
        </div>
        <div className="school-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-600">
            {isStudent
              ? language === 'hi'
                ? 'कुल अटैचमेंट'
                : 'Attachments'
              : language === 'hi'
                ? 'ड्राफ्ट'
                : 'Drafts'}
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold text-amber-700">
            {isStudent ? attachments.length : stats.drafts}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="school-card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={language === 'hi' ? 'शीर्षक या विषय खोजें...' : 'Search title or subject...'}
              className="input-field py-2 pl-9"
            />
          </div>
          {!isStudent && (
            <>
              <select
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setSectionFilter('all');
                }}
                className="input-field py-2"
              >
                <option value="all">{language === 'hi' ? 'सभी कक्षाएं' : 'All Classes'}</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="input-field py-2"
              >
                <option value="all">{language === 'hi' ? 'सभी सेक्शन' : 'All Sections'}</option>
                {filterSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name}
                  </option>
                ))}
              </select>
            </>
          )}
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="input-field py-2"
          >
            <option value="all">{language === 'hi' ? 'सभी विषय' : 'All Subjects'}</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Homework List */}
      {filteredHomework.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={language === 'hi' ? 'कोई गृहकार्य नहीं मिला' : 'No homework assignments found'}
          description={
            isStudent
              ? language === 'hi'
                ? 'आपकी कक्षा के लिए अभी कोई प्रकाशित गृहकार्य नहीं है।'
                : 'No published homework has been posted for your class yet.'
              : language === 'hi'
                ? 'छात्रों के लिए पहला गृहकार्य असाइन करें।'
                : 'Assign your first homework to share tasks and resources with students.'
          }
          action={
            canCreate && activeSession && assignableClasses.length > 0 ? (
              <button type="button" onClick={openCreateModal} className="btn-primary">
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{language === 'hi' ? 'गृहकार्य असाइन करें' : 'Assign Homework'}</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredHomework.map((hw) => {
            const cls = classMap.get(hw.class_id);
            const sec = sectionMap.get(hw.section_id);
            const sub = subjectMap.get(hw.subject_id);
            const tch = teacherMap.get(hw.teacher_id);
            const hwAttachments = attachmentsByHomework.get(hw.id) ?? [];
            const isPastDue = hw.due_date < todayIso;
            const editable = canManageHomework(hw);

            return (
              <article
                key={hw.id}
                className="school-card-hover flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge label={sub?.name ?? 'Subject'} tone="sky" />
                      {!hw.is_published ? (
                        <StatusBadge label={language === 'hi' ? 'ड्राफ्ट' : 'Draft'} tone="amber" />
                      ) : isPastDue ? (
                        <StatusBadge label={language === 'hi' ? 'समय समाप्त' : 'Past Due'} tone="rose" />
                      ) : (
                        <StatusBadge label={language === 'hi' ? 'सक्रिय' : 'Active'} tone="emerald" />
                      )}
                    </div>
                    {hw.max_marks !== null && (
                      <span className="text-[11px] font-semibold text-slate-500">
                        {hw.max_marks} {language === 'hi' ? 'अंक' : 'pts'}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 font-display text-base font-bold text-navy-900">
                    {hw.title}
                  </h3>
                  <p className="mt-1 text-xs font-medium text-navy-600">
                    {cls?.name ?? '—'} • {sec?.name ?? '—'}
                    {tch ? ` • ${fullName(tch.first_name, tch.last_name)}` : ''}
                  </p>

                  {hw.description && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {hw.description}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {language === 'hi' ? 'देय:' : 'Due:'}{' '}
                      <strong className={isPastDue ? 'text-rose-600' : 'text-navy-800'}>
                        {formatDateShort(hw.due_date, language)}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Paperclip className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {hwAttachments.length}{' '}
                      {language === 'hi' ? 'फ़ाइल' : hwAttachments.length === 1 ? 'file' : 'files'}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setSelectedHomework(hw)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-700 hover:text-navy-900"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {language === 'hi' ? 'विवरण व अटैचमेंट' : 'Details & Files'}
                    </span>
                  </button>

                  {editable && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(hw)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-accent-50 hover:text-accent-700"
                        title={t.common.edit}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({ type: 'homework', id: hw.id, label: hw.title })
                        }
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title={t.common.delete}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Homework Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editingHomework
            ? language === 'hi'
              ? 'गृहकार्य संपादित करें'
              : 'Edit Homework'
            : language === 'hi'
              ? 'नया गृहकार्य असाइन करें'
              : 'Assign Homework'
        }
        subtitle={activeSession ? `${language === 'hi' ? 'सत्र' : 'Session'}: ${activeSession.name}` : undefined}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary">
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="homework-form"
              disabled={isSaving}
              className="btn-primary"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="homework-form" onSubmit={handleSaveHomework} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'कक्षा *' : 'Class *'}
              </label>
              <select
                required
                value={form.class_id}
                onChange={(e) => {
                  const nextClassId = e.target.value;
                  const nextSec = assignableSections.find((s) => s.class_id === nextClassId);
                  setForm((prev) => ({
                    ...prev,
                    class_id: nextClassId,
                    section_id: nextSec?.id ?? '',
                    subject_id: '',
                  }));
                }}
                className="input-field"
              >
                <option value="">{language === 'hi' ? 'कक्षा चुनें' : 'Select Class'}</option>
                {assignableClasses.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'सेक्शन *' : 'Section *'}
              </label>
              <select
                required
                value={form.section_id}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, section_id: e.target.value, subject_id: '' }))
                }
                className="input-field"
              >
                <option value="">{language === 'hi' ? 'सेक्शन चुनें' : 'Select Section'}</option>
                {formSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'विषय *' : 'Subject *'}
              </label>
              <select
                required
                value={form.subject_id}
                onChange={(e) => setForm((prev) => ({ ...prev, subject_id: e.target.value }))}
                className="input-field"
              >
                <option value="">{language === 'hi' ? 'विषय चुनें' : 'Select Subject'}</option>
                {formSubjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({sub.code})
                  </option>
                ))}
              </select>
            </div>

            {isAdmin && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy-800">
                  {language === 'hi' ? 'शिक्षक *' : 'Assigned By Teacher *'}
                </label>
                <select
                  required
                  value={form.teacher_id}
                  onChange={(e) => setForm((prev) => ({ ...prev, teacher_id: e.target.value }))}
                  className="input-field"
                >
                  <option value="">{language === 'hi' ? 'शिक्षक चुनें' : 'Select Teacher'}</option>
                  {teachers.map((tch) => (
                    <option key={tch.id} value={tch.id}>
                      {fullName(tch.first_name, tch.last_name)} ({tch.employee_code})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-navy-800">
              {language === 'hi' ? 'शीर्षक *' : 'Title *'}
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder={
                language === 'hi'
                  ? 'उदा. अध्याय 4 अभ्यास प्रश्न'
                  : 'e.g., Chapter 4 Practice Worksheet'
              }
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-navy-800">
              {language === 'hi' ? 'विवरण / निर्देश' : 'Description / Instructions'}
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder={
                language === 'hi'
                  ? 'गृहकार्य के विस्तृत निर्देश लिखें...'
                  : 'Write detailed instructions for students...'
              }
              className="input-field"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'असाइन तिथि *' : 'Assigned Date *'}
              </label>
              <input
                type="date"
                required
                value={form.assigned_date}
                onChange={(e) => setForm((prev) => ({ ...prev, assigned_date: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'जमा तिथि *' : 'Due Date *'}
              </label>
              <input
                type="date"
                required
                value={form.due_date}
                onChange={(e) => setForm((prev) => ({ ...prev, due_date: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'अधिकतम अंक' : 'Max Marks'}
              </label>
              <input
                type="number"
                min="1"
                step="0.5"
                value={form.max_marks}
                onChange={(e) => setForm((prev) => ({ ...prev, max_marks: e.target.value }))}
                placeholder="Optional"
                className="input-field"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-surface-muted/50 px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={form.is_published}
              onChange={(e) => setForm((prev) => ({ ...prev, is_published: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
            />
            <span className="text-xs font-semibold text-navy-900">
              {language === 'hi'
                ? 'तुरंत छात्रों के लिए प्रकाशित करें'
                : 'Publish immediately so students can view this homework'}
            </span>
          </label>
        </form>
      </Modal>

      {/* Homework Detail & Attachments Modal */}
      <Modal
        open={Boolean(selectedHomework)}
        onClose={() => {
          setSelectedHomework(null);
          setAttachmentForm({ file_name: '', file_url: '', mime_type: '' });
        }}
        title={selectedHomework?.title ?? ''}
        subtitle={
          selectedHomework
            ? `${classMap.get(selectedHomework.class_id)?.name ?? ''} • ${sectionMap.get(selectedHomework.section_id)?.name ?? ''} • ${subjectMap.get(selectedHomework.subject_id)?.name ?? ''}`
            : undefined
        }
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setSelectedHomework(null)}
            className="btn-secondary"
          >
            {t.common.close}
          </button>
        }
      >
        {selectedHomework && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted/70 p-4 text-xs sm:grid-cols-3">
              <div>
                <p className="text-slate-500">{language === 'hi' ? 'असाइन तिथि' : 'Assigned'}</p>
                <p className="mt-0.5 font-semibold text-navy-900">
                  {formatDateShort(selectedHomework.assigned_date, language)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">{language === 'hi' ? 'देय तिथि' : 'Due Date'}</p>
                <p className="mt-0.5 font-semibold text-navy-900">
                  {formatDateShort(selectedHomework.due_date, language)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">{language === 'hi' ? 'अधिकतम अंक' : 'Max Marks'}</p>
                <p className="mt-0.5 font-semibold text-navy-900">
                  {selectedHomework.max_marks ?? '—'}
                </p>
              </div>
            </div>

            {selectedHomework.description && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {language === 'hi' ? 'निर्देश' : 'Instructions'}
                </h4>
                <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                  {selectedHomework.description}
                </p>
              </div>
            )}

            <div className="space-y-3 border-t border-slate-100 pt-4">
              <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{language === 'hi' ? 'अटैचमेंट्स' : 'Attachments'}</span>
              </h4>

              {(attachmentsByHomework.get(selectedHomework.id) ?? []).length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-4 py-4 text-center text-xs text-slate-500">
                  {language === 'hi' ? 'कोई अटैचमेंट नहीं जोड़ा गया।' : 'No attachments added yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {(attachmentsByHomework.get(selectedHomework.id) ?? []).map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className="h-4 w-4 shrink-0 text-accent-600" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-navy-900">
                            {att.file_name}
                          </p>
                          {att.mime_type && (
                            <p className="text-[11px] text-slate-400">{att.mime_type}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isSafeHttpUrl(att.file_url) && (
                          <a
                            href={att.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-accent-50 px-2.5 py-1.5 text-xs font-semibold text-accent-700 hover:bg-accent-100"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{language === 'hi' ? 'खोलें' : 'Open'}</span>
                          </a>
                        )}
                        {canManageHomework(selectedHomework) && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                type: 'attachment',
                                id: att.id,
                                label: att.file_name,
                              })
                            }
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title={t.common.delete}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {canManageHomework(selectedHomework) && (
                <form
                  onSubmit={handleAddAttachment}
                  className="space-y-3 rounded-xl border border-slate-200 bg-surface-muted/60 p-4"
                >
                  <p className="text-xs font-semibold text-navy-800">
                    {language === 'hi' ? 'नया अटैचमेंट लिंक जोड़ें' : 'Add Attachment Link'}
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={attachmentForm.file_name}
                      onChange={(e) =>
                        setAttachmentForm((prev) => ({ ...prev, file_name: e.target.value }))
                      }
                      placeholder={language === 'hi' ? 'फ़ाइल का नाम' : 'File name (e.g. Worksheet.pdf)'}
                      className="input-field py-2 text-xs"
                    />
                    <input
                      type="url"
                      required
                      value={attachmentForm.file_url}
                      onChange={(e) =>
                        setAttachmentForm((prev) => ({ ...prev, file_url: e.target.value }))
                      }
                      placeholder="https://..."
                      className="input-field py-2 text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={attachmentForm.mime_type}
                      onChange={(e) =>
                        setAttachmentForm((prev) => ({ ...prev, mime_type: e.target.value }))
                      }
                      placeholder={language === 'hi' ? 'प्रकार (वैकल्पिक, उदा. PDF)' : 'Type (optional, e.g. application/pdf)'}
                      className="input-field w-full py-2 text-xs sm:w-56"
                    />
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="btn-primary py-2 text-xs"
                    >
                      {isSaving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{language === 'hi' ? 'लिंक जोड़ें' : 'Add Attachment'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.type === 'homework'
            ? language === 'hi'
              ? 'गृहकार्य हटाएं?'
              : 'Delete Homework?'
            : language === 'hi'
              ? 'अटैचमेंट हटाएं?'
              : 'Remove Attachment?'
        }
        description={
          language === 'hi'
            ? `क्या आप "${deleteTarget?.label ?? ''}" को हटाना चाहते हैं?`
            : `Are you sure you want to delete "${deleteTarget?.label ?? ''}"?`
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
