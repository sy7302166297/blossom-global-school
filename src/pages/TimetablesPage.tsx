import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Clock,
  Coffee,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  User,
} from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FeedbackBanner, type FeedbackState } from '@/components/ui/FeedbackBanner';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useSchoolContext } from '@/hooks/useSchoolContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { logActivity } from '@/lib/activityLog';
import { cn } from '@/lib/cn';
import { emptyToNull, formatDbError, fullName } from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type {
  AcademicSessionRow,
  ClassRow,
  DayOfWeek,
  SectionRow,
  StudentRow,
  SubjectRow,
  TeacherAssignmentRow,
  TeacherRow,
  TimetableRow,
} from '@/types/database';

const WEEK_DAYS: DayOfWeek[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

const DAY_LABELS: Record<DayOfWeek, { en: string; hi: string; shortEn: string; shortHi: string }> = {
  monday: { en: 'Monday', hi: 'सोमवार', shortEn: 'Mon', shortHi: 'सोम' },
  tuesday: { en: 'Tuesday', hi: 'मंगलवार', shortEn: 'Tue', shortHi: 'मंगल' },
  wednesday: { en: 'Wednesday', hi: 'बुधवार', shortEn: 'Wed', shortHi: 'बुध' },
  thursday: { en: 'Thursday', hi: 'गुरुवार', shortEn: 'Thu', shortHi: 'गुरु' },
  friday: { en: 'Friday', hi: 'शुक्रवार', shortEn: 'Fri', shortHi: 'शुक्र' },
  saturday: { en: 'Saturday', hi: 'शनिवार', shortEn: 'Sat', shortHi: 'शनि' },
  sunday: { en: 'Sunday', hi: 'रविवार', shortEn: 'Sun', shortHi: 'रवि' },
};

function getTodayDayOfWeek(): DayOfWeek {
  const idx = new Date().getDay(); // 0 = Sun, 1 = Mon, ...
  const map: DayOfWeek[] = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  return map[idx] ?? 'monday';
}

function formatTime12h(timeStr: string | null | undefined): string {
  if (!timeStr) return '—';
  const [hRaw, mRaw] = timeStr.split(':');
  const h = Number(hRaw);
  const m = Number(mRaw ?? '0');
  if (!Number.isFinite(h) || !Number.isFinite(m)) return timeStr.slice(0, 5);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function suggestSlotTimes(periodNumber: number): { start: string; end: string } {
  // Default 40-min periods starting 08:30
  const baseMinutes = 8 * 60 + 30 + (Math.max(1, periodNumber) - 1) * 40;
  const endMinutes = baseMinutes + 40;
  const toTime = (total: number) => {
    const h = Math.floor(total / 60) % 24;
    const m = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };
  return { start: toTime(baseMinutes), end: toTime(endMinutes) };
}

type ViewMode = 'section' | 'teacher';

interface TeacherDisplayInfo {
  id: string;
  first_name: string;
  last_name: string | null;
  designation: string;
  photo_url: string | null;
}

const DEFAULT_PERIOD_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8];

export function TimetablesPage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const { school, schoolId, isLoading: isSchoolLoading, error: schoolError } = useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const isTeacher = user.role === 'teacher';
  const isStudent = user.role === 'student';
  const todayKey = useMemo(() => getTodayDayOfWeek(), []);

  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [teacherDirectory, setTeacherDirectory] = useState<TeacherDisplayInfo[]>([]);
  const [myTeacher, setMyTeacher] = useState<TeacherRow | null>(null);
  const [myStudent, setMyStudent] = useState<StudentRow | null>(null);
  const [myAssignments, setMyAssignments] = useState<TeacherAssignmentRow[]>([]);
  const [allSlots, setAllSlots] = useState<TimetableRow[]>([]);

  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>(isTeacher ? 'teacher' : 'section');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [mobileDay, setMobileDay] = useState<DayOfWeek>(
    todayKey === 'sunday' ? 'monday' : todayKey
  );
  const [showSunday, setShowSunday] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableRow | null>(null);
  const [form, setForm] = useState({
    class_id: '',
    section_id: '',
    day_of_week: 'monday' as DayOfWeek,
    period_number: '1',
    start_time: '08:30',
    end_time: '09:10',
    subject_id: '',
    teacher_id: '',
    room_number: '',
    is_break: false,
    notes: '',
  });

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<TimetableRow | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [sessRes, clsRes, secRes, subRes, ttRes] = await Promise.all([
        supabase
          .from('academic_sessions')
          .select('*')
          .order('is_active', { ascending: false })
          .order('start_date', { ascending: false }),
        supabase
          .from('classes')
          .select('*')
          .eq('is_active', true)
          .order('numeric_level', { ascending: true })
          .order('name', { ascending: true }),
        supabase.from('sections').select('*').eq('is_active', true).order('name', { ascending: true }),
        supabase.from('subjects').select('*').eq('is_active', true).order('name', { ascending: true }),
        supabase
          .from('timetables')
          .select('*')
          .order('day_of_week', { ascending: true })
          .order('period_number', { ascending: true }),
      ]);

      if (sessRes.error) throw sessRes.error;
      if (clsRes.error) throw clsRes.error;
      if (secRes.error) throw secRes.error;
      if (subRes.error) throw subRes.error;
      if (ttRes.error) throw ttRes.error;

      const sessRows = sessRes.data ?? [];
      const clsRows = clsRes.data ?? [];
      const secRows = secRes.data ?? [];
      const ttRows = ttRes.data ?? [];

      setSessions(sessRows);
      setClasses(clsRows);
      setSections(secRows);
      setSubjects(subRes.data ?? []);
      setAllSlots(ttRows);

      // Default session
      setSelectedSessionId((prev) => {
        if (prev && sessRows.some((s) => s.id === prev)) return prev;
        return (sessRows.find((s) => s.is_active) ?? sessRows[0])?.id ?? '';
      });

      if (isAdmin) {
        const tchRes = await supabase
          .from('teachers')
          .select('*')
          .in('status', ['active', 'on_leave'])
          .order('first_name', { ascending: true });
        if (tchRes.error) throw tchRes.error;
        const tchRows = tchRes.data ?? [];
        setTeachers(tchRows);
        setTeacherDirectory(
          tchRows.map((x) => ({
            id: x.id,
            first_name: x.first_name,
            last_name: x.last_name,
            designation: x.designation,
            photo_url: x.photo_url,
          }))
        );
        setSelectedTeacherId((prev) => {
          if (prev && tchRows.some((x) => x.id === prev)) return prev;
          return tchRows[0]?.id ?? '';
        });
      } else if (isTeacher) {
        const [tchRes, assignRes, dirRes] = await Promise.all([
          supabase.from('teachers').select('*').eq('profile_id', user.id).maybeSingle(),
          supabase.from('teacher_assignments').select('*').eq('is_active', true),
          supabase.rpc('get_school_teacher_directory'),
        ]);
        if (tchRes.error) throw tchRes.error;
        if (assignRes.error) throw assignRes.error;
        const me = tchRes.data ?? null;
        setMyTeacher(me);
        setTeachers(me ? [me] : []);
        setMyAssignments(assignRes.data ?? []);
        if (!dirRes.error && Array.isArray(dirRes.data)) {
          setTeacherDirectory(dirRes.data);
        } else if (me) {
          setTeacherDirectory([
            {
              id: me.id,
              first_name: me.first_name,
              last_name: me.last_name,
              designation: me.designation,
              photo_url: me.photo_url,
            },
          ]);
        }
        if (me) setSelectedTeacherId(me.id);
      } else if (isStudent) {
        const [stuRes, dirRes] = await Promise.all([
          supabase.from('students').select('*').eq('profile_id', user.id).maybeSingle(),
          supabase.rpc('get_school_teacher_directory'),
        ]);
        if (stuRes.error) throw stuRes.error;
        const stu = stuRes.data ?? null;
        setMyStudent(stu);
        if (!dirRes.error && Array.isArray(dirRes.data)) {
          setTeacherDirectory(dirRes.data);
        }
        if (stu) {
          setSelectedClassId(stu.class_id);
          setSelectedSectionId(stu.section_id);
        }
      }

      // Default class/section for non-student
      if (!isStudent && clsRows.length > 0) {
        setSelectedClassId((prev) => {
          if (prev && clsRows.some((c) => c.id === prev)) return prev;
          return clsRows[0]?.id ?? '';
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, isHi ? 'समय-सारणी लोड करने में त्रुटि।' : 'Failed to load timetables.'),
      });
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, isHi, isStudent, isTeacher, user.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Keep section options synced with selected class (respecting teacher assignment scoping)
  const visibleClasses = useMemo(() => {
    const bySession = selectedSessionId
      ? classes.filter((c) => c.academic_session_id === selectedSessionId)
      : classes;
    if (isAdmin) return bySession;
    if (isStudent && myStudent) {
      return bySession.filter((c) => c.id === myStudent.class_id);
    }
    if (isTeacher) {
      const assignedClassIds = new Set([
        ...myAssignments.map((a) => a.class_id),
        ...sections.filter((s) => myTeacher && s.class_teacher_id === myTeacher.id).map((s) => s.class_id),
      ]);
      return bySession.filter((c) => assignedClassIds.has(c.id));
    }
    return bySession;
  }, [classes, isAdmin, isStudent, isTeacher, myAssignments, myStudent, myTeacher, sections, selectedSessionId]);

  const visibleSectionsForClass = useMemo(() => {
    const inClass = sections.filter((s) => s.class_id === selectedClassId);
    if (isAdmin) return inClass;
    if (isStudent && myStudent) return inClass.filter((s) => s.id === myStudent.section_id);
    if (isTeacher) {
      const assignedSecIds = new Set([
        ...myAssignments.map((a) => a.section_id),
        ...sections.filter((s) => myTeacher && s.class_teacher_id === myTeacher.id).map((s) => s.id),
      ]);
      return inClass.filter((s) => assignedSecIds.has(s.id));
    }
    return inClass;
  }, [isAdmin, isStudent, isTeacher, myAssignments, myStudent, myTeacher, sections, selectedClassId]);

  useEffect(() => {
    if (isStudent) return;
    if (visibleClasses.length > 0 && !visibleClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(visibleClasses[0].id);
    }
  }, [isStudent, selectedClassId, visibleClasses]);

  useEffect(() => {
    if (isStudent) return;
    if (
      visibleSectionsForClass.length > 0 &&
      !visibleSectionsForClass.some((s) => s.id === selectedSectionId)
    ) {
      setSelectedSectionId(visibleSectionsForClass[0].id);
    } else if (visibleSectionsForClass.length === 0) {
      setSelectedSectionId('');
    }
  }, [isStudent, selectedSectionId, visibleSectionsForClass]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherMap = useMemo(
    () => new Map(teacherDirectory.map((tch) => [tch.id, tch])),
    [teacherDirectory]
  );

  const sessionSlots = useMemo(
    () =>
      selectedSessionId
        ? allSlots.filter((slot) => slot.academic_session_id === selectedSessionId)
        : allSlots,
    [allSlots, selectedSessionId]
  );

  const displayedSlots = useMemo(() => {
    if (viewMode === 'teacher') {
      const targetTeacherId = isTeacher ? myTeacher?.id : selectedTeacherId;
      if (!targetTeacherId) return [];
      return sessionSlots.filter((slot) => slot.teacher_id === targetTeacherId && !slot.is_break);
    }
    const targetSectionId = isStudent ? myStudent?.section_id : selectedSectionId;
    if (!targetSectionId) return [];
    return sessionSlots.filter((slot) => slot.section_id === targetSectionId);
  }, [isStudent, isTeacher, myStudent, myTeacher, selectedSectionId, selectedTeacherId, sessionSlots, viewMode]);

  const hasSundaySlots = useMemo(
    () => displayedSlots.some((s) => s.day_of_week === 'sunday'),
    [displayedSlots]
  );

  const activeDays = useMemo(
    () => (showSunday || hasSundaySlots ? WEEK_DAYS : WEEK_DAYS.slice(0, 6)),
    [hasSundaySlots, showSunday]
  );

  const periodNumbers = useMemo(() => {
    const set = new Set<number>(DEFAULT_PERIOD_NUMBERS);
    for (const slot of displayedSlots) set.add(slot.period_number);
    return Array.from(set).sort((a, b) => a - b);
  }, [displayedSlots]);

  // Period start/end time per row (uses saved slot timing if present, otherwise standard timing)
  const periodTimeMap = useMemo(() => {
    const map = new Map<number, { start: string; end: string }>();
    for (const pNum of periodNumbers) {
      map.set(pNum, suggestSlotTimes(pNum));
    }
    for (const slot of displayedSlots) {
      map.set(slot.period_number, { start: slot.start_time, end: slot.end_time });
    }
    return map;
  }, [displayedSlots, periodNumbers]);

  const slotLookup = useMemo(() => {
    const map = new Map<string, TimetableRow>();
    for (const slot of displayedSlots) {
      map.set(`${slot.day_of_week}-${slot.period_number}`, slot);
    }
    return map;
  }, [displayedSlots]);

  // Summary metrics
  const totalWeeklyPeriods = displayedSlots.filter((s) => !s.is_break).length;
  const totalBreaks = displayedSlots.filter((s) => s.is_break).length;
  const uniqueSubjectsCount = new Set(
    displayedSlots.filter((s) => !s.is_break && s.subject_id).map((s) => s.subject_id)
  ).size;

  // Client-side teacher conflict detection inside modal
  const teacherConflictSlot = useMemo(() => {
    if (!formOpen || form.is_break || !form.teacher_id || !selectedSessionId) return null;
    const pNum = Number(form.period_number);
    if (!Number.isFinite(pNum) || pNum <= 0) return null;
    return (
      sessionSlots.find(
        (slot) =>
          slot.id !== editingSlot?.id &&
          !slot.is_break &&
          slot.teacher_id === form.teacher_id &&
          slot.day_of_week === form.day_of_week &&
          slot.period_number === pNum
      ) ?? null
    );
  }, [editingSlot?.id, form.day_of_week, form.is_break, form.period_number, form.teacher_id, formOpen, sessionSlots, selectedSessionId]);

  const formSections = useMemo(
    () => sections.filter((s) => s.class_id === form.class_id),
    [form.class_id, sections]
  );

  const formSubjects = useMemo(
    () => subjects.filter((s) => !s.class_id || s.class_id === form.class_id),
    [form.class_id, subjects]
  );

  const openCreateModal = (preset?: { day?: DayOfWeek; period?: number }) => {
    const targetClassId = selectedClassId || visibleClasses[0]?.id || '';
    const targetSectionId =
      selectedSectionId || sections.find((s) => s.class_id === targetClassId)?.id || '';
    const nextPeriod =
      preset?.period ??
      (periodNumbers.length > 0 ? Math.max(...periodNumbers) + 1 : 1);
    const existingTime = periodTimeMap.get(nextPeriod);
    const suggested = existingTime
      ? { start: existingTime.start.slice(0, 5), end: existingTime.end.slice(0, 5) }
      : suggestSlotTimes(nextPeriod);

    setEditingSlot(null);
    setForm({
      class_id: targetClassId,
      section_id: targetSectionId,
      day_of_week: preset?.day ?? (todayKey === 'sunday' ? 'monday' : todayKey),
      period_number: String(nextPeriod),
      start_time: suggested.start,
      end_time: suggested.end,
      subject_id: '',
      teacher_id: viewMode === 'teacher' ? selectedTeacherId : '',
      room_number: sectionMap.get(targetSectionId)?.room_number ?? '',
      is_break: false,
      notes: '',
    });
    setFormOpen(true);
  };

  const openEditModal = (slot: TimetableRow) => {
    setEditingSlot(slot);
    setForm({
      class_id: slot.class_id,
      section_id: slot.section_id,
      day_of_week: slot.day_of_week,
      period_number: String(slot.period_number),
      start_time: slot.start_time.slice(0, 5),
      end_time: slot.end_time.slice(0, 5),
      subject_id: slot.subject_id ?? '',
      teacher_id: slot.teacher_id ?? '',
      room_number: slot.room_number ?? '',
      is_break: slot.is_break,
      notes: slot.notes ?? '',
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!schoolId || !selectedSessionId) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'कृपया पहले एक विद्यालय और सक्रिय शैक्षणिक सत्र चुनें।'
          : 'Please ensure a school and academic session are configured first.',
      });
      return;
    }

    const periodNum = Number(form.period_number);
    if (!Number.isInteger(periodNum) || periodNum <= 0) {
      setFeedback({
        type: 'error',
        message: isHi ? 'पीरियड संख्या 1 या अधिक होनी चाहिए।' : 'Period number must be 1 or greater.',
      });
      return;
    }
    if (!form.class_id || !form.section_id) {
      setFeedback({
        type: 'error',
        message: isHi ? 'कृपया कक्षा और सेक्शन चुनें।' : 'Please select a class and section.',
      });
      return;
    }
    if (!form.start_time || !form.end_time || form.end_time <= form.start_time) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'समाप्ति समय प्रारंभ समय से बाद का होना चाहिए।'
          : 'End time must be later than start time.',
      });
      return;
    }
    if (teacherConflictSlot) {
      const conflictCls = classMap.get(teacherConflictSlot.class_id)?.name ?? '';
      const conflictSec = sectionMap.get(teacherConflictSlot.section_id)?.name ?? '';
      setFeedback({
        type: 'error',
        message: isHi
          ? `यह शिक्षक पहले से ही ${DAY_LABELS[form.day_of_week].hi} पीरियड ${periodNum} में ${conflictCls} ${conflictSec} को पढ़ा रहे हैं।`
          : `Teacher conflict: already assigned to ${conflictCls} ${conflictSec} on ${DAY_LABELS[form.day_of_week].en}, Period ${periodNum}.`,
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        school_id: schoolId,
        academic_session_id: selectedSessionId,
        class_id: form.class_id,
        section_id: form.section_id,
        subject_id: form.is_break ? null : emptyToNull(form.subject_id),
        teacher_id: form.is_break ? null : emptyToNull(form.teacher_id),
        day_of_week: form.day_of_week,
        period_number: periodNum,
        start_time: form.start_time,
        end_time: form.end_time,
        room_number: emptyToNull(form.room_number),
        is_break: form.is_break,
        notes: emptyToNull(form.notes),
      };

      const clsName = classMap.get(form.class_id)?.name ?? '';
      const secName = sectionMap.get(form.section_id)?.name ?? '';

      if (editingSlot) {
        const { error } = await supabase
          .from('timetables')
          .update(payload)
          .eq('id', editingSlot.id);
        if (error) throw error;

        void logActivity({
          user,
          schoolId,
          action: 'update',
          entityType: 'timetables',
          entityId: editingSlot.id,
          description: `Updated timetable slot (${DAY_LABELS[form.day_of_week].en} P${periodNum}) for ${clsName} - ${secName}`,
          metadata: { day: form.day_of_week, period_number: periodNum, is_break: form.is_break },
        });
        setFeedback({
          type: 'success',
          message: isHi ? 'समय-सारणी स्लॉट अपडेट किया गया।' : 'Timetable period updated successfully.',
        });
      } else {
        const { data, error } = await supabase
          .from('timetables')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;

        void logActivity({
          user,
          schoolId,
          action: 'create',
          entityType: 'timetables',
          entityId: data?.id ?? null,
          description: `Added timetable slot (${DAY_LABELS[form.day_of_week].en} P${periodNum}) for ${clsName} - ${secName}`,
          metadata: { day: form.day_of_week, period_number: periodNum, is_break: form.is_break },
        });
        setFeedback({
          type: 'success',
          message: isHi ? 'नया समय-सारणी स्लॉट जोड़ा गया।' : 'Timetable period added successfully.',
        });
      }

      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, isHi ? 'सहेजने में विफल।' : 'Failed to save timetable slot.'),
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
      const { error } = await supabase.from('timetables').delete().eq('id', deleteTarget.id);
      if (error) throw error;

      const clsName = classMap.get(deleteTarget.class_id)?.name ?? '';
      const secName = sectionMap.get(deleteTarget.section_id)?.name ?? '';
      void logActivity({
        user,
        schoolId,
        action: 'delete',
        entityType: 'timetables',
        entityId: deleteTarget.id,
        description: `Deleted timetable slot (${DAY_LABELS[deleteTarget.day_of_week].en} P${deleteTarget.period_number}) for ${clsName} - ${secName}`,
      });
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        message: isHi ? 'समय-सारणी स्लॉट हटा दिया गया।' : 'Timetable period removed.',
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, isHi ? 'हटाने में विफल।' : 'Failed to delete timetable slot.'),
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

  const activeClassObj = classMap.get(selectedClassId);
  const activeSectionObj = sectionMap.get(selectedSectionId);
  const activeTeacherObj = teachers.find(
    (tch) => tch.id === (isTeacher ? myTeacher?.id ?? '' : selectedTeacherId)
  );

  const printSubtitle =
    viewMode === 'teacher'
      ? activeTeacherObj
        ? `${fullName(activeTeacherObj.first_name, activeTeacherObj.last_name)} (${activeTeacherObj.employee_code})`
        : ''
      : activeClassObj && activeSectionObj
        ? `${activeClassObj.name} — ${activeSectionObj.name}`
        : '';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={t.common.liveTag} tone="emerald" />
            {!isAdmin && <StatusBadge label={t.common.readOnly} tone="slate" />}
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-navy-900">
            {isHi ? 'साप्ताहिक समय-सारणी' : 'Weekly Timetables'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin
              ? isHi
                ? 'कक्षा और सेक्शन के अनुसार साप्ताहिक पीरियड प्रबंधित करें (शिक्षक टकराव जांच सहित)।'
                : 'Manage class and section-wise weekly schedules with automatic teacher conflict detection.'
              : isTeacher
                ? isHi
                  ? 'अपनी शिक्षण समय-सारणी और आवंटित कक्षाओं का शेड्यूल देखें।'
                  : 'View your teaching schedule and assigned class timetables.'
                : isHi
                  ? 'अपनी कक्षा और सेक्शन की साप्ताहिक समय-सारणी देखें।'
                  : 'View your class and section weekly schedule.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            disabled={displayedSlots.length === 0}
            className="btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>{isHi ? 'प्रिंट' : 'Print'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="btn-secondary px-3.5 py-2 text-xs"
          >
            <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              disabled={visibleClasses.length === 0 || visibleSectionsForClass.length === 0}
              className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{isHi ? 'पीरियड जोड़ें' : 'Add Period'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Print-only Header */}
      <div className="hidden print:block print:mb-4">
        <h1 className="font-display text-xl font-bold text-navy-900">
          {school?.name ?? t.brand.name} — {isHi ? 'साप्ताहिक समय-सारणी' : 'Weekly Timetable'}
        </h1>
        {printSubtitle && <p className="text-sm text-slate-600">{printSubtitle}</p>}
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Filters & View Switcher */}
      <div className="no-print school-card p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Session */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'शैक्षणिक सत्र' : 'Academic Session'}
              </label>
              <select
                value={selectedSessionId}
                onChange={(e) => setSelectedSessionId(e.target.value)}
                className="input-field py-2 text-sm"
              >
                {sessions.length === 0 ? (
                  <option value="">{isHi ? 'कोई सत्र नहीं' : 'No sessions'}</option>
                ) : (
                  sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.is_active ? (isHi ? ' (सक्रिय)' : ' (Active)') : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* View Mode Toggle for Admin / Teacher */}
            {(isAdmin || isTeacher) && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'दृश्य मोड' : 'View Mode'}
                </label>
                <div className="flex rounded-xl border border-slate-200 bg-surface-muted p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode('section')}
                    className={cn(
                      'flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                      viewMode === 'section'
                        ? 'bg-navy-800 text-white shadow-sm'
                        : 'text-slate-600 hover:text-navy-900'
                    )}
                  >
                    {isHi ? 'कक्षा / सेक्शन' : 'Class / Section'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('teacher')}
                    className={cn(
                      'flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                      viewMode === 'teacher'
                        ? 'bg-navy-800 text-white shadow-sm'
                        : 'text-slate-600 hover:text-navy-900'
                    )}
                  >
                    {isTeacher
                      ? isHi
                        ? 'मेरी समय-सारणी'
                        : 'My Schedule'
                      : isHi
                        ? 'शिक्षक'
                        : 'Teacher'}
                  </button>
                </div>
              </div>
            )}

            {/* Class & Section Selectors OR Teacher Selector */}
            {viewMode === 'section' ? (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'कक्षा' : 'Class'}
                  </label>
                  <select
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    disabled={isStudent || visibleClasses.length === 0}
                    className="input-field py-2 text-sm disabled:bg-slate-50"
                  >
                    {visibleClasses.length === 0 ? (
                      <option value="">{isHi ? 'कोई कक्षा नहीं' : 'No classes'}</option>
                    ) : (
                      visibleClasses.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                    {isHi ? 'सेक्शन' : 'Section'}
                  </label>
                  <select
                    value={selectedSectionId}
                    onChange={(e) => setSelectedSectionId(e.target.value)}
                    disabled={isStudent || visibleSectionsForClass.length === 0}
                    className="input-field py-2 text-sm disabled:bg-slate-50"
                  >
                    {visibleSectionsForClass.length === 0 ? (
                      <option value="">{isHi ? 'कोई सेक्शन नहीं' : 'No sections'}</option>
                    ) : (
                      visibleSectionsForClass.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sec.name}
                          {sec.room_number ? ` (${sec.room_number})` : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </>
            ) : isAdmin ? (
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'शिक्षक चुनें' : 'Select Teacher'}
                </label>
                <select
                  value={selectedTeacherId}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="input-field py-2 text-sm"
                >
                  {teachers.length === 0 ? (
                    <option value="">{isHi ? 'कोई शिक्षक नहीं' : 'No teachers'}</option>
                  ) : (
                    teachers.map((tch) => (
                      <option key={tch.id} value={tch.id}>
                        {fullName(tch.first_name, tch.last_name)} ({tch.employee_code})
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : null}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={showSunday || hasSundaySlots}
              disabled={hasSundaySlots}
              onChange={(e) => setShowSunday(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
            />
            <span>{isHi ? 'रविवार दिखाएं' : 'Include Sunday'}</span>
          </label>
        </div>
      </div>

      {/* Mini Summary Strip */}
      <div className="no-print grid grid-cols-3 gap-3 sm:gap-4">
        <div className="school-card p-4">
          <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
            {isHi ? 'साप्ताहिक पीरियड' : 'Weekly Periods'}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-navy-900 sm:text-2xl">
            {isLoading ? '—' : totalWeeklyPeriods}
          </p>
        </div>
        <div className="school-card p-4">
          <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
            {isHi ? 'विषय' : 'Subjects'}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-navy-900 sm:text-2xl">
            {isLoading ? '—' : uniqueSubjectsCount}
          </p>
        </div>
        <div className="school-card p-4">
          <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
            {isHi ? 'ब्रेक / मध्यांतर' : 'Breaks'}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-navy-900 sm:text-2xl">
            {isLoading ? '—' : totalBreaks}
          </p>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="school-card flex h-72 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-navy-700" aria-hidden="true" />
        </div>
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={isHi ? 'कोई शैक्षणिक सत्र नहीं मिला' : 'No Academic Session Found'}
          description={
            isHi
              ? 'समय-सारणी बनाने से पहले कृपया शिक्षण कार्य (Academics) में एक सक्रिय सत्र, कक्षाएं और सेक्शन बनाएं।'
              : 'Create an active academic session, classes, and sections in Academics before scheduling timetables.'
          }
          action={
            isAdmin ? (
              <Link to="/app/academics" className="btn-primary">
                {isHi ? 'शिक्षण कार्य पर जाएं' : 'Go to Academics'}
              </Link>
            ) : undefined
          }
        />
      ) : viewMode === 'section' && (!selectedSectionId || !selectedClassId) ? (
        <EmptyState
          icon={CalendarClock}
          title={
            isStudent
              ? isHi
                ? 'आपकी कक्षा का रिकॉर्ड नहीं मिला'
                : 'No Class Enrollment Found'
              : isHi
                ? 'कोई सेक्शन उपलब्ध नहीं है'
                : 'No Section Selected'
          }
          description={
            isStudent
              ? isHi
                ? 'आपके खाते से कोई सक्रिय छात्र कक्षा/सेक्शन जुड़ा नहीं है। कृपया स्कूल एडमिन से संपर्क करें।'
                : 'Your account is not linked to an active class/section yet. Please contact your School Administrator.'
              : isHi
                ? 'कृपया समय-सारणी देखने के लिए एक कक्षा और सेक्शन चुनें।'
                : 'Select or create a class and section to view and manage its weekly timetable.'
          }
        />
      ) : displayedSlots.length === 0 && !isAdmin ? (
        <EmptyState
          icon={CalendarClock}
          title={isHi ? 'अभी कोई समय-सारणी निर्धारित नहीं है' : 'No Timetable Scheduled Yet'}
          description={
            isHi
              ? 'जब एडमिन समय-सारणी प्रकाशित करेंगे तो यह यहाँ दिखाई देगी।'
              : 'Once your school administrator sets up the weekly schedule (Periods 1–8), it will appear here.'
          }
        />
      ) : (
        <>
          {/* Mobile Day Pills & Stacked Cards */}
          <div className="space-y-4 lg:hidden print:hidden">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {activeDays.map((day) => {
                const isToday = day === todayKey;
                const isSelected = mobileDay === day;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setMobileDay(day)}
                    className={cn(
                      'flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors',
                      isSelected
                        ? 'bg-navy-800 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-600'
                    )}
                  >
                    <span>{isHi ? DAY_LABELS[day].shortHi : DAY_LABELS[day].shortEn}</span>
                    {isToday && (
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          isSelected ? 'bg-accent-300' : 'bg-accent-500'
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {(() => {
              const daySlots = displayedSlots
                .filter((s) => s.day_of_week === mobileDay)
                .sort((a, b) => a.period_number - b.period_number);
              if (daySlots.length === 0) {
                return (
                  <EmptyState
                    compact
                    icon={CalendarClock}
                    title={
                      isHi
                        ? `${DAY_LABELS[mobileDay].hi} को कोई पीरियड नहीं`
                        : `No periods on ${DAY_LABELS[mobileDay].en}`
                    }
                    description={
                      isAdmin
                        ? isHi
                          ? 'इस दिन के लिए नया पीरियड जोड़ें।'
                          : 'Tap below to schedule a period for this day.'
                        : isHi
                          ? 'इस दिन कोई कक्षा निर्धारित नहीं है।'
                          : 'No classes are scheduled for this day.'
                    }
                    action={
                      isAdmin ? (
                        <button
                          type="button"
                          onClick={() => openCreateModal({ day: mobileDay, period: 1 })}
                          className="btn-primary text-xs"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isHi ? 'पीरियड जोड़ें' : 'Add Period'}</span>
                        </button>
                      ) : undefined
                    }
                  />
                );
              }
              return (
                <div className="space-y-3">
                  {daySlots.map((slot) => {
                    const subj = slot.subject_id ? subjectMap.get(slot.subject_id) : null;
                    const tch = slot.teacher_id ? teacherMap.get(slot.teacher_id) : null;
                    const cls = classMap.get(slot.class_id);
                    const sec = sectionMap.get(slot.section_id);
                    return (
                      <div
                        key={slot.id}
                        className={cn(
                          'school-card p-4',
                          slot.is_break && 'border-amber-200/80 bg-amber-50/40'
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center rounded-lg bg-navy-800 px-2 py-0.5 text-[11px] font-bold text-white">
                                P{slot.period_number}
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                {formatTime12h(slot.start_time)} – {formatTime12h(slot.end_time)}
                              </span>
                              {slot.is_break && (
                                <StatusBadge label={isHi ? 'ब्रेक' : 'Break'} tone="amber" />
                              )}
                            </div>
                            <h4 className="mt-2 font-display text-sm font-bold text-navy-900">
                              {slot.is_break
                                ? slot.notes || (isHi ? 'मध्यांतर / ब्रेक' : 'Break / Recess')
                                : subj?.name ?? (isHi ? 'विषय निर्दिष्ट नहीं' : 'Unassigned Subject')}
                            </h4>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                              {viewMode === 'teacher' && (
                                <span className="font-medium text-navy-700">
                                  {cls?.name} {sec?.name}
                                </span>
                              )}
                              {!slot.is_break && slot.teacher_id && viewMode === 'section' && (
                                <span className="inline-flex items-center gap-1.5 font-medium text-navy-800">
                                  {tch ? (
                                    <>
                                      <Avatar
                                        src={tch.photo_url}
                                        name={fullName(tch.first_name, tch.last_name)}
                                        size="xs"
                                        toneClass="bg-navy-800 text-white"
                                      />
                                      <span>{fullName(tch.first_name, tch.last_name)}</span>
                                    </>
                                  ) : (
                                    <>
                                      <User className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>{isHi ? 'आवंटित शिक्षक' : 'Assigned Teacher'}</span>
                                    </>
                                  )}
                                </span>
                              )}
                              {slot.room_number && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                  {slot.room_number}
                                </span>
                              )}
                            </div>
                          </div>
                          {isAdmin && (
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(slot)}
                                aria-label={t.common.edit}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy-900"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(slot)}
                                aria-label={t.common.delete}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Desktop Weekly Matrix Grid */}
          <div className="school-card hidden overflow-hidden lg:block print:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-surface-muted/80">
                    <th className="w-32 px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-navy-700">
                      {isHi ? 'पीरियड' : 'Period'}
                    </th>
                    {activeDays.map((day) => {
                      const isToday = day === todayKey;
                      return (
                        <th
                          key={day}
                          className={cn(
                            'border-l border-slate-200/70 px-3 py-3 text-left text-xs font-bold uppercase tracking-wider',
                            isToday
                              ? 'bg-accent-50/70 text-accent-800'
                              : 'text-navy-700'
                          )}
                        >
                          <div className="flex items-center gap-1.5">
                            <span>{isHi ? DAY_LABELS[day].hi : DAY_LABELS[day].en}</span>
                            {isToday && (
                              <span className="rounded-full bg-accent-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                {isHi ? 'आज' : 'TODAY'}
                              </span>
                            )}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {periodNumbers.map((pNum) => {
                    const pTime = periodTimeMap.get(pNum);
                    return (
                      <tr key={pNum}>
                        <td className="bg-surface-muted/40 px-4 py-3 align-top">
                          <p className="font-display text-sm font-bold text-navy-900">
                            {isHi ? `पीरियड ${pNum}` : `Period ${pNum}`}
                          </p>
                          {pTime && (
                            <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                              {formatTime12h(pTime.start)} – {formatTime12h(pTime.end)}
                            </p>
                          )}
                        </td>
                        {activeDays.map((day) => {
                          const slot = slotLookup.get(`${day}-${pNum}`);
                          const isToday = day === todayKey;

                          if (!slot) {
                            return (
                              <td
                                key={day}
                                className={cn(
                                  'border-l border-slate-200/70 p-2 align-top',
                                  isToday && 'bg-accent-50/20'
                                )}
                              >
                                {isAdmin && viewMode === 'section' ? (
                                  <button
                                    type="button"
                                    onClick={() => openCreateModal({ day, period: pNum })}
                                    className="no-print flex h-20 w-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 text-[11px] font-medium text-slate-400 transition-colors hover:border-accent-400 hover:bg-accent-50/50 hover:text-accent-700"
                                  >
                                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span className="mt-0.5">{isHi ? 'जोड़ें' : 'Add'}</span>
                                  </button>
                                ) : (
                                  <div className="flex h-20 items-center justify-center text-xs text-slate-300">
                                    —
                                  </div>
                                )}
                              </td>
                            );
                          }

                          const subj = slot.subject_id ? subjectMap.get(slot.subject_id) : null;
                          const tch = slot.teacher_id ? teacherMap.get(slot.teacher_id) : null;
                          const cls = classMap.get(slot.class_id);
                          const sec = sectionMap.get(slot.section_id);

                          return (
                            <td
                              key={day}
                              className={cn(
                                'border-l border-slate-200/70 p-2 align-top',
                                isToday && 'bg-accent-50/20'
                              )}
                            >
                              <div
                                className={cn(
                                  'group relative flex min-h-[84px] flex-col justify-between rounded-xl border p-2.5 transition-all',
                                  slot.is_break
                                    ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                                    : 'border-slate-200/80 bg-white hover:border-accent-300 hover:shadow-sm'
                                )}
                              >
                                <div>
                                  <div className="flex items-start justify-between gap-1">
                                    <p
                                      className={cn(
                                        'text-xs font-bold leading-snug',
                                        slot.is_break ? 'flex items-center gap-1 text-amber-800' : 'text-navy-900'
                                      )}
                                    >
                                      {slot.is_break && (
                                        <Coffee className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                      )}
                                      <span className="line-clamp-2">
                                        {slot.is_break
                                          ? slot.notes || (isHi ? 'मध्यांतर / ब्रेक' : 'Break')
                                          : subj?.name ?? (isHi ? 'विषय नहीं' : 'No Subject')}
                                      </span>
                                    </p>
                                    {isAdmin && (
                                      <div className="no-print flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                                        <button
                                          type="button"
                                          onClick={() => openEditModal(slot)}
                                          aria-label={t.common.edit}
                                          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-navy-900"
                                        >
                                          <Pencil className="h-3 w-3" aria-hidden="true" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeleteTarget(slot)}
                                          aria-label={t.common.delete}
                                          className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                        >
                                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {viewMode === 'teacher' && (
                                    <p className="mt-1 text-[11px] font-semibold text-accent-700">
                                      {cls?.name} — {sec?.name}
                                    </p>
                                  )}

                                  {!slot.is_break && slot.teacher_id && viewMode === 'section' && (
                                    <div className="mt-1.5 flex items-center gap-1.5">
                                      {tch ? (
                                        <>
                                          <Avatar
                                            src={tch.photo_url}
                                            name={fullName(tch.first_name, tch.last_name)}
                                            size="xs"
                                            toneClass="bg-navy-800 text-white"
                                          />
                                          <span className="truncate text-[11px] font-medium text-slate-700">
                                            {fullName(tch.first_name, tch.last_name)}
                                          </span>
                                        </>
                                      ) : (
                                        <span className="truncate text-[11px] text-slate-500">
                                          {isHi ? 'आवंटित शिक्षक' : 'Assigned Teacher'}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                <div className="mt-2 flex items-center justify-between gap-1 text-[10px] text-slate-400">
                                  <span>
                                    {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
                                  </span>
                                  {slot.room_number && (
                                    <span className="truncate font-medium text-slate-500">
                                      {slot.room_number}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Add / Edit Slot Modal (Admin) */}
      <Modal
        open={formOpen}
        onClose={() => !isSaving && setFormOpen(false)}
        title={
          editingSlot
            ? isHi
              ? 'पीरियड संपादित करें'
              : 'Edit Timetable Period'
            : isHi
              ? 'नया पीरियड जोड़ें'
              : 'Add Timetable Period'
        }
        subtitle={
          isHi
            ? 'एक ही समय पर शिक्षक के दोहरे आवंटन की जांच स्वतः की जाती है।'
            : 'Automatic conflict checks prevent double-booking a teacher at the same slot.'
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              disabled={isSaving}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="timetable-form"
              disabled={isSaving || Boolean(teacherConflictSlot)}
              className="btn-primary"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="timetable-form" onSubmit={handleSubmit} className="space-y-4">
          {teacherConflictSlot && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <p className="font-medium leading-relaxed">
                {isHi
                  ? `चेतावनी: यह शिक्षक पहले से ही ${DAY_LABELS[form.day_of_week].hi}, पीरियड ${form.period_number} में ${classMap.get(teacherConflictSlot.class_id)?.name ?? ''} ${sectionMap.get(teacherConflictSlot.section_id)?.name ?? ''} में आवंटित हैं।`
                  : `Conflict detected: this teacher is already scheduled in ${classMap.get(teacherConflictSlot.class_id)?.name ?? ''} ${sectionMap.get(teacherConflictSlot.section_id)?.name ?? ''} on ${DAY_LABELS[form.day_of_week].en}, Period ${form.period_number}.`}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'कक्षा *' : 'Class *'}
              </label>
              <select
                required
                value={form.class_id}
                onChange={(e) => {
                  const nextClassId = e.target.value;
                  const firstSec = sections.find((s) => s.class_id === nextClassId);
                  setForm((prev) => ({
                    ...prev,
                    class_id: nextClassId,
                    section_id: firstSec?.id ?? '',
                    subject_id: '',
                  }));
                }}
                className="input-field"
              >
                <option value="">{isHi ? 'कक्षा चुनें' : 'Select class'}</option>
                {visibleClasses.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'सेक्शन *' : 'Section *'}
              </label>
              <select
                required
                value={form.section_id}
                onChange={(e) => setForm((prev) => ({ ...prev, section_id: e.target.value }))}
                className="input-field"
              >
                <option value="">{isHi ? 'सेक्शन चुनें' : 'Select section'}</option>
                {formSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'दिन *' : 'Day of Week *'}
              </label>
              <select
                required
                value={form.day_of_week}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, day_of_week: e.target.value as DayOfWeek }))
                }
                className="input-field"
              >
                {WEEK_DAYS.map((day) => (
                  <option key={day} value={day}>
                    {isHi ? DAY_LABELS[day].hi : DAY_LABELS[day].en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'पीरियड संख्या *' : 'Period Number *'}
              </label>
              <input
                type="number"
                required
                min={1}
                max={20}
                value={form.period_number}
                onChange={(e) => setForm((prev) => ({ ...prev, period_number: e.target.value }))}
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'प्रारंभ समय *' : 'Start Time *'}
              </label>
              <input
                type="time"
                required
                value={form.start_time}
                onChange={(e) => setForm((prev) => ({ ...prev, start_time: e.target.value }))}
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'समाप्ति समय *' : 'End Time *'}
              </label>
              <input
                type="time"
                required
                value={form.end_time}
                onChange={(e) => setForm((prev) => ({ ...prev, end_time: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-surface-muted/70 px-3.5 py-2.5 text-sm font-medium text-navy-800">
            <input
              type="checkbox"
              checked={form.is_break}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  is_break: e.target.checked,
                  subject_id: e.target.checked ? '' : prev.subject_id,
                  teacher_id: e.target.checked ? '' : prev.teacher_id,
                }))
              }
              className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
            />
            <Coffee className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>
              {isHi
                ? 'यह मध्यांतर / ब्रेक / प्रार्थना स्लॉट है'
                : 'Mark as Break / Recess / Assembly slot'}
            </span>
          </label>

          {!form.is_break && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'विषय' : 'Subject'}
                </label>
                <select
                  value={form.subject_id}
                  onChange={(e) => setForm((prev) => ({ ...prev, subject_id: e.target.value }))}
                  className="input-field"
                >
                  <option value="">{isHi ? 'विषय चुनें (वैकल्पिक)' : 'Select subject (optional)'}</option>
                  {formSubjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} ({sub.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'शिक्षक' : 'Teacher'}
                </label>
                <select
                  value={form.teacher_id}
                  onChange={(e) => setForm((prev) => ({ ...prev, teacher_id: e.target.value }))}
                  className="input-field"
                >
                  <option value="">{isHi ? 'शिक्षक चुनें (वैकल्पिक)' : 'Select teacher (optional)'}</option>
                  {teachers.map((tch) => (
                    <option key={tch.id} value={tch.id}>
                      {fullName(tch.first_name, tch.last_name)} ({tch.employee_code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'कक्ष संख्या' : 'Room Number'}
              </label>
              <input
                type="text"
                value={form.room_number}
                onChange={(e) => setForm((prev) => ({ ...prev, room_number: e.target.value }))}
                placeholder={isHi ? 'उदा. Room 204 / Lab 1' : 'e.g. Room 204 / Lab 1'}
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {form.is_break
                  ? isHi
                    ? 'ब्रेक लेबल (उदा. लंच ब्रेक)'
                    : 'Break Label (e.g. Lunch Break)'
                  : isHi
                    ? 'टिप्पणी'
                    : 'Notes'}
              </label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder={
                  form.is_break
                    ? isHi
                      ? 'लंच ब्रेक'
                      : 'Lunch Break'
                    : isHi
                      ? 'वैकल्पिक नोट'
                      : 'Optional notes'
                }
                className="input-field"
              />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={isHi ? 'पीरियड हटाएं?' : 'Delete Timetable Period?'}
        description={
          deleteTarget
            ? isHi
              ? `क्या आप वाकई ${DAY_LABELS[deleteTarget.day_of_week].hi}, पीरियड ${deleteTarget.period_number} को हटाना चाहते हैं?`
              : `Are you sure you want to remove ${DAY_LABELS[deleteTarget.day_of_week].en}, Period ${deleteTarget.period_number}?`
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
