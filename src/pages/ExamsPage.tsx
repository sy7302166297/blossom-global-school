import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Award,
  Building2,
  Calendar,
  FileSpreadsheet,
  GraduationCap,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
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
  ExamStatus,
  ExamSubjectRow,
  ExaminationRow,
  SectionRow,
  StudentAttendanceRow,
  StudentMarkRow,
  StudentRow,
  SubjectRow,
  TeacherAssignmentRow,
  TeacherRow,
} from '@/types/database';

type TabKey = 'exams' | 'marks' | 'report_cards';

interface MarkDraft {
  existingId?: string;
  marks_obtained: string;
  is_absent: boolean;
  remarks: string;
}

const EXAM_STATUS_META: Record<
  ExamStatus,
  { en: string; hi: string; tone: 'sky' | 'amber' | 'emerald' | 'navy' | 'rose' }
> = {
  scheduled: { en: 'Scheduled', hi: 'निर्धारित', tone: 'sky' },
  ongoing: { en: 'Ongoing', hi: 'चल रही है', tone: 'amber' },
  completed: { en: 'Completed', hi: 'पूर्ण', tone: 'navy' },
  published: { en: 'Published', hi: 'प्रकाशित', tone: 'emerald' },
  cancelled: { en: 'Cancelled', hi: 'रद्द', tone: 'rose' },
};

function computeGrade(marks: number | null, maxMarks: number, isAbsent: boolean): string {
  if (isAbsent) return 'AB';
  if (marks === null || maxMarks <= 0) return '—';
  const pct = (marks / maxMarks) * 100;
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 33) return 'D';
  return 'F';
}

function getTodayIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function ExamsPage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const { school, schoolId, isLoading: isSchoolLoading, error: schoolError } =
    useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const isTeacher = user.role === 'teacher';
  const isStudent = user.role === 'student';

  const [activeTab, setActiveTab] = useState<TabKey>(isStudent ? 'report_cards' : 'exams');

  // Shared metadata
  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [myStudent, setMyStudent] = useState<StudentRow | null>(null);
  const [myTeacher, setMyTeacher] = useState<TeacherRow | null>(null);
  const [myAssignments, setMyAssignments] = useState<TeacherAssignmentRow[]>([]);

  const [examinations, setExaminations] = useState<ExaminationRow[]>([]);
  const [examSubjects, setExamSubjects] = useState<ExamSubjectRow[]>([]);
  const [studentMarks, setStudentMarks] = useState<StudentMarkRow[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<StudentAttendanceRow[]>([]);

  // Selection states
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [selectedExamSubjectId, setSelectedExamSubjectId] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');

  // Marks drafts
  const [markDrafts, setMarkDrafts] = useState<Record<string, MarkDraft>>({});

  // Exam modal
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<ExaminationRow | null>(null);
  const [examForm, setExamForm] = useState({
    name: '',
    term_name: '',
    description: '',
    start_date: getTodayIso(),
    end_date: getTodayIso(),
    status: 'scheduled' as ExamStatus,
    is_published: false,
  });

  // Exam Subject modal
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingExamSubject, setEditingExamSubject] = useState<ExamSubjectRow | null>(null);
  const [subjectForm, setSubjectForm] = useState({
    examination_id: '',
    class_id: '',
    subject_id: '',
    exam_date: '',
    start_time: '',
    end_time: '',
    room_number: '',
    max_marks: '100',
    passing_marks: '33',
  });

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'exam' | 'exam_subject' | 'mark';
    id: string;
    label: string;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.is_active) ?? sessions[0] ?? null,
    [sessions]
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [sessRes, clsRes, secRes, subRes, examRes, esRes] = await Promise.all([
        supabase
          .from('academic_sessions')
          .select('*')
          .order('is_active', { ascending: false })
          .order('start_date', { ascending: false }),
        supabase.from('classes').select('*').eq('is_active', true).order('numeric_level').order('name'),
        supabase.from('sections').select('*').eq('is_active', true).order('name'),
        supabase.from('subjects').select('*').eq('is_active', true).order('name'),
        supabase.from('examinations').select('*').order('start_date', { ascending: false }),
        supabase
          .from('exam_subjects')
          .select('*')
          .order('exam_date', { ascending: true, nullsFirst: false }),
      ]);

      if (sessRes.error) throw sessRes.error;
      if (clsRes.error) throw clsRes.error;
      if (secRes.error) throw secRes.error;
      if (subRes.error) throw subRes.error;
      if (examRes.error) throw examRes.error;
      if (esRes.error) throw esRes.error;

      setSessions(sessRes.data ?? []);
      setClasses(clsRes.data ?? []);
      setSections(secRes.data ?? []);
      setSubjects(subRes.data ?? []);
      setExaminations(examRes.data ?? []);
      setExamSubjects(esRes.data ?? []);

      if (isAdmin) {
        const stuRes = await supabase
          .from('students')
          .select('*')
          .eq('status', 'active')
          .order('roll_number', { ascending: true, nullsFirst: false })
          .order('first_name', { ascending: true });
        if (stuRes.error) throw stuRes.error;
        setStudents(stuRes.data ?? []);
      } else if (isTeacher) {
        const [tchRes, assignRes, stuRes] = await Promise.all([
          supabase.from('teachers').select('*').eq('profile_id', user.id).maybeSingle(),
          supabase.from('teacher_assignments').select('*').eq('is_active', true),
          supabase
            .from('students')
            .select('*')
            .eq('status', 'active')
            .order('roll_number', { ascending: true, nullsFirst: false })
            .order('first_name', { ascending: true }),
        ]);
        if (tchRes.error) throw tchRes.error;
        if (assignRes.error) throw assignRes.error;
        if (stuRes.error) throw stuRes.error;
        setMyTeacher(tchRes.data ?? null);
        setMyAssignments(assignRes.data ?? []);
        setStudents(stuRes.data ?? []);
      } else if (isStudent) {
        const stuRes = await supabase
          .from('students')
          .select('*')
          .eq('profile_id', user.id)
          .maybeSingle();
        if (stuRes.error) throw stuRes.error;
        const own = stuRes.data ?? null;
        setMyStudent(own);
        setStudents(own ? [own] : []);
        if (own) {
          setSelectedStudentId(own.id);
          setSelectedClassId(own.class_id);
          setSelectedSectionId(own.section_id);
        }
      }
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to load examinations data.') });
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, isStudent, isTeacher, user.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Auto-select first exam/class/section
  useEffect(() => {
    if (!selectedExamId && examinations.length > 0) {
      setSelectedExamId(examinations[0].id);
    }
  }, [examinations, selectedExamId]);

  useEffect(() => {
    if (isStudent) return;
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, isStudent, selectedClassId]);

  const classSections = useMemo(
    () => sections.filter((s) => s.class_id === selectedClassId),
    [sections, selectedClassId]
  );

  useEffect(() => {
    if (isStudent) return;
    if (classSections.length > 0) {
      if (!classSections.some((s) => s.id === selectedSectionId)) {
        setSelectedSectionId(classSections[0].id);
      }
    } else {
      setSelectedSectionId('');
    }
  }, [classSections, isStudent, selectedSectionId]);

  const selectedExam = useMemo(
    () => examinations.find((e) => e.id === selectedExamId) ?? null,
    [examinations, selectedExamId]
  );

  const examSubjectsForSelectedExam = useMemo(
    () => examSubjects.filter((es) => es.examination_id === selectedExamId),
    [examSubjects, selectedExamId]
  );

  const examSubjectsForMarks = useMemo(() => {
    const forExamClass = examSubjects.filter(
      (es) => es.examination_id === selectedExamId && es.class_id === selectedClassId
    );
    if (isAdmin) return forExamClass;
    if (isTeacher && selectedSectionId) {
      const assignedSubIds = new Set(
        myAssignments
          .filter((a) => a.section_id === selectedSectionId && a.subject_id)
          .map((a) => a.subject_id as string)
      );
      return forExamClass.filter((es) => assignedSubIds.has(es.subject_id));
    }
    return forExamClass;
  }, [examSubjects, isAdmin, isTeacher, myAssignments, selectedClassId, selectedExamId, selectedSectionId]);

  useEffect(() => {
    if (activeTab !== 'marks') return;
    if (examSubjectsForMarks.length > 0) {
      if (!examSubjectsForMarks.some((es) => es.id === selectedExamSubjectId)) {
        setSelectedExamSubjectId(examSubjectsForMarks[0].id);
      }
    } else {
      setSelectedExamSubjectId('');
    }
  }, [activeTab, examSubjectsForMarks, selectedExamSubjectId]);

  const sectionStudents = useMemo(
    () => students.filter((s) => s.section_id === selectedSectionId),
    [selectedSectionId, students]
  );

  useEffect(() => {
    if (isStudent) return;
    if (sectionStudents.length > 0) {
      if (!sectionStudents.some((s) => s.id === selectedStudentId)) {
        setSelectedStudentId(sectionStudents[0].id);
      }
    } else {
      setSelectedStudentId('');
    }
  }, [isStudent, sectionStudents, selectedStudentId]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);

  // Load marks for Marks Entry or Report Card
  const loadMarks = useCallback(async () => {
    if (!selectedExamId) {
      setStudentMarks([]);
      setMarkDrafts({});
      return;
    }

    try {
      const supabase = getSupabaseClient();
      const esIds = examSubjects
        .filter((es) => es.examination_id === selectedExamId)
        .map((es) => es.id);

      if (esIds.length === 0) {
        setStudentMarks([]);
        setMarkDrafts({});
        return;
      }

      const { data, error } = await supabase
        .from('student_marks')
        .select('*')
        .in('exam_subject_id', esIds);
      if (error) throw error;

      const rows = data ?? [];
      setStudentMarks(rows);

      if (activeTab === 'marks' && selectedExamSubjectId) {
        const byStudent = new Map(
          rows.filter((m) => m.exam_subject_id === selectedExamSubjectId).map((m) => [m.student_id, m])
        );
        const drafts: Record<string, MarkDraft> = {};
        for (const stu of students.filter((s) => s.section_id === selectedSectionId)) {
          const existing = byStudent.get(stu.id);
          drafts[stu.id] = {
            existingId: existing?.id,
            marks_obtained:
              existing && !existing.is_absent && existing.marks_obtained !== null
                ? String(existing.marks_obtained)
                : '',
            is_absent: existing?.is_absent ?? false,
            remarks: existing?.remarks ?? '',
          };
        }
        setMarkDrafts(drafts);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to load student marks.') });
    }
  }, [activeTab, examSubjects, selectedExamId, selectedExamSubjectId, selectedSectionId, students]);

  useEffect(() => {
    if (isLoading) return;
    void loadMarks();
  }, [isLoading, loadMarks]);

  // Load attendance summary for selected report card student
  useEffect(() => {
    if (activeTab !== 'report_cards' || !selectedStudentId) {
      setAttendanceRows([]);
      return;
    }
    const supabase = getSupabaseClient();
    void supabase
      .from('student_attendance')
      .select('*')
      .eq('student_id', selectedStudentId)
      .then(({ data }) => {
        setAttendanceRows(data ?? []);
      });
  }, [activeTab, selectedStudentId]);

  const selectedExamSubject = useMemo(
    () => examSubjects.find((es) => es.id === selectedExamSubjectId) ?? null,
    [examSubjects, selectedExamSubjectId]
  );

  // Can teacher enter marks for selected section/subject?
  const canEnterMarks = useMemo(() => {
    if (isAdmin) return true;
    if (!isTeacher || !selectedExamSubject || !selectedSectionId || !myTeacher) return false;
    return myAssignments.some(
      (a) =>
        a.section_id === selectedSectionId &&
        a.subject_id === selectedExamSubject.subject_id &&
        a.is_active
    );
  }, [isAdmin, isTeacher, myAssignments, myTeacher, selectedExamSubject, selectedSectionId]);

  // Report Card computation
  const reportStudent = useMemo(
    () => (isStudent ? myStudent : students.find((s) => s.id === selectedStudentId) ?? null),
    [isStudent, myStudent, selectedStudentId, students]
  );

  const reportCardData = useMemo(() => {
    if (!reportStudent || !selectedExam) return null;
    const relevantSubjects = examSubjects.filter(
      (es) => es.examination_id === selectedExam.id && es.class_id === reportStudent.class_id
    );
    const marksByEs = new Map(
      studentMarks
        .filter((m) => m.student_id === reportStudent.id)
        .map((m) => [m.exam_subject_id, m])
    );

    let totalObtained = 0;
    let totalMax = 0;
    let allPassed = true;
    let gradedCount = 0;

    const lines = relevantSubjects.map((es) => {
      const sub = subjectMap.get(es.subject_id);
      const mark = marksByEs.get(es.id);
      const hasMark = Boolean(mark);
      const isAbsent = mark?.is_absent ?? false;
      const obtained = !isAbsent && mark?.marks_obtained !== null && mark?.marks_obtained !== undefined
        ? Number(mark.marks_obtained)
        : null;
      const maxM = Number(es.max_marks);
      const passM = Number(es.passing_marks);

      if (hasMark) {
        gradedCount += 1;
        totalMax += maxM;
        if (obtained !== null) {
          totalObtained += obtained;
          if (obtained < passM) allPassed = false;
        } else {
          allPassed = false;
        }
      }

      const grade = hasMark
        ? mark?.grade || computeGrade(obtained, maxM, isAbsent)
        : '—';
      const passed = hasMark ? !isAbsent && obtained !== null && obtained >= passM : null;

      return { es, sub, mark, isAbsent, obtained, maxM, passM, grade, passed };
    });

    const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
    const overallGrade = gradedCount > 0 ? computeGrade(totalObtained, totalMax, false) : '—';

    let attendancePresent = 0;
    let attendanceTotal = attendanceRows.length;
    for (const r of attendanceRows) {
      if (r.status === 'present' || r.status === 'late' || r.status === 'excused') {
        attendancePresent += 1;
      } else if (r.status === 'half_day') {
        attendancePresent += 0.5;
      }
    }
    const attendanceRate =
      attendanceTotal > 0 ? Math.round((attendancePresent / attendanceTotal) * 100) : null;

    return {
      lines,
      totalObtained,
      totalMax,
      gradedCount,
      percentage,
      overallGrade,
      allPassed: gradedCount > 0 ? allPassed : null,
      attendanceRate,
      attendanceTotal,
    };
  }, [attendanceRows, examSubjects, reportStudent, selectedExam, studentMarks, subjectMap]);

  // CRUD Handlers: Exams
  const openCreateExamModal = () => {
    setEditingExam(null);
    setExamForm({
      name: '',
      term_name: '',
      description: '',
      start_date: getTodayIso(),
      end_date: getTodayIso(),
      status: 'scheduled',
      is_published: false,
    });
    setExamModalOpen(true);
  };

  const openEditExamModal = (exam: ExaminationRow) => {
    setEditingExam(exam);
    setExamForm({
      name: exam.name,
      term_name: exam.term_name ?? '',
      description: exam.description ?? '',
      start_date: exam.start_date,
      end_date: exam.end_date,
      status: exam.status,
      is_published: exam.is_published,
    });
    setExamModalOpen(true);
  };

  const handleSaveExam = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !schoolId || !activeSession) return;
    if (examForm.end_date < examForm.start_date) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'समाप्ति तिथि प्रारंभ तिथि से पहले नहीं हो सकती।'
            : 'End date cannot be earlier than start date.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        school_id: schoolId,
        academic_session_id: activeSession.id,
        name: examForm.name.trim(),
        term_name: emptyToNull(examForm.term_name),
        description: emptyToNull(examForm.description),
        start_date: examForm.start_date,
        end_date: examForm.end_date,
        status: examForm.status,
        is_published: examForm.is_published,
        created_by: editingExam ? editingExam.created_by : user.id,
      };

      if (editingExam) {
        const { error } = await supabase
          .from('examinations')
          .update(payload)
          .eq('id', editingExam.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('examinations')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        if (data?.id) setSelectedExamId(data.id);
      }

      setExamModalOpen(false);
      setFeedback({
        type: 'success',
        message: editingExam
          ? language === 'hi'
            ? 'परीक्षा अपडेट की गई।'
            : 'Examination updated.'
          : language === 'hi'
            ? 'नई परीक्षा बनाई गई।'
            : 'Examination created.',
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to save examination.') });
    } finally {
      setIsSaving(false);
    }
  };

  // CRUD Handlers: Exam Subjects
  const openAddSubjectModal = (examId: string) => {
    const defaultClass = classes[0]?.id ?? '';
    const defaultSub = subjects.find((s) => !s.class_id || s.class_id === defaultClass) ?? subjects[0];
    setEditingExamSubject(null);
    setSubjectForm({
      examination_id: examId,
      class_id: defaultClass,
      subject_id: defaultSub?.id ?? '',
      exam_date: selectedExam?.start_date ?? '',
      start_time: '09:00',
      end_time: '12:00',
      room_number: '',
      max_marks: defaultSub ? String(defaultSub.max_marks) : '100',
      passing_marks: defaultSub ? String(defaultSub.passing_marks) : '33',
    });
    setSubjectModalOpen(true);
  };

  const openEditSubjectModal = (es: ExamSubjectRow) => {
    setEditingExamSubject(es);
    setSubjectForm({
      examination_id: es.examination_id,
      class_id: es.class_id,
      subject_id: es.subject_id,
      exam_date: es.exam_date ?? '',
      start_time: es.start_time?.slice(0, 5) ?? '',
      end_time: es.end_time?.slice(0, 5) ?? '',
      room_number: es.room_number ?? '',
      max_marks: String(es.max_marks),
      passing_marks: String(es.passing_marks),
    });
    setSubjectModalOpen(true);
  };

  const handleSaveExamSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !schoolId) return;

    const maxM = Number(subjectForm.max_marks);
    const passM = Number(subjectForm.passing_marks);
    if (!Number.isFinite(maxM) || maxM <= 0 || !Number.isFinite(passM) || passM < 0 || passM > maxM) {
      setFeedback({
        type: 'error',
        message: 'Passing marks must be between 0 and max marks (and max marks > 0).',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        school_id: schoolId,
        examination_id: subjectForm.examination_id,
        class_id: subjectForm.class_id,
        subject_id: subjectForm.subject_id,
        exam_date: emptyToNull(subjectForm.exam_date),
        start_time: emptyToNull(subjectForm.start_time),
        end_time: emptyToNull(subjectForm.end_time),
        room_number: emptyToNull(subjectForm.room_number),
        max_marks: maxM,
        passing_marks: passM,
      };

      if (editingExamSubject) {
        const { error } = await supabase
          .from('exam_subjects')
          .update(payload)
          .eq('id', editingExamSubject.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('exam_subjects').insert(payload);
        if (error) throw error;
      }

      setSubjectModalOpen(false);
      setFeedback({
        type: 'success',
        message: editingExamSubject
          ? language === 'hi'
            ? 'परीक्षा विषय अपडेट किया गया।'
            : 'Exam subject updated.'
          : language === 'hi'
            ? 'परीक्षा विषय जोड़ा गया।'
            : 'Exam subject added.',
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to save exam subject.') });
    } finally {
      setIsSaving(false);
    }
  };

  // Save Marks Batch
  const handleSaveMarks = async () => {
    if (!schoolId || !selectedExamSubject || !canEnterMarks || sectionStudents.length === 0) return;

    const maxMarks = Number(selectedExamSubject.max_marks);
    const toInsert = [];
    const toUpdate = [];

    for (const stu of sectionStudents) {
      const draft = markDrafts[stu.id];
      if (!draft) continue;

      const hasMarksValue = draft.marks_obtained.trim() !== '';
      if (!draft.is_absent && !hasMarksValue && !draft.existingId) {
        continue; // skip blank new rows
      }

      let numericMarks: number | null = null;
      if (!draft.is_absent && hasMarksValue) {
        numericMarks = Number(draft.marks_obtained);
        if (!Number.isFinite(numericMarks) || numericMarks < 0 || numericMarks > maxMarks) {
          setFeedback({
            type: 'error',
            message: `${fullName(stu.first_name, stu.last_name)}: Marks must be between 0 and ${maxMarks}.`,
          });
          return;
        }
      }

      const grade = draft.is_absent
        ? 'AB'
        : numericMarks !== null
          ? computeGrade(numericMarks, maxMarks, false)
          : null;

      if (draft.existingId) {
        toUpdate.push({
          id: draft.existingId,
          marks_obtained: draft.is_absent ? null : numericMarks,
          is_absent: draft.is_absent,
          grade,
          remarks: emptyToNull(draft.remarks),
          entered_by: user.id,
        });
      } else {
        toInsert.push({
          school_id: schoolId,
          exam_subject_id: selectedExamSubject.id,
          student_id: stu.id,
          marks_obtained: draft.is_absent ? null : numericMarks,
          is_absent: draft.is_absent,
          grade,
          remarks: emptyToNull(draft.remarks),
          entered_by: user.id,
        });
      }
    }

    if (toInsert.length === 0 && toUpdate.length === 0) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'सहेजने के लिए कम से कम एक छात्र के अंक दर्ज करें।'
            : 'Enter marks or mark absent for at least one student before saving.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      if (toInsert.length > 0) {
        const { error } = await supabase.from('student_marks').insert(toInsert);
        if (error) throw error;
      }
      for (const item of toUpdate) {
        const { error } = await supabase
          .from('student_marks')
          .update({
            marks_obtained: item.marks_obtained,
            is_absent: item.is_absent,
            grade: item.grade,
            remarks: item.remarks,
            entered_by: item.entered_by,
          })
          .eq('id', item.id);
        if (error) throw error;
      }

      setFeedback({
        type: 'success',
        message:
          language === 'hi'
            ? `${toInsert.length + toUpdate.length} छात्रों के अंक सहेजे गए।`
            : `Saved marks for ${toInsert.length + toUpdate.length} student(s).`,
      });
      await loadMarks();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to save marks.') });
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
      const table =
        deleteTarget.type === 'exam'
          ? 'examinations'
          : deleteTarget.type === 'exam_subject'
            ? 'exam_subjects'
            : 'student_marks';
      const { error } = await supabase.from(table).delete().eq('id', deleteTarget.id);
      if (error) throw error;

      if (deleteTarget.type === 'exam' && selectedExamId === deleteTarget.id) {
        setSelectedExamId('');
      }
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        message: language === 'hi' ? 'रिकॉर्ड हटाया गया।' : 'Record deleted successfully.',
      });
      await loadData();
      if (deleteTarget.type === 'mark') await loadMarks();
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-navy-900 sm:text-2xl">
            {language === 'hi' ? 'परीक्षा, अंक व रिपोर्ट कार्ड' : 'Examinations, Marks & Report Cards'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            {isStudent
              ? language === 'hi'
                ? 'प्रकाशित परीक्षा कार्यक्रम और अपना रिपोर्ट कार्ड देखें।'
                : 'View published exam schedules and your printable report card.'
              : language === 'hi'
                ? 'परीक्षाएं बनाएं, विषय-वार अंक दर्ज करें और रिपोर्ट कार्ड जनरेट करें।'
                : 'Create exams, enter subject-wise marks, and generate student report cards.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void loadData()} className="btn-secondary">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>
          {isAdmin && activeTab === 'exams' && (
            <button
              type="button"
              onClick={openCreateExamModal}
              disabled={!activeSession}
              className="btn-primary"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{language === 'hi' ? 'नई परीक्षा' : 'Create Exam'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="no-print">
        <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      </div>

      {/* Tabs */}
      <div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('exams')}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
            activeTab === 'exams'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-navy-900'
          )}
        >
          <Calendar className="h-4 w-4" aria-hidden="true" />
          <span>{language === 'hi' ? 'परीक्षाएं व विषय' : 'Examinations'}</span>
        </button>

        {!isStudent && (
          <button
            type="button"
            onClick={() => setActiveTab('marks')}
            className={cn(
              'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
              activeTab === 'marks'
                ? 'bg-navy-800 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-navy-900'
            )}
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>{language === 'hi' ? 'अंक प्रविष्टि' : 'Marks Entry'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('report_cards')}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
            activeTab === 'report_cards'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-navy-900'
          )}
        >
          <Award className="h-4 w-4" aria-hidden="true" />
          <span>{language === 'hi' ? 'रिपोर्ट कार्ड' : 'Report Cards'}</span>
        </button>
      </div>

      {/* TAB 1: EXAMINATIONS & SUBJECT SCHEDULE */}
      {activeTab === 'exams' && (
        <div className="space-y-5">
          {examinations.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title={language === 'hi' ? 'कोई परीक्षा नहीं मिली' : 'No examinations found'}
              description={
                isAdmin
                  ? language === 'hi'
                    ? 'अंक और रिपोर्ट कार्ड प्रबंधित करने के लिए अपनी पहली परीक्षा बनाएं।'
                    : 'Create your first examination to schedule subjects, enter marks, and publish report cards.'
                  : language === 'hi'
                    ? 'अभी तक कोई प्रकाशित परीक्षा उपलब्ध नहीं है।'
                    : 'No examinations have been published yet.'
              }
              action={
                isAdmin && activeSession ? (
                  <button type="button" onClick={openCreateExamModal} className="btn-primary">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{language === 'hi' ? 'नई परीक्षा बनाएं' : 'Create Exam'}</span>
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-5 lg:grid-cols-3">
              {/* Exam List */}
              <div className="space-y-3 lg:col-span-1">
                {examinations.map((exam) => {
                  const statusMeta = EXAM_STATUS_META[exam.status];
                  const active = exam.id === selectedExamId;
                  return (
                    <div
                      key={exam.id}
                      onClick={() => setSelectedExamId(exam.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setSelectedExamId(exam.id);
                      }}
                      className={cn(
                        'cursor-pointer rounded-2xl border p-4 transition-all',
                        active
                          ? 'border-accent-400 bg-accent-50/40 shadow-sm ring-1 ring-accent-200'
                          : 'border-slate-200 bg-white hover:border-accent-200'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-sm font-bold text-navy-900">
                            {exam.name}
                          </h3>
                          {exam.term_name && (
                            <p className="text-[11px] font-medium text-slate-500">
                              {exam.term_name}
                            </p>
                          )}
                        </div>
                        <StatusBadge
                          label={language === 'hi' ? statusMeta.hi : statusMeta.en}
                          tone={statusMeta.tone}
                        />
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span>
                          {formatDateShort(exam.start_date, language)} –{' '}
                          {formatDateShort(exam.end_date, language)}
                        </span>
                        <StatusBadge
                          label={
                            exam.is_published
                              ? language === 'hi'
                                ? 'प्रकाशित'
                                : 'Published'
                              : language === 'hi'
                                ? 'ड्राफ्ट'
                                : 'Draft'
                          }
                          tone={exam.is_published ? 'emerald' : 'slate'}
                        />
                      </div>

                      {isAdmin && (
                        <div
                          className="mt-3 flex items-center justify-end gap-1 border-t border-slate-100 pt-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openEditExamModal(exam)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-accent-50 hover:text-accent-700"
                            title={t.common.edit}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ type: 'exam', id: exam.id, label: exam.name })
                            }
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title={t.common.delete}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Exam Subjects Schedule Panel */}
              <div className="school-card overflow-hidden lg:col-span-2">
                <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold text-navy-900">
                      {selectedExam?.name ?? 'Exam Subjects'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {language === 'hi'
                        ? 'कक्षा-वार परीक्षा विषय और अधिकतम अंक'
                        : 'Class-wise exam subjects, dates, and max marks'}
                    </p>
                  </div>
                  {isAdmin && selectedExam && (
                    <button
                      type="button"
                      onClick={() => openAddSubjectModal(selectedExam.id)}
                      disabled={classes.length === 0 || subjects.length === 0}
                      className="btn-primary py-2 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{language === 'hi' ? 'विषय जोड़ें' : 'Add Subject'}</span>
                    </button>
                  )}
                </div>

                {examSubjectsForSelectedExam.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={FileSpreadsheet}
                      title={
                        language === 'hi' ? 'कोई विषय निर्धारित नहीं' : 'No exam subjects scheduled'
                      }
                      description={
                        isAdmin
                          ? language === 'hi'
                            ? 'अंक प्रविष्टि शुरू करने के लिए इस परीक्षा में कक्षा और विषय जोड़ें।'
                            : 'Add classes and subjects to this exam before entering student marks.'
                          : language === 'hi'
                            ? 'इस परीक्षा के विषय अभी प्रकाशित नहीं किए गए हैं।'
                            : 'No exam subjects have been scheduled for your class yet.'
                      }
                      compact
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead className="bg-surface-muted/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3">{language === 'hi' ? 'कक्षा' : 'Class'}</th>
                          <th className="px-5 py-3">{language === 'hi' ? 'विषय' : 'Subject'}</th>
                          <th className="px-5 py-3">{language === 'hi' ? 'दिनांक' : 'Date'}</th>
                          <th className="px-5 py-3">{language === 'hi' ? 'समय' : 'Time'}</th>
                          <th className="px-5 py-3">{language === 'hi' ? 'अंक' : 'Max / Pass'}</th>
                          {isAdmin && (
                            <th className="px-5 py-3 text-right">{t.common.actions}</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {examSubjectsForSelectedExam.map((es) => {
                          const cls = classMap.get(es.class_id);
                          const sub = subjectMap.get(es.subject_id);
                          return (
                            <tr key={es.id} className="hover:bg-slate-50/60">
                              <td className="px-5 py-3 font-medium text-navy-900">
                                {cls?.name ?? '—'}
                              </td>
                              <td className="px-5 py-3">
                                <p className="font-semibold text-navy-900">{sub?.name ?? '—'}</p>
                                {es.room_number && (
                                  <p className="text-[11px] text-slate-500">
                                    Room {es.room_number}
                                  </p>
                                )}
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-600">
                                {formatDateShort(es.exam_date, language)}
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-600">
                                {es.start_time && es.end_time
                                  ? `${es.start_time.slice(0, 5)} – ${es.end_time.slice(0, 5)}`
                                  : '—'}
                              </td>
                              <td className="px-5 py-3 text-xs font-semibold text-navy-800">
                                {es.max_marks} / {es.passing_marks}
                              </td>
                              {isAdmin && (
                                <td className="px-5 py-3 text-right">
                                  <div className="flex justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openEditSubjectModal(es)}
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-accent-50 hover:text-accent-700"
                                      title={t.common.edit}
                                    >
                                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDeleteTarget({
                                          type: 'exam_subject',
                                          id: es.id,
                                          label: `${cls?.name ?? ''} ${sub?.name ?? ''}`,
                                        })
                                      }
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                      title={t.common.delete}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MARKS ENTRY */}
      {activeTab === 'marks' && !isStudent && (
        <div className="space-y-5">
          <div className="school-card p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  {language === 'hi' ? 'परीक्षा' : 'Examination'}
                </label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="input-field py-2"
                >
                  <option value="">{language === 'hi' ? 'परीक्षा चुनें' : 'Select Exam'}</option>
                  {examinations.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  {language === 'hi' ? 'कक्षा' : 'Class'}
                </label>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="input-field py-2"
                >
                  <option value="">{language === 'hi' ? 'कक्षा चुनें' : 'Select Class'}</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  {language === 'hi' ? 'सेक्शन' : 'Section'}
                </label>
                <select
                  value={selectedSectionId}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  className="input-field py-2"
                >
                  <option value="">{language === 'hi' ? 'सेक्शन चुनें' : 'Select Section'}</option>
                  {classSections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  {language === 'hi' ? 'विषय' : 'Exam Subject'}
                </label>
                <select
                  value={selectedExamSubjectId}
                  onChange={(e) => setSelectedExamSubjectId(e.target.value)}
                  className="input-field py-2"
                >
                  <option value="">{language === 'hi' ? 'विषय चुनें' : 'Select Subject'}</option>
                  {examSubjectsForMarks.map((es) => (
                    <option key={es.id} value={es.id}>
                      {subjectMap.get(es.subject_id)?.name ?? 'Subject'} (Max {es.max_marks})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="school-card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-navy-900">
                  {selectedExamSubject
                    ? `${subjectMap.get(selectedExamSubject.subject_id)?.name ?? 'Subject'} — ${selectedExam?.name ?? ''}`
                    : language === 'hi'
                      ? 'अंक प्रविष्टि तालिका'
                      : 'Marks Entry Grid'}
                </h3>
                {selectedExamSubject && (
                  <p className="text-xs text-slate-500">
                    {language === 'hi' ? 'अधिकतम अंक:' : 'Max Marks:'} {selectedExamSubject.max_marks}{' '}
                    • {language === 'hi' ? 'उत्तीर्ण अंक:' : 'Passing Marks:'}{' '}
                    {selectedExamSubject.passing_marks}
                  </p>
                )}
              </div>

              {selectedExamSubject && canEnterMarks && sectionStudents.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSaveMarks()}
                  disabled={isSaving}
                  className="btn-primary py-2 text-xs"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{language === 'hi' ? 'अंक सहेजें' : 'Save Marks'}</span>
                </button>
              )}
            </div>

            {!selectedExamSubject ? (
              <div className="p-6">
                <EmptyState
                  icon={FileSpreadsheet}
                  title={
                    language === 'hi'
                      ? 'कोई परीक्षा विषय उपलब्ध नहीं'
                      : 'No exam subject selected'
                  }
                  description={
                    language === 'hi'
                      ? 'पहले परीक्षाएं टैब में कक्षा और विषय जोड़ें, फिर यहाँ से विषय चुनें।'
                      : 'Ensure the selected exam has subjects scheduled for this class (and assigned to you if you are a teacher).'
                  }
                  compact
                />
              </div>
            ) : sectionStudents.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={GraduationCap}
                  title={language === 'hi' ? 'इस सेक्शन में कोई छात्र नहीं' : 'No students in this section'}
                  description={
                    language === 'hi'
                      ? 'अंक दर्ज करने के लिए इस सेक्शन में सक्रिय छात्र जोड़ें।'
                      : 'Enroll active students in this section to enter exam marks.'
                  }
                  compact
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="bg-surface-muted/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">{language === 'hi' ? 'रोल' : 'Roll'}</th>
                      <th className="px-5 py-3">{language === 'hi' ? 'छात्र' : 'Student'}</th>
                      <th className="px-5 py-3">
                        {language === 'hi' ? 'अनुपस्थित' : 'Absent'}
                      </th>
                      <th className="px-5 py-3">
                        {language === 'hi'
                          ? `प्राप्तांक (/${selectedExamSubject.max_marks})`
                          : `Marks (/${selectedExamSubject.max_marks})`}
                      </th>
                      <th className="px-5 py-3">{language === 'hi' ? 'ग्रेड' : 'Grade'}</th>
                      <th className="px-5 py-3">{language === 'hi' ? 'टिप्पणी' : 'Remarks'}</th>
                      {isAdmin && (
                        <th className="px-5 py-3 text-right">{t.common.actions}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sectionStudents.map((stu) => {
                      const draft = markDrafts[stu.id] ?? {
                        marks_obtained: '',
                        is_absent: false,
                        remarks: '',
                      };
                      const num =
                        !draft.is_absent && draft.marks_obtained.trim() !== ''
                          ? Number(draft.marks_obtained)
                          : null;
                      const grade = computeGrade(
                        num !== null && Number.isFinite(num) ? num : null,
                        Number(selectedExamSubject.max_marks),
                        draft.is_absent
                      );
                      const stuName = fullName(stu.first_name, stu.last_name);
                      return (
                        <tr key={stu.id} className="hover:bg-slate-50/60">
                          <td className="px-5 py-3 font-mono text-xs font-semibold text-navy-700">
                            {stu.roll_number || '—'}
                          </td>
                          <td className="px-5 py-3">
                            <p className="font-semibold text-navy-900">{stuName}</p>
                            <p className="text-[11px] text-slate-500">{stu.admission_number}</p>
                          </td>
                          <td className="px-5 py-3">
                            <input
                              type="checkbox"
                              checked={draft.is_absent}
                              disabled={!canEnterMarks}
                              onChange={(e) =>
                                setMarkDrafts((prev) => ({
                                  ...prev,
                                  [stu.id]: {
                                    ...draft,
                                    is_absent: e.target.checked,
                                    marks_obtained: e.target.checked ? '' : draft.marks_obtained,
                                  },
                                }))
                              }
                              className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                              aria-label={`Mark ${stuName} absent`}
                            />
                          </td>
                          <td className="px-5 py-3">
                            <input
                              type="number"
                              min="0"
                              max={selectedExamSubject.max_marks}
                              step="0.5"
                              disabled={!canEnterMarks || draft.is_absent}
                              value={draft.marks_obtained}
                              onChange={(e) =>
                                setMarkDrafts((prev) => ({
                                  ...prev,
                                  [stu.id]: { ...draft, marks_obtained: e.target.value },
                                }))
                              }
                              placeholder={draft.is_absent ? 'AB' : '0'}
                              className="input-field w-28 py-1.5 text-sm disabled:bg-slate-100"
                            />
                          </td>
                          <td className="px-5 py-3">
                            <StatusBadge
                              label={grade}
                              tone={
                                grade === 'AB' || grade === 'F'
                                  ? 'rose'
                                  : grade === '—'
                                    ? 'slate'
                                    : grade.startsWith('A')
                                      ? 'emerald'
                                      : 'sky'
                              }
                            />
                          </td>
                          <td className="px-5 py-3">
                            <input
                              type="text"
                              disabled={!canEnterMarks}
                              value={draft.remarks}
                              onChange={(e) =>
                                setMarkDrafts((prev) => ({
                                  ...prev,
                                  [stu.id]: { ...draft, remarks: e.target.value },
                                }))
                              }
                              placeholder={language === 'hi' ? 'वैकल्पिक...' : 'Optional...'}
                              className="input-field py-1.5 text-xs disabled:bg-slate-50"
                            />
                          </td>
                          {isAdmin && (
                            <td className="px-5 py-3 text-right">
                              {draft.existingId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: 'mark',
                                      id: draft.existingId!,
                                      label: stuName,
                                    })
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  title={t.common.delete}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REPORT CARDS */}
      {activeTab === 'report_cards' && (
        <div className="space-y-5">
          {/* Selector */}
          <div className="no-print school-card p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  {language === 'hi' ? 'परीक्षा' : 'Examination'}
                </label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="input-field py-2"
                >
                  <option value="">{language === 'hi' ? 'परीक्षा चुनें' : 'Select Exam'}</option>
                  {examinations.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>
              {!isStudent && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {language === 'hi' ? 'कक्षा' : 'Class'}
                    </label>
                    <select
                      value={selectedClassId}
                      onChange={(e) => setSelectedClassId(e.target.value)}
                      className="input-field py-2"
                    >
                      <option value="">{language === 'hi' ? 'कक्षा चुनें' : 'Select Class'}</option>
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {language === 'hi' ? 'सेक्शन' : 'Section'}
                    </label>
                    <select
                      value={selectedSectionId}
                      onChange={(e) => setSelectedSectionId(e.target.value)}
                      className="input-field py-2"
                    >
                      <option value="">{language === 'hi' ? 'सेक्शन चुनें' : 'Select Section'}</option>
                      {classSections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sec.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {language === 'hi' ? 'छात्र' : 'Student'}
                    </label>
                    <select
                      value={selectedStudentId}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="input-field py-2"
                    >
                      <option value="">{language === 'hi' ? 'छात्र चुनें' : 'Select Student'}</option>
                      {sectionStudents.map((stu) => (
                        <option key={stu.id} value={stu.id}>
                          {stu.roll_number ? `#${stu.roll_number} ` : ''}
                          {fullName(stu.first_name, stu.last_name)}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={!reportCardData}
                  className="btn-primary w-full py-2"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  <span>{language === 'hi' ? 'प्रिंट करें' : 'Print Report Card'}</span>
                </button>
              </div>
            </div>
          </div>

          {!reportStudent || !selectedExam || !reportCardData ? (
            <EmptyState
              icon={Award}
              title={language === 'hi' ? 'रिपोर्ट कार्ड उपलब्ध नहीं' : 'No report card available'}
              description={
                isStudent
                  ? language === 'hi'
                    ? 'प्रकाशित परीक्षा चुने जाने पर आपका रिपोर्ट कार्ड यहाँ दिखाई देगा।'
                    : 'Your report card will appear here once an examination is published.'
                  : language === 'hi'
                    ? 'रिपोर्ट कार्ड देखने के लिए परीक्षा और छात्र चुनें।'
                    : 'Select an examination and student above to view or print their report card.'
              }
            />
          ) : (
            <div className="print-card school-card mx-auto max-w-4xl overflow-hidden">
              {/* Report Card Header */}
              <div className="border-b-2 border-navy-800 bg-navy-900 px-6 py-6 text-white sm:px-8">
                <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                  <BrandLogo variant="light" subtitle={school?.motto ?? 'Modeling Excellence'} />
                  <div className="text-left sm:text-right">
                    <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-accent-200">
                      {language === 'hi' ? 'छात्र प्रगति पत्र' : 'Student Report Card'}
                    </span>
                    <p className="mt-1.5 font-display text-lg font-bold">{selectedExam.name}</p>
                    <p className="text-xs text-slate-300">
                      {sessionMap.get(selectedExam.academic_session_id)?.name ?? ''}
                      {selectedExam.term_name ? ` • ${selectedExam.term_name}` : ''}
                    </p>
                  </div>
                </div>
              </div>

              {/* Student Details */}
              <div className="grid grid-cols-2 gap-4 border-b border-slate-200 bg-surface-muted/60 px-6 py-4 text-xs sm:grid-cols-4 sm:px-8">
                <div>
                  <p className="text-slate-500">{language === 'hi' ? 'छात्र का नाम' : 'Student Name'}</p>
                  <p className="mt-0.5 text-sm font-bold text-navy-900">
                    {fullName(reportStudent.first_name, reportStudent.last_name)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">
                    {language === 'hi' ? 'कक्षा व सेक्शन' : 'Class & Section'}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-navy-900">
                    {classMap.get(reportStudent.class_id)?.name ?? '—'} •{' '}
                    {sectionMap.get(reportStudent.section_id)?.name ?? '—'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">
                    {language === 'hi' ? 'प्रवेश / रोल नं.' : 'Admission / Roll No.'}
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-navy-900">
                    {reportStudent.admission_number}
                    {reportStudent.roll_number ? ` / ${reportStudent.roll_number}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">
                    {language === 'hi' ? 'उपस्थिति दर' : 'Attendance'}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-navy-900">
                    {reportCardData.attendanceRate !== null
                      ? `${reportCardData.attendanceRate}% (${reportCardData.attendanceTotal} ${language === 'hi' ? 'दिन' : 'days'})`
                      : '—'}
                  </p>
                </div>
              </div>

              {/* Marks Table */}
              <div className="p-6 sm:p-8">
                {reportCardData.lines.length === 0 ? (
                  <EmptyState
                    icon={FileSpreadsheet}
                    title={language === 'hi' ? 'कोई विषय नहीं मिला' : 'No subjects in this exam'}
                    description={
                      language === 'hi'
                        ? 'इस कक्षा के लिए इस परीक्षा में अभी विषय नहीं जोड़े गए हैं।'
                        : 'No subjects have been scheduled for this class in the selected exam.'
                    }
                    compact
                  />
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[540px] text-left text-sm">
                      <thead className="bg-navy-50 text-xs font-semibold uppercase tracking-wide text-navy-800">
                        <tr>
                          <th className="px-4 py-3">{language === 'hi' ? 'विषय' : 'Subject'}</th>
                          <th className="px-4 py-3 text-center">
                            {language === 'hi' ? 'अधिकतम' : 'Max'}
                          </th>
                          <th className="px-4 py-3 text-center">
                            {language === 'hi' ? 'उत्तीर्णांक' : 'Pass'}
                          </th>
                          <th className="px-4 py-3 text-center">
                            {language === 'hi' ? 'प्राप्तांक' : 'Obtained'}
                          </th>
                          <th className="px-4 py-3 text-center">
                            {language === 'hi' ? 'ग्रेड' : 'Grade'}
                          </th>
                          <th className="px-4 py-3 text-center">
                            {language === 'hi' ? 'परिणाम' : 'Result'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {reportCardData.lines.map(({ es, sub, isAbsent, obtained, maxM, passM, grade, passed }) => (
                          <tr key={es.id}>
                            <td className="px-4 py-3 font-semibold text-navy-900">
                              {sub?.name ?? (language === 'hi' ? 'विषय' : 'Subject')}
                              {sub?.code && (
                                <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                                  ({sub.code})
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center text-slate-600">{maxM}</td>
                            <td className="px-4 py-3 text-center text-slate-600">{passM}</td>
                            <td className="px-4 py-3 text-center font-bold text-navy-900">
                              {isAbsent ? 'AB' : obtained !== null ? obtained : '—'}
                            </td>
                            <td className="px-4 py-3 text-center font-semibold text-navy-800">
                              {grade}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {passed === null ? (
                                <StatusBadge
                                  label={language === 'hi' ? 'लंबित' : 'Pending'}
                                  tone="slate"
                                />
                              ) : passed ? (
                                <StatusBadge
                                  label={language === 'hi' ? 'उत्तीर्ण' : 'Pass'}
                                  tone="emerald"
                                />
                              ) : (
                                <StatusBadge
                                  label={
                                    isAbsent
                                      ? language === 'hi'
                                        ? 'अनुपस्थित'
                                        : 'Absent'
                                      : language === 'hi'
                                        ? 'अनुत्तीर्ण'
                                        : 'Fail'
                                  }
                                  tone="rose"
                                />
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Overall Summary */}
                {reportCardData.gradedCount > 0 && (
                  <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-surface-muted/60 p-3.5 text-center">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {language === 'hi' ? 'कुल अंक' : 'Total Marks'}
                      </p>
                      <p className="mt-1 font-display text-lg font-bold text-navy-900">
                        {reportCardData.totalObtained} / {reportCardData.totalMax}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-surface-muted/60 p-3.5 text-center">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {language === 'hi' ? 'प्रतिशत' : 'Percentage'}
                      </p>
                      <p className="mt-1 font-display text-lg font-bold text-accent-700">
                        {reportCardData.percentage}%
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-surface-muted/60 p-3.5 text-center">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {language === 'hi' ? 'समग्र ग्रेड' : 'Overall Grade'}
                      </p>
                      <p className="mt-1 font-display text-lg font-bold text-navy-900">
                        {reportCardData.overallGrade}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-surface-muted/60 p-3.5 text-center">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {language === 'hi' ? 'अंतिम परिणाम' : 'Final Result'}
                      </p>
                      <div className="mt-1.5">
                        <StatusBadge
                          label={
                            reportCardData.allPassed
                              ? language === 'hi'
                                ? 'उत्तीर्ण (PASS)'
                                : 'PASS'
                              : language === 'hi'
                                ? 'सुधार आवश्यक'
                                : 'NEEDS IMPROVEMENT'
                          }
                          tone={reportCardData.allPassed ? 'emerald' : 'rose'}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Signatures */}
                <div className="mt-12 grid grid-cols-2 gap-8 pt-6 text-center text-xs text-slate-500 sm:grid-cols-3">
                  <div>
                    <div className="mx-auto w-36 border-t border-slate-300 pt-2 font-semibold text-navy-800">
                      {language === 'hi' ? 'कक्षा शिक्षक' : 'Class Teacher'}
                    </div>
                  </div>
                  <div>
                    <div className="mx-auto w-36 border-t border-slate-300 pt-2 font-semibold text-navy-800">
                      {language === 'hi' ? 'प्रधानाचार्य' : 'Principal'}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="mx-auto w-36 border-t border-slate-300 pt-2 font-semibold text-navy-800">
                      {language === 'hi' ? 'अभिभावक हस्ताक्षर' : 'Parent Signature'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Exam Modal */}
      <Modal
        open={examModalOpen}
        onClose={() => setExamModalOpen(false)}
        title={
          editingExam
            ? language === 'hi'
              ? 'परीक्षा संपादित करें'
              : 'Edit Examination'
            : language === 'hi'
              ? 'नई परीक्षा बनाएं'
              : 'Create Examination'
        }
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setExamModalOpen(false)} className="btn-secondary">
              {t.common.cancel}
            </button>
            <button type="submit" form="exam-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="exam-form" onSubmit={handleSaveExam} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-navy-800">
              {language === 'hi' ? 'परीक्षा का नाम *' : 'Exam Name *'}
            </label>
            <input
              type="text"
              required
              value={examForm.name}
              onChange={(e) => setExamForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="e.g., Mid-Term Examination 2026"
              className="input-field"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'सत्र / टर्म' : 'Term Name'}
              </label>
              <input
                type="text"
                value={examForm.term_name}
                onChange={(e) => setExamForm((prev) => ({ ...prev, term_name: e.target.value }))}
                placeholder="e.g., Term 1"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {t.common.status}
              </label>
              <select
                value={examForm.status}
                onChange={(e) =>
                  setExamForm((prev) => ({ ...prev, status: e.target.value as ExamStatus }))
                }
                className="input-field"
              >
                {Object.entries(EXAM_STATUS_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {language === 'hi' ? meta.hi : meta.en}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'प्रारंभ तिथि *' : 'Start Date *'}
              </label>
              <input
                type="date"
                required
                value={examForm.start_date}
                onChange={(e) => setExamForm((prev) => ({ ...prev, start_date: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'समाप्ति तिथि *' : 'End Date *'}
              </label>
              <input
                type="date"
                required
                value={examForm.end_date}
                onChange={(e) => setExamForm((prev) => ({ ...prev, end_date: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-navy-800">
              {language === 'hi' ? 'विवरण' : 'Description'}
            </label>
            <textarea
              rows={2}
              value={examForm.description}
              onChange={(e) => setExamForm((prev) => ({ ...prev, description: e.target.value }))}
              className="input-field"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-surface-muted/50 px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={examForm.is_published}
              onChange={(e) =>
                setExamForm((prev) => ({ ...prev, is_published: e.target.checked }))
              }
              className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
            />
            <span className="text-xs font-semibold text-navy-900">
              {language === 'hi'
                ? 'छात्रों के लिए परिणाम व कार्यक्रम प्रकाशित करें'
                : 'Publish exam schedule & report cards to students'}
            </span>
          </label>
        </form>
      </Modal>

      {/* Add / Edit Exam Subject Modal */}
      <Modal
        open={subjectModalOpen}
        onClose={() => setSubjectModalOpen(false)}
        title={
          editingExamSubject
            ? language === 'hi'
              ? 'परीक्षा विषय संपादित करें'
              : 'Edit Exam Subject'
            : language === 'hi'
              ? 'परीक्षा विषय जोड़ें'
              : 'Add Exam Subject'
        }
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
            <button
              type="submit"
              form="exam-subject-form"
              disabled={isSaving}
              className="btn-primary"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="exam-subject-form" onSubmit={handleSaveExamSubject} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'कक्षा *' : 'Class *'}
              </label>
              <select
                required
                value={subjectForm.class_id}
                onChange={(e) => setSubjectForm((prev) => ({ ...prev, class_id: e.target.value }))}
                className="input-field"
              >
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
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
                value={subjectForm.subject_id}
                onChange={(e) => {
                  const sub = subjects.find((s) => s.id === e.target.value);
                  setSubjectForm((prev) => ({
                    ...prev,
                    subject_id: e.target.value,
                    max_marks: sub ? String(sub.max_marks) : prev.max_marks,
                    passing_marks: sub ? String(sub.passing_marks) : prev.passing_marks,
                  }));
                }}
                className="input-field"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({sub.code})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'दिनांक' : 'Exam Date'}
              </label>
              <input
                type="date"
                value={subjectForm.exam_date}
                onChange={(e) => setSubjectForm((prev) => ({ ...prev, exam_date: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'शुरू' : 'Start Time'}
              </label>
              <input
                type="time"
                value={subjectForm.start_time}
                onChange={(e) => setSubjectForm((prev) => ({ ...prev, start_time: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'समाप्त' : 'End Time'}
              </label>
              <input
                type="time"
                value={subjectForm.end_time}
                onChange={(e) => setSubjectForm((prev) => ({ ...prev, end_time: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'कमरा नं.' : 'Room No.'}
              </label>
              <input
                type="text"
                value={subjectForm.room_number}
                onChange={(e) =>
                  setSubjectForm((prev) => ({ ...prev, room_number: e.target.value }))
                }
                placeholder="e.g., 104"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'अधिकतम अंक *' : 'Max Marks *'}
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.5"
                value={subjectForm.max_marks}
                onChange={(e) => setSubjectForm((prev) => ({ ...prev, max_marks: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'उत्तीर्णांक *' : 'Passing Marks *'}
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.5"
                value={subjectForm.passing_marks}
                onChange={(e) =>
                  setSubjectForm((prev) => ({ ...prev, passing_marks: e.target.value }))
                }
                className="input-field"
              />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={language === 'hi' ? 'रिकॉर्ड हटाएं?' : 'Delete Record?'}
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
