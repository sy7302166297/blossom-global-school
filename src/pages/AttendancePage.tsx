import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  CalendarCheck,
  CheckCheck,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FeedbackBanner, type FeedbackState } from '@/components/ui/FeedbackBanner';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useSchoolContext } from '@/hooks/useSchoolContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/lib/cn';
import { emptyToNull, formatDateShort, formatDbError, fullName } from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type {
  AcademicSessionRow,
  AttendanceStatus,
  ClassRow,
  SectionRow,
  StudentAttendanceRow,
  StudentRow,
  SubjectRow,
  TeacherAssignmentRow,
  TeacherAttendanceRow,
  TeacherRow,
} from '@/types/database';

type TabKey = 'students' | 'teachers';

interface StudentDraft {
  existingId?: string;
  status: AttendanceStatus;
  remarks: string;
}

interface TeacherDraft {
  existingId?: string;
  status: AttendanceStatus;
  check_in_time: string;
  check_out_time: string;
  remarks: string;
}

const ATTENDANCE_LABELS: Record<
  AttendanceStatus,
  { en: string; hi: string; short: string; tone: 'emerald' | 'rose' | 'amber' | 'sky' | 'slate' }
> = {
  present: { en: 'Present', hi: 'उपस्थित', short: 'P', tone: 'emerald' },
  absent: { en: 'Absent', hi: 'अनुपस्थित', short: 'A', tone: 'rose' },
  late: { en: 'Late', hi: 'विलंब', short: 'L', tone: 'amber' },
  excused: { en: 'Excused', hi: 'स्वीकृत अवकाश', short: 'E', tone: 'sky' },
  half_day: { en: 'Half Day', hi: 'आधा दिन', short: 'H', tone: 'slate' },
};

const PRIMARY_TOGGLES: AttendanceStatus[] = ['present', 'absent', 'late'];

function getTodayIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function attendanceWeight(status: AttendanceStatus): number {
  if (status === 'present' || status === 'late' || status === 'excused') return 1;
  if (status === 'half_day') return 0.5;
  return 0;
}

export function AttendancePage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const { schoolId, isLoading: isSchoolLoading, error: schoolError } = useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const isTeacher = user.role === 'teacher';
  const isStudent = user.role === 'student';

  const [activeTab, setActiveTab] = useState<TabKey>('students');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIso);
  const [classFilter, setClassFilter] = useState<string>('');
  const [sectionFilter, setSectionFilter] = useState<string>('');
  const [subjectFilter, setSubjectFilter] = useState<string>(''); // '' = daily attendance
  const [searchQuery, setSearchQuery] = useState('');

  // Shared metadata
  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [myTeacher, setMyTeacher] = useState<TeacherRow | null>(null);
  const [myAssignments, setMyAssignments] = useState<TeacherAssignmentRow[]>([]);
  const [myStudent, setMyStudent] = useState<StudentRow | null>(null);

  // Student Attendance records & drafts
  const [studentAttendanceRows, setStudentAttendanceRows] = useState<StudentAttendanceRow[]>([]);
  const [studentDrafts, setStudentDrafts] = useState<Record<string, StudentDraft>>({});

  // Teacher Attendance records & drafts
  const [teacherAttendanceRows, setTeacherAttendanceRows] = useState<TeacherAttendanceRow[]>([]);
  const [teacherDrafts, setTeacherDrafts] = useState<Record<string, TeacherDraft>>({});

  // Student self-view history
  const [ownHistory, setOwnHistory] = useState<StudentAttendanceRow[]>([]);
  const [ownMonthFilter, setOwnMonthFilter] = useState<string>(() => getTodayIso().slice(0, 7));

  const [isLoadingMeta, setIsLoadingMeta] = useState(true);
  const [isLoadingRecords, setIsLoadingRecords] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'student' | 'teacher';
    id: string;
    label: string;
  } | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.is_active) ?? sessions[0] ?? null,
    [sessions]
  );

  // Load metadata scoped by RLS
  const loadMeta = useCallback(async () => {
    setIsLoadingMeta(true);
    try {
      const supabase = getSupabaseClient();
      const [sessRes, clsRes, secRes, subRes] = await Promise.all([
        supabase
          .from('academic_sessions')
          .select('*')
          .order('is_active', { ascending: false })
          .order('start_date', { ascending: false }),
        supabase.from('classes').select('*').eq('is_active', true).order('numeric_level').order('name'),
        supabase.from('sections').select('*').eq('is_active', true).order('name'),
        supabase.from('subjects').select('*').eq('is_active', true).order('name'),
      ]);

      if (sessRes.error) throw sessRes.error;
      if (clsRes.error) throw clsRes.error;
      if (secRes.error) throw secRes.error;
      if (subRes.error) throw subRes.error;

      setSessions(sessRes.data ?? []);
      setClasses(clsRes.data ?? []);
      setSections(secRes.data ?? []);
      setSubjects(subRes.data ?? []);

      if (isAdmin) {
        const [stuRes, tchRes] = await Promise.all([
          supabase
            .from('students')
            .select('*')
            .eq('status', 'active')
            .order('roll_number', { ascending: true, nullsFirst: false })
            .order('first_name', { ascending: true }),
          supabase
            .from('teachers')
            .select('*')
            .in('status', ['active', 'on_leave'])
            .order('first_name', { ascending: true }),
        ]);
        if (stuRes.error) throw stuRes.error;
        if (tchRes.error) throw tchRes.error;
        setStudents(stuRes.data ?? []);
        setTeachers(tchRes.data ?? []);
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
        setTeachers(tchRes.data ? [tchRes.data] : []);
        setMyAssignments(assignRes.data ?? []);
        setStudents(stuRes.data ?? []);
      } else if (isStudent) {
        const stuRes = await supabase
          .from('students')
          .select('*')
          .eq('profile_id', user.id)
          .maybeSingle();
        if (stuRes.error) throw stuRes.error;
        setMyStudent(stuRes.data ?? null);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to load attendance data.') });
    } finally {
      setIsLoadingMeta(false);
    }
  }, [isAdmin, isStudent, isTeacher, user.id]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  // Sections visible for marking
  const availableSections = useMemo(() => {
    if (isAdmin) return sections;
    if (isTeacher && myTeacher) {
      const assignedIds = new Set(myAssignments.map((a) => a.section_id));
      return sections.filter(
        (sec) => sec.class_teacher_id === myTeacher.id || assignedIds.has(sec.id)
      );
    }
    return sections;
  }, [isAdmin, isTeacher, myAssignments, myTeacher, sections]);

  const availableClasses = useMemo(() => {
    if (isAdmin) return classes;
    const classIds = new Set(availableSections.map((s) => s.class_id));
    return classes.filter((c) => classIds.has(c.id));
  }, [availableSections, classes, isAdmin]);

  // Auto-select first class/section
  useEffect(() => {
    if (isStudent) return;
    if (!classFilter && availableClasses.length > 0) {
      setClassFilter(availableClasses[0].id);
    }
  }, [availableClasses, classFilter, isStudent]);

  const filteredSections = useMemo(
    () => availableSections.filter((s) => s.class_id === classFilter),
    [availableSections, classFilter]
  );

  useEffect(() => {
    if (isStudent) return;
    if (filteredSections.length > 0) {
      if (!filteredSections.some((s) => s.id === sectionFilter)) {
        setSectionFilter(filteredSections[0].id);
      }
    } else {
      setSectionFilter('');
    }
  }, [filteredSections, isStudent, sectionFilter]);

  const isClassTeacherOfSelectedSection = useMemo(() => {
    if (isAdmin) return true;
    if (!isTeacher || !myTeacher || !sectionFilter) return false;
    const sec = sections.find((s) => s.id === sectionFilter);
    if (sec?.class_teacher_id === myTeacher.id) return true;
    return myAssignments.some(
      (a) => a.section_id === sectionFilter && a.is_class_teacher && a.is_active
    );
  }, [isAdmin, isTeacher, myAssignments, myTeacher, sectionFilter, sections]);

  const availableSubjectsForSection = useMemo(() => {
    if (!classFilter) return [];
    const classSubjects = subjects.filter((s) => !s.class_id || s.class_id === classFilter);
    if (isAdmin) return classSubjects;
    if (isTeacher) {
      const assignedSubIds = new Set(
        myAssignments
          .filter((a) => a.section_id === sectionFilter && a.subject_id)
          .map((a) => a.subject_id as string)
      );
      return classSubjects.filter((s) => assignedSubIds.has(s.id));
    }
    return classSubjects;
  }, [classFilter, isAdmin, isTeacher, myAssignments, sectionFilter, subjects]);

  const canMarkSelected = useMemo(() => {
    if (isAdmin) return true;
    if (!isTeacher) return false;
    if (!subjectFilter) return isClassTeacherOfSelectedSection;
    return availableSubjectsForSection.some((s) => s.id === subjectFilter);
  }, [availableSubjectsForSection, isAdmin, isClassTeacherOfSelectedSection, isTeacher, subjectFilter]);

  // If teacher is not class teacher but has subject assignments, auto-select first subject
  useEffect(() => {
    if (!isTeacher || !sectionFilter) return;
    if (!isClassTeacherOfSelectedSection && !subjectFilter && availableSubjectsForSection.length > 0) {
      setSubjectFilter(availableSubjectsForSection[0].id);
    }
  }, [availableSubjectsForSection, isClassTeacherOfSelectedSection, isTeacher, sectionFilter, subjectFilter]);

  const sectionStudents = useMemo(
    () => students.filter((s) => s.section_id === sectionFilter),
    [sectionFilter, students]
  );

  // Load Student Attendance for selected date/section/subject
  const loadStudentAttendance = useCallback(async () => {
    if (isStudent) return;
    if (!sectionFilter || !selectedDate) {
      setStudentAttendanceRows([]);
      setStudentDrafts({});
      return;
    }

    setIsLoadingRecords(true);
    try {
      const supabase = getSupabaseClient();
      let query = supabase
        .from('student_attendance')
        .select('*')
        .eq('section_id', sectionFilter)
        .eq('attendance_date', selectedDate);

      if (subjectFilter) {
        query = query.eq('subject_id', subjectFilter);
      } else {
        query = query.is('subject_id', null);
      }

      const { data, error } = await query;
      if (error) throw error;

      const rows = data ?? [];
      setStudentAttendanceRows(rows);

      const byStudent = new Map(rows.map((r) => [r.student_id, r]));
      const nextDrafts: Record<string, StudentDraft> = {};
      for (const stu of students.filter((s) => s.section_id === sectionFilter)) {
        const existing = byStudent.get(stu.id);
        nextDrafts[stu.id] = {
          existingId: existing?.id,
          status: existing?.status ?? 'present',
          remarks: existing?.remarks ?? '',
        };
      }
      setStudentDrafts(nextDrafts);
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to load student attendance.') });
    } finally {
      setIsLoadingRecords(false);
    }
  }, [isStudent, sectionFilter, selectedDate, students, subjectFilter]);

  // Load Teacher Attendance for selected date
  const loadTeacherAttendance = useCallback(async () => {
    if (isStudent) return;
    if (!selectedDate) {
      setTeacherAttendanceRows([]);
      setTeacherDrafts({});
      return;
    }

    setIsLoadingRecords(true);
    try {
      const supabase = getSupabaseClient();
      let query = supabase
        .from('teacher_attendance')
        .select('*')
        .order('attendance_date', { ascending: false });

      if (isAdmin) {
        query = query.eq('attendance_date', selectedDate);
      } else if (myTeacher) {
        query = query.eq('teacher_id', myTeacher.id).limit(60);
      }

      const { data, error } = await query;
      if (error) throw error;

      const rows = data ?? [];
      setTeacherAttendanceRows(rows);

      if (isAdmin) {
        const byTeacher = new Map(rows.map((r) => [r.teacher_id, r]));
        const nextDrafts: Record<string, TeacherDraft> = {};
        for (const tch of teachers) {
          const existing = byTeacher.get(tch.id);
          nextDrafts[tch.id] = {
            existingId: existing?.id,
            status: existing?.status ?? 'present',
            check_in_time: existing?.check_in_time?.slice(0, 5) ?? '',
            check_out_time: existing?.check_out_time?.slice(0, 5) ?? '',
            remarks: existing?.remarks ?? '',
          };
        }
        setTeacherDrafts(nextDrafts);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to load teacher attendance.') });
    } finally {
      setIsLoadingRecords(false);
    }
  }, [isAdmin, isStudent, myTeacher, selectedDate, teachers]);

  // Load Student own attendance history
  const loadOwnAttendance = useCallback(async () => {
    if (!isStudent || !myStudent) {
      setOwnHistory([]);
      return;
    }
    setIsLoadingRecords(true);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('student_attendance')
        .select('*')
        .eq('student_id', myStudent.id)
        .order('attendance_date', { ascending: false });

      if (error) throw error;
      setOwnHistory(data ?? []);
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to load attendance history.') });
    } finally {
      setIsLoadingRecords(false);
    }
  }, [isStudent, myStudent]);

  useEffect(() => {
    if (isLoadingMeta) return;
    if (isStudent) {
      void loadOwnAttendance();
    } else if (activeTab === 'students') {
      void loadStudentAttendance();
    } else {
      void loadTeacherAttendance();
    }
  }, [activeTab, isLoadingMeta, isStudent, loadOwnAttendance, loadStudentAttendance, loadTeacherAttendance]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  // Filtered students for marking grid
  const visibleStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sectionStudents;
    return sectionStudents.filter(
      (s) =>
        fullName(s.first_name, s.last_name).toLowerCase().includes(q) ||
        (s.roll_number ?? '').toLowerCase().includes(q) ||
        s.admission_number.toLowerCase().includes(q)
    );
  }, [searchQuery, sectionStudents]);

  const visibleTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (tch) =>
        fullName(tch.first_name, tch.last_name).toLowerCase().includes(q) ||
        tch.employee_code.toLowerCase().includes(q) ||
        (tch.department ?? '').toLowerCase().includes(q)
    );
  }, [searchQuery, teachers]);

  // Summary stats for Student marking grid
  const studentSummary = useMemo(() => {
    const counts = { total: sectionStudents.length, present: 0, absent: 0, late: 0, other: 0 };
    let weighted = 0;
    for (const stu of sectionStudents) {
      const status = studentDrafts[stu.id]?.status ?? 'present';
      if (status === 'present') counts.present += 1;
      else if (status === 'absent') counts.absent += 1;
      else if (status === 'late') counts.late += 1;
      else counts.other += 1;
      weighted += attendanceWeight(status);
    }
    const rate = counts.total > 0 ? Math.round((weighted / counts.total) * 100) : 0;
    const savedCount = studentAttendanceRows.length;
    return { ...counts, rate, savedCount };
  }, [sectionStudents, studentAttendanceRows.length, studentDrafts]);

  // Summary stats for Teacher marking grid (admin)
  const teacherSummary = useMemo(() => {
    const counts = { total: teachers.length, present: 0, absent: 0, late: 0, other: 0 };
    let weighted = 0;
    for (const tch of teachers) {
      const status = teacherDrafts[tch.id]?.status ?? 'present';
      if (status === 'present') counts.present += 1;
      else if (status === 'absent') counts.absent += 1;
      else if (status === 'late') counts.late += 1;
      else counts.other += 1;
      weighted += attendanceWeight(status);
    }
    const rate = counts.total > 0 ? Math.round((weighted / counts.total) * 100) : 0;
    return { ...counts, rate, savedCount: teacherAttendanceRows.length };
  }, [teacherAttendanceRows.length, teacherDrafts, teachers]);

  // Summary stats for Student self-view
  const filteredOwnHistory = useMemo(() => {
    if (!ownMonthFilter) return ownHistory;
    return ownHistory.filter((r) => r.attendance_date.startsWith(ownMonthFilter));
  }, [ownHistory, ownMonthFilter]);

  const ownSummary = useMemo(() => {
    const counts = { total: filteredOwnHistory.length, present: 0, absent: 0, late: 0, other: 0 };
    let weighted = 0;
    for (const row of filteredOwnHistory) {
      if (row.status === 'present') counts.present += 1;
      else if (row.status === 'absent') counts.absent += 1;
      else if (row.status === 'late') counts.late += 1;
      else counts.other += 1;
      weighted += attendanceWeight(row.status);
    }
    const rate = counts.total > 0 ? Math.round((weighted / counts.total) * 100) : 0;
    return { ...counts, rate };
  }, [filteredOwnHistory]);

  const handleMarkAllStudents = (status: AttendanceStatus) => {
    setStudentDrafts((prev) => {
      const next = { ...prev };
      for (const stu of sectionStudents) {
        next[stu.id] = {
          existingId: prev[stu.id]?.existingId,
          status,
          remarks: prev[stu.id]?.remarks ?? '',
        };
      }
      return next;
    });
  };

  const handleMarkAllTeachers = (status: AttendanceStatus) => {
    setTeacherDrafts((prev) => {
      const next = { ...prev };
      for (const tch of teachers) {
        next[tch.id] = {
          existingId: prev[tch.id]?.existingId,
          status,
          check_in_time: prev[tch.id]?.check_in_time ?? '',
          check_out_time: prev[tch.id]?.check_out_time ?? '',
          remarks: prev[tch.id]?.remarks ?? '',
        };
      }
      return next;
    });
  };

  const handleSaveStudentAttendance = async () => {
    if (!schoolId || !activeSession || !classFilter || !sectionFilter || sectionStudents.length === 0) {
      return;
    }
    if (!canMarkSelected) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'आपको इस सेक्शन/विषय की उपस्थिति दर्ज करने की अनुमति नहीं है।'
            : 'You do not have permission to mark attendance for this section/subject.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      const supabase = getSupabaseClient();
      const toInsert = [];
      const toUpdate = [];

      for (const stu of sectionStudents) {
        const draft = studentDrafts[stu.id] ?? { status: 'present' as AttendanceStatus, remarks: '' };
        if (draft.existingId) {
          toUpdate.push({
            id: draft.existingId,
            status: draft.status,
            remarks: emptyToNull(draft.remarks),
            marked_by: user.id,
          });
        } else {
          toInsert.push({
            school_id: schoolId,
            academic_session_id: activeSession.id,
            student_id: stu.id,
            class_id: classFilter,
            section_id: sectionFilter,
            subject_id: emptyToNull(subjectFilter),
            attendance_date: selectedDate,
            status: draft.status,
            remarks: emptyToNull(draft.remarks),
            marked_by: user.id,
          });
        }
      }

      if (toInsert.length > 0) {
        const { error } = await supabase.from('student_attendance').insert(toInsert);
        if (error) throw error;
      }

      for (const item of toUpdate) {
        const { error } = await supabase
          .from('student_attendance')
          .update({ status: item.status, remarks: item.remarks, marked_by: item.marked_by })
          .eq('id', item.id);
        if (error) throw error;
      }

      setFeedback({
        type: 'success',
        message:
          language === 'hi'
            ? `${formatDateShort(selectedDate, 'hi')} के लिए ${sectionStudents.length} छात्रों की उपस्थिति सहेजी गई।`
            : `Saved attendance for ${sectionStudents.length} student(s) on ${formatDateShort(selectedDate, 'en')}.`,
      });
      await loadStudentAttendance();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to save attendance.') });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveTeacherAttendance = async () => {
    if (!isAdmin || !schoolId || !activeSession || teachers.length === 0) return;

    setIsSaving(true);
    setFeedback(null);

    try {
      const supabase = getSupabaseClient();
      const rows = teachers.map((tch) => {
        const draft = teacherDrafts[tch.id] ?? {
          status: 'present' as AttendanceStatus,
          check_in_time: '',
          check_out_time: '',
          remarks: '',
        };
        return {
          school_id: schoolId,
          academic_session_id: activeSession.id,
          teacher_id: tch.id,
          attendance_date: selectedDate,
          status: draft.status,
          check_in_time: emptyToNull(draft.check_in_time),
          check_out_time: emptyToNull(draft.check_out_time),
          remarks: emptyToNull(draft.remarks),
          marked_by: user.id,
        };
      });

      const { error } = await supabase
        .from('teacher_attendance')
        .upsert(rows, { onConflict: 'teacher_id,attendance_date' });
      if (error) throw error;

      setFeedback({
        type: 'success',
        message:
          language === 'hi'
            ? `${formatDateShort(selectedDate, 'hi')} के लिए ${teachers.length} शिक्षकों की उपस्थिति सहेजी गई।`
            : `Saved attendance for ${teachers.length} teacher(s) on ${formatDateShort(selectedDate, 'en')}.`,
      });
      await loadTeacherAttendance();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to save teacher attendance.') });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRecord = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);
    setFeedback(null);

    try {
      const supabase = getSupabaseClient();
      const table = deleteTarget.type === 'student' ? 'student_attendance' : 'teacher_attendance';
      const { error } = await supabase.from(table).delete().eq('id', deleteTarget.id);
      if (error) throw error;

      setFeedback({
        type: 'success',
        message:
          language === 'hi'
            ? `${deleteTarget.label} का उपस्थिति रिकॉर्ड हटाया गया।`
            : `Deleted attendance record for ${deleteTarget.label}.`,
      });
      setDeleteTarget(null);
      if (deleteTarget.type === 'student') await loadStudentAttendance();
      else await loadTeacherAttendance();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to delete attendance record.') });
    } finally {
      setIsSaving(false);
    }
  };

  if (isSchoolLoading || isLoadingMeta) {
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
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-navy-900 sm:text-2xl">
            {language === 'hi' ? 'उपस्थिति प्रबंधन' : 'Attendance Management'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            {isStudent
              ? language === 'hi'
                ? 'अपनी दैनिक उपस्थिति और मासिक सारांश देखें।'
                : 'View your daily attendance history and monthly summary.'
              : language === 'hi'
                ? 'कक्षा-वार दैनिक छात्र एवं शिक्षक उपस्थिति दर्ज और ट्रैक करें।'
                : 'Mark and track daily class-wise student and teacher attendance.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void loadMeta();
              if (isStudent) void loadOwnAttendance();
              else if (activeTab === 'students') void loadStudentAttendance();
              else void loadTeacherAttendance();
            }}
            className="btn-secondary"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Student Read-Only Portal */}
      {isStudent ? (
        <div className="space-y-5">
          {!myStudent ? (
            <EmptyState
              icon={CalendarCheck}
              title={language === 'hi' ? 'छात्र रिकॉर्ड लिंक नहीं है' : 'Student Record Not Linked'}
              description={
                language === 'hi'
                  ? 'कृपया अपने स्कूल एडमिन से अपने खाते को छात्र प्रोफ़ाइल से जोड़ने का अनुरोध करें।'
                  : 'Your account is not linked to an active student record yet. Please contact your school administrator.'
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <SummaryCard
                  label={language === 'hi' ? 'कुल दिन' : 'Total Marked'}
                  value={ownSummary.total}
                  tone="navy"
                  icon={CalendarCheck}
                />
                <SummaryCard
                  label={language === 'hi' ? 'उपस्थित' : 'Present'}
                  value={ownSummary.present}
                  tone="emerald"
                  icon={CheckCircle2}
                />
                <SummaryCard
                  label={language === 'hi' ? 'अनुपस्थित' : 'Absent'}
                  value={ownSummary.absent}
                  tone="rose"
                  icon={XCircle}
                />
                <SummaryCard
                  label={language === 'hi' ? 'विलंब' : 'Late'}
                  value={ownSummary.late}
                  tone="amber"
                  icon={Clock}
                />
                <SummaryCard
                  label={language === 'hi' ? 'उपस्थिति दर' : 'Attendance Rate'}
                  value={`${ownSummary.rate}%`}
                  tone="sky"
                  icon={UserCheck}
                />
              </div>

              <div className="school-card overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold text-navy-900">
                      {language === 'hi' ? 'उपस्थिति इतिहास' : 'Attendance History'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {classMap.get(myStudent.class_id)?.name ?? '—'} •{' '}
                      {sectionMap.get(myStudent.section_id)?.name ?? '—'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="month"
                      value={ownMonthFilter}
                      onChange={(e) => setOwnMonthFilter(e.target.value)}
                      className="input-field w-auto py-2 text-xs"
                      aria-label={language === 'hi' ? 'महीना चुनें' : 'Filter month'}
                    />
                    {ownMonthFilter && (
                      <button
                        type="button"
                        onClick={() => setOwnMonthFilter('')}
                        className="btn-secondary py-2 text-xs"
                      >
                        {t.common.all}
                      </button>
                    )}
                  </div>
                </div>

                {isLoadingRecords ? (
                  <div className="flex justify-center py-12">
                    <Loader2 className="h-6 w-6 animate-spin text-navy-600" />
                  </div>
                ) : filteredOwnHistory.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={CalendarCheck}
                      title={language === 'hi' ? 'कोई उपस्थिति रिकॉर्ड नहीं' : 'No attendance records found'}
                      description={
                        language === 'hi'
                          ? 'चुनी गई अवधि में आपकी उपस्थिति अभी दर्ज नहीं हुई है।'
                          : 'No attendance entries have been recorded for the selected period.'
                      }
                      compact
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[540px] text-left text-sm">
                      <thead className="bg-surface-muted/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3">{language === 'hi' ? 'दिनांक' : 'Date'}</th>
                          <th className="px-5 py-3">{language === 'hi' ? 'प्रकार' : 'Type'}</th>
                          <th className="px-5 py-3">{t.common.status}</th>
                          <th className="px-5 py-3">{language === 'hi' ? 'टिप्पणी' : 'Remarks'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredOwnHistory.map((row) => {
                          const meta = ATTENDANCE_LABELS[row.status];
                          const subj = row.subject_id ? subjectMap.get(row.subject_id) : null;
                          return (
                            <tr key={row.id} className="hover:bg-slate-50/60">
                              <td className="px-5 py-3 font-medium text-navy-900">
                                {formatDateShort(row.attendance_date, language)}
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-600">
                                {subj ? subj.name : language === 'hi' ? 'दैनिक' : 'Daily'}
                              </td>
                              <td className="px-5 py-3">
                                <StatusBadge
                                  label={language === 'hi' ? meta.hi : meta.en}
                                  tone={meta.tone}
                                />
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-500">
                                {row.remarks || '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Admin & Teacher Workspace */
        <div className="space-y-5">
          {/* Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
            <button
              type="button"
              onClick={() => {
                setActiveTab('students');
                setSearchQuery('');
              }}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
                activeTab === 'students'
                  ? 'bg-navy-800 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-navy-900'
              )}
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              <span>{language === 'hi' ? 'छात्र उपस्थिति' : 'Student Attendance'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('teachers');
                setSearchQuery('');
              }}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
                activeTab === 'teachers'
                  ? 'bg-navy-800 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-navy-900'
              )}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>
                {isAdmin
                  ? language === 'hi'
                    ? 'शिक्षक उपस्थिति'
                    : 'Teacher Attendance'
                  : language === 'hi'
                    ? 'मेरी उपस्थिति'
                    : 'My Attendance'}
              </span>
            </button>
          </div>

          {activeTab === 'students' ? (
            <div className="space-y-5">
              {/* Filters */}
              <div className="school-card p-4 sm:p-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {language === 'hi' ? 'दिनांक' : 'Date'}
                    </label>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="input-field py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {language === 'hi' ? 'कक्षा' : 'Class'}
                    </label>
                    <select
                      value={classFilter}
                      onChange={(e) => {
                        setClassFilter(e.target.value);
                        setSubjectFilter('');
                      }}
                      className="input-field py-2"
                    >
                      <option value="">{language === 'hi' ? 'कक्षा चुनें' : 'Select Class'}</option>
                      {availableClasses.map((cls) => (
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
                      value={sectionFilter}
                      onChange={(e) => {
                        setSectionFilter(e.target.value);
                        setSubjectFilter('');
                      }}
                      className="input-field py-2"
                      disabled={filteredSections.length === 0}
                    >
                      <option value="">{language === 'hi' ? 'सेक्शन चुनें' : 'Select Section'}</option>
                      {filteredSections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sec.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {language === 'hi' ? 'विषय (वैकल्पिक)' : 'Subject (Optional)'}
                    </label>
                    <select
                      value={subjectFilter}
                      onChange={(e) => setSubjectFilter(e.target.value)}
                      className="input-field py-2"
                    >
                      <option value="">
                        {language === 'hi' ? 'दैनिक उपस्थिति (सभी)' : 'Daily Attendance'}
                      </option>
                      {availableSubjectsForSection.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.name} ({sub.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {t.common.search}
                    </label>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={language === 'hi' ? 'नाम या रोल नं.' : 'Name or roll no.'}
                        className="input-field py-2 pl-9"
                      />
                    </div>
                  </div>
                </div>

                {isTeacher && !canMarkSelected && sectionFilter && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {language === 'hi'
                        ? 'दैनिक उपस्थिति केवल कक्षा शिक्षक दर्ज कर सकते हैं। विषय-वार उपस्थिति दर्ज करने के लिए अपना आवंटित विषय चुनें।'
                        : 'Only the class teacher can mark daily attendance. Select an assigned subject above to mark subject-wise attendance.'}
                    </span>
                  </div>
                )}
              </div>

              {/* Live Summary Stats */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <SummaryCard
                  label={language === 'hi' ? 'कुल छात्र' : 'Total Students'}
                  value={studentSummary.total}
                  tone="navy"
                  icon={Users}
                />
                <SummaryCard
                  label={language === 'hi' ? 'उपस्थित' : 'Present'}
                  value={studentSummary.present}
                  tone="emerald"
                  icon={CheckCircle2}
                />
                <SummaryCard
                  label={language === 'hi' ? 'अनुपस्थित' : 'Absent'}
                  value={studentSummary.absent}
                  tone="rose"
                  icon={XCircle}
                />
                <SummaryCard
                  label={language === 'hi' ? 'विलंब' : 'Late'}
                  value={studentSummary.late}
                  tone="amber"
                  icon={Clock}
                />
                <SummaryCard
                  label={language === 'hi' ? 'उपस्थिति दर' : 'Rate'}
                  value={`${studentSummary.rate}%`}
                  tone="sky"
                  icon={UserCheck}
                />
              </div>

              {/* Student Marking Grid */}
              <div className="school-card overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-navy-900">
                      {language === 'hi' ? 'उपस्थिति रजिस्टर' : 'Attendance Register'}
                    </h3>
                    {studentSummary.savedCount > 0 ? (
                      <StatusBadge
                        label={
                          language === 'hi'
                            ? `${studentSummary.savedCount} सहेजे गए`
                            : `${studentSummary.savedCount} Saved`
                        }
                        tone="emerald"
                      />
                    ) : (
                      <StatusBadge
                        label={language === 'hi' ? 'अभी सहेजा नहीं गया' : 'Not Saved Yet'}
                        tone="amber"
                      />
                    )}
                  </div>

                  {canMarkSelected && sectionStudents.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleMarkAllStudents('present')}
                        className="btn-secondary py-2 text-xs"
                      >
                        <CheckCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        <span>{language === 'hi' ? 'सभी उपस्थित' : 'Mark All Present'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveStudentAttendance()}
                        disabled={isSaving || !activeSession}
                        className="btn-primary py-2 text-xs"
                      >
                        {isSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{language === 'hi' ? 'उपस्थिति सहेजें' : 'Save Attendance'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {availableClasses.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={CalendarCheck}
                      title={
                        language === 'hi' ? 'कोई कक्षा उपलब्ध नहीं' : 'No classes available'
                      }
                      description={
                        isAdmin
                          ? language === 'hi'
                            ? 'उपस्थिति दर्ज करने से पहले शिक्षण कार्य में कक्षाएं और सेक्शन बनाएं।'
                            : 'Create classes and sections in Academics before marking attendance.'
                          : language === 'hi'
                            ? 'आपको अभी तक कोई कक्षा या सेक्शन आवंटित नहीं किया गया है।'
                            : 'No classes or sections have been assigned to you yet.'
                      }
                      action={
                        isAdmin ? (
                          <Link to="/app/academics" className="btn-primary">
                            {language === 'hi' ? 'शिक्षण कार्य खोलें' : 'Open Academics'}
                          </Link>
                        ) : undefined
                      }
                      compact
                    />
                  </div>
                ) : isLoadingRecords ? (
                  <div className="flex justify-center py-12">
                    <Loader2 className="h-6 w-6 animate-spin text-navy-600" />
                  </div>
                ) : visibleStudents.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={Users}
                      title={
                        language === 'hi' ? 'इस सेक्शन में कोई छात्र नहीं' : 'No students found'
                      }
                      description={
                        language === 'hi'
                          ? 'चयनित सेक्शन में सक्रिय छात्र जोड़ें या खोज फ़िल्टर बदलें।'
                          : 'Enroll active students in this section or adjust your search filter.'
                      }
                      compact
                    />
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-surface-muted/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          <tr>
                            <th className="px-5 py-3">{language === 'hi' ? 'रोल' : 'Roll'}</th>
                            <th className="px-5 py-3">{language === 'hi' ? 'छात्र' : 'Student'}</th>
                            <th className="px-5 py-3">{t.common.status}</th>
                            <th className="px-5 py-3">{language === 'hi' ? 'टिप्पणी' : 'Remarks'}</th>
                            {isAdmin && (
                              <th className="px-5 py-3 text-right">{t.common.actions}</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {visibleStudents.map((stu) => {
                            const draft = studentDrafts[stu.id] ?? {
                              status: 'present' as AttendanceStatus,
                              remarks: '',
                            };
                            const stuName = fullName(stu.first_name, stu.last_name);
                            return (
                              <tr key={stu.id} className="hover:bg-slate-50/60">
                                <td className="px-5 py-3 font-mono text-xs font-semibold text-navy-700">
                                  {stu.roll_number || '—'}
                                </td>
                                <td className="px-5 py-3">
                                  <p className="font-semibold text-navy-900">{stuName}</p>
                                  <p className="text-[11px] text-slate-500">
                                    {stu.admission_number}
                                  </p>
                                </td>
                                <td className="px-5 py-3">
                                  <AttendanceToggleGroup
                                    value={draft.status}
                                    disabled={!canMarkSelected}
                                    language={language}
                                    onChange={(status) =>
                                      setStudentDrafts((prev) => ({
                                        ...prev,
                                        [stu.id]: { ...draft, status },
                                      }))
                                    }
                                  />
                                </td>
                                <td className="px-5 py-3">
                                  <input
                                    type="text"
                                    value={draft.remarks}
                                    disabled={!canMarkSelected}
                                    onChange={(e) =>
                                      setStudentDrafts((prev) => ({
                                        ...prev,
                                        [stu.id]: { ...draft, remarks: e.target.value },
                                      }))
                                    }
                                    placeholder={language === 'hi' ? 'वैकल्पिक नोट...' : 'Optional note...'}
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
                                            type: 'student',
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

                    {/* Mobile Cards */}
                    <div className="divide-y divide-slate-100 md:hidden">
                      {visibleStudents.map((stu) => {
                        const draft = studentDrafts[stu.id] ?? {
                          status: 'present' as AttendanceStatus,
                          remarks: '',
                        };
                        const stuName = fullName(stu.first_name, stu.last_name);
                        return (
                          <div key={stu.id} className="space-y-3 p-4">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-navy-900">{stuName}</p>
                                <p className="text-xs text-slate-500">
                                  {stu.roll_number ? `#${stu.roll_number} • ` : ''}
                                  {stu.admission_number}
                                </p>
                              </div>
                              {isAdmin && draft.existingId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: 'student',
                                      id: draft.existingId!,
                                      label: stuName,
                                    })
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                            <AttendanceToggleGroup
                              value={draft.status}
                              disabled={!canMarkSelected}
                              language={language}
                              onChange={(status) =>
                                setStudentDrafts((prev) => ({
                                  ...prev,
                                  [stu.id]: { ...draft, status },
                                }))
                              }
                            />
                            <input
                              type="text"
                              value={draft.remarks}
                              disabled={!canMarkSelected}
                              onChange={(e) =>
                                setStudentDrafts((prev) => ({
                                  ...prev,
                                  [stu.id]: { ...draft, remarks: e.target.value },
                                }))
                              }
                              placeholder={language === 'hi' ? 'वैकल्पिक नोट...' : 'Optional note...'}
                              className="input-field py-2 text-xs disabled:bg-slate-50"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : isAdmin ? (
            /* Admin Teacher Attendance Tab */
            <div className="space-y-5">
              <div className="school-card p-4 sm:p-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {language === 'hi' ? 'दिनांक' : 'Date'}
                    </label>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="input-field py-2"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {t.common.search}
                    </label>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={
                          language === 'hi' ? 'नाम, कोड या विभाग...' : 'Name, employee code, or department...'
                        }
                        className="input-field py-2 pl-9"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <SummaryCard
                  label={language === 'hi' ? 'कुल शिक्षक' : 'Total Teachers'}
                  value={teacherSummary.total}
                  tone="navy"
                  icon={Users}
                />
                <SummaryCard
                  label={language === 'hi' ? 'उपस्थित' : 'Present'}
                  value={teacherSummary.present}
                  tone="emerald"
                  icon={CheckCircle2}
                />
                <SummaryCard
                  label={language === 'hi' ? 'अनुपस्थित' : 'Absent'}
                  value={teacherSummary.absent}
                  tone="rose"
                  icon={XCircle}
                />
                <SummaryCard
                  label={language === 'hi' ? 'विलंब' : 'Late'}
                  value={teacherSummary.late}
                  tone="amber"
                  icon={Clock}
                />
                <SummaryCard
                  label={language === 'hi' ? 'उपस्थिति दर' : 'Rate'}
                  value={`${teacherSummary.rate}%`}
                  tone="sky"
                  icon={UserCheck}
                />
              </div>

              <div className="school-card overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-navy-900">
                      {language === 'hi' ? 'शिक्षक उपस्थिति रजिस्टर' : 'Teacher Attendance Register'}
                    </h3>
                    <StatusBadge
                      label={
                        teacherSummary.savedCount > 0
                          ? language === 'hi'
                            ? `${teacherSummary.savedCount} सहेजे गए`
                            : `${teacherSummary.savedCount} Saved`
                          : language === 'hi'
                            ? 'अभी सहेजा नहीं गया'
                            : 'Not Saved Yet'
                      }
                      tone={teacherSummary.savedCount > 0 ? 'emerald' : 'amber'}
                    />
                  </div>
                  {teachers.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleMarkAllTeachers('present')}
                        className="btn-secondary py-2 text-xs"
                      >
                        <CheckCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        <span>{language === 'hi' ? 'सभी उपस्थित' : 'Mark All Present'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveTeacherAttendance()}
                        disabled={isSaving || !activeSession}
                        className="btn-primary py-2 text-xs"
                      >
                        {isSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{language === 'hi' ? 'सहेजें' : 'Save Attendance'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {isLoadingRecords ? (
                  <div className="flex justify-center py-12">
                    <Loader2 className="h-6 w-6 animate-spin text-navy-600" />
                  </div>
                ) : visibleTeachers.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={Users}
                      title={language === 'hi' ? 'कोई शिक्षक नहीं मिला' : 'No teachers found'}
                      description={
                        language === 'hi'
                          ? 'पहले शिक्षक व स्टाफ मॉड्यूल में शिक्षक जोड़ें।'
                          : 'Add teachers in the Teachers & Staff module first.'
                      }
                      action={
                        <Link to="/app/staff" className="btn-primary">
                          {language === 'hi' ? 'स्टाफ खोलें' : 'Open Staff'}
                        </Link>
                      }
                      compact
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead className="bg-surface-muted/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3">{language === 'hi' ? 'शिक्षक' : 'Teacher'}</th>
                          <th className="px-5 py-3">{t.common.status}</th>
                          <th className="px-5 py-3">{language === 'hi' ? 'आगमन' : 'Check-in'}</th>
                          <th className="px-5 py-3">{language === 'hi' ? 'प्रस्थान' : 'Check-out'}</th>
                          <th className="px-5 py-3">{language === 'hi' ? 'टिप्पणी' : 'Remarks'}</th>
                          <th className="px-5 py-3 text-right">{t.common.actions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleTeachers.map((tch) => {
                          const draft = teacherDrafts[tch.id] ?? {
                            status: 'present' as AttendanceStatus,
                            check_in_time: '',
                            check_out_time: '',
                            remarks: '',
                          };
                          const tchName = fullName(tch.first_name, tch.last_name);
                          return (
                            <tr key={tch.id} className="hover:bg-slate-50/60">
                              <td className="px-5 py-3">
                                <p className="font-semibold text-navy-900">{tchName}</p>
                                <p className="text-[11px] text-slate-500">
                                  {tch.employee_code}
                                  {tch.department ? ` • ${tch.department}` : ''}
                                </p>
                              </td>
                              <td className="px-5 py-3">
                                <AttendanceToggleGroup
                                  value={draft.status}
                                  language={language}
                                  onChange={(status) =>
                                    setTeacherDrafts((prev) => ({
                                      ...prev,
                                      [tch.id]: { ...draft, status },
                                    }))
                                  }
                                />
                              </td>
                              <td className="px-5 py-3">
                                <input
                                  type="time"
                                  value={draft.check_in_time}
                                  onChange={(e) =>
                                    setTeacherDrafts((prev) => ({
                                      ...prev,
                                      [tch.id]: { ...draft, check_in_time: e.target.value },
                                    }))
                                  }
                                  className="input-field w-32 py-1.5 text-xs"
                                />
                              </td>
                              <td className="px-5 py-3">
                                <input
                                  type="time"
                                  value={draft.check_out_time}
                                  onChange={(e) =>
                                    setTeacherDrafts((prev) => ({
                                      ...prev,
                                      [tch.id]: { ...draft, check_out_time: e.target.value },
                                    }))
                                  }
                                  className="input-field w-32 py-1.5 text-xs"
                                />
                              </td>
                              <td className="px-5 py-3">
                                <input
                                  type="text"
                                  value={draft.remarks}
                                  onChange={(e) =>
                                    setTeacherDrafts((prev) => ({
                                      ...prev,
                                      [tch.id]: { ...draft, remarks: e.target.value },
                                    }))
                                  }
                                  placeholder={language === 'hi' ? 'वैकल्पिक...' : 'Optional...'}
                                  className="input-field py-1.5 text-xs"
                                />
                              </td>
                              <td className="px-5 py-3 text-right">
                                {draft.existingId ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTarget({
                                        type: 'teacher',
                                        id: draft.existingId!,
                                        label: tchName,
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
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Teacher Self Attendance View */
            <div className="school-card overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-4">
                <h3 className="font-display text-sm font-bold text-navy-900">
                  {language === 'hi' ? 'मेरा उपस्थिति इतिहास' : 'My Attendance History'}
                </h3>
                <p className="text-xs text-slate-500">
                  {language === 'hi'
                    ? 'प्रशासन द्वारा दर्ज की गई आपकी दैनिक उपस्थिति।'
                    : 'Your daily attendance records logged by school administration.'}
                </p>
              </div>
              {isLoadingRecords ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-navy-600" />
                </div>
              ) : teacherAttendanceRows.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={CalendarCheck}
                    title={language === 'hi' ? 'कोई उपस्थिति रिकॉर्ड नहीं' : 'No attendance records yet'}
                    description={
                      language === 'hi'
                        ? 'प्रशासन द्वारा दर्ज करने के बाद आपकी उपस्थिति यहाँ दिखाई देगी।'
                        : 'Your attendance records will appear here once marked by administration.'
                    }
                    compact
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="bg-surface-muted/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-5 py-3">{language === 'hi' ? 'दिनांक' : 'Date'}</th>
                        <th className="px-5 py-3">{t.common.status}</th>
                        <th className="px-5 py-3">{language === 'hi' ? 'आगमन' : 'Check-in'}</th>
                        <th className="px-5 py-3">{language === 'hi' ? 'प्रस्थान' : 'Check-out'}</th>
                        <th className="px-5 py-3">{language === 'hi' ? 'टिप्पणी' : 'Remarks'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {teacherAttendanceRows.map((row) => {
                        const meta = ATTENDANCE_LABELS[row.status];
                        return (
                          <tr key={row.id} className="hover:bg-slate-50/60">
                            <td className="px-5 py-3 font-medium text-navy-900">
                              {formatDateShort(row.attendance_date, language)}
                            </td>
                            <td className="px-5 py-3">
                              <StatusBadge
                                label={language === 'hi' ? meta.hi : meta.en}
                                tone={meta.tone}
                              />
                            </td>
                            <td className="px-5 py-3 text-xs text-slate-600">
                              {row.check_in_time?.slice(0, 5) || '—'}
                            </td>
                            <td className="px-5 py-3 text-xs text-slate-600">
                              {row.check_out_time?.slice(0, 5) || '—'}
                            </td>
                            <td className="px-5 py-3 text-xs text-slate-500">
                              {row.remarks || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={language === 'hi' ? 'रिकॉर्ड हटाएं?' : 'Delete Attendance Record?'}
        description={
          language === 'hi'
            ? `क्या आप ${deleteTarget?.label ?? ''} का उपस्थिति रिकॉर्ड हटाना चाहते हैं?`
            : `Are you sure you want to delete the attendance record for ${deleteTarget?.label ?? ''}?`
        }
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        isLoading={isSaving}
        onConfirm={() => void handleDeleteRecord()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  tone: 'navy' | 'emerald' | 'rose' | 'amber' | 'sky';
  icon: typeof Users;
}) {
  const styles = {
    navy: 'bg-navy-50 text-navy-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    rose: 'bg-rose-50 text-rose-700',
    amber: 'bg-amber-50 text-amber-700',
    sky: 'bg-accent-50 text-accent-700',
  };

  return (
    <div className="school-card p-3.5 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {label}
        </span>
        <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', styles[tone])}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-2 font-display text-xl font-bold text-navy-900 sm:text-2xl">{value}</p>
    </div>
  );
}

function AttendanceToggleGroup({
  value,
  disabled = false,
  language,
  onChange,
}: {
  value: AttendanceStatus;
  disabled?: boolean;
  language: 'en' | 'hi';
  onChange: (status: AttendanceStatus) => void;
}) {
  const activeStyle = (status: AttendanceStatus, active: boolean) => {
    if (!active) {
      return 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50';
    }
    if (status === 'present') return 'border-emerald-600 bg-emerald-600 text-white shadow-sm';
    if (status === 'absent') return 'border-rose-600 bg-rose-600 text-white shadow-sm';
    if (status === 'late') return 'border-amber-500 bg-amber-500 text-white shadow-sm';
    if (status === 'excused') return 'border-accent-600 bg-accent-600 text-white shadow-sm';
    return 'border-navy-700 bg-navy-700 text-white shadow-sm';
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {PRIMARY_TOGGLES.map((status) => {
        const meta = ATTENDANCE_LABELS[status];
        const active = value === status;
        return (
          <button
            key={status}
            type="button"
            disabled={disabled}
            onClick={() => onChange(status)}
            aria-pressed={active}
            className={cn(
              'min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60',
              activeStyle(status, active)
            )}
          >
            {language === 'hi' ? meta.hi : meta.en}
          </button>
        );
      })}
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as AttendanceStatus)}
        aria-label="More attendance statuses"
        className="h-[34px] rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 disabled:bg-slate-50 disabled:opacity-60"
      >
        <option value="present">{language === 'hi' ? 'उपस्थित (P)' : 'Present'}</option>
        <option value="absent">{language === 'hi' ? 'अनुपस्थित (A)' : 'Absent'}</option>
        <option value="late">{language === 'hi' ? 'विलंब (L)' : 'Late'}</option>
        <option value="excused">{language === 'hi' ? 'अवकाश (E)' : 'Excused'}</option>
        <option value="half_day">{language === 'hi' ? 'आधा दिन (H)' : 'Half Day'}</option>
      </select>
    </div>
  );
}
