import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarOff,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  Megaphone,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { formatDateShort, formatDbError, fullName } from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import { ROLE_META, type UserProfile } from '@/types';
import type {
  AcademicSessionRow,
  AttendanceStatus,
  ClassRow,
  DayOfWeek,
  NoticeRow,
  SectionRow,
  SubjectRow,
  TeacherAssignmentRow,
  TeacherRow,
  TimetableRow,
} from '@/types/database';

interface TeacherDashboardProps {
  user: UserProfile;
}

const JS_DAY_TO_ENUM: DayOfWeek[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

function attendanceWeight(status: AttendanceStatus): number {
  if (status === 'present' || status === 'late' || status === 'excused') return 1;
  if (status === 'half_day') return 0.5;
  return 0;
}

function formatTimeShort(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return timeStr.slice(0, 5);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function TeacherDashboard({ user }: TeacherDashboardProps) {
  const { language, t } = useLanguage();
  const roleMeta = ROLE_META[user.role];

  const [teacher, setTeacher] = useState<TeacherRow | null>(null);
  const [assignments, setAssignments] = useState<TeacherAssignmentRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [studentCount, setStudentCount] = useState(0);
  const [todayAttendanceRate, setTodayAttendanceRate] = useState<number | null>(null);
  const [todayAttendanceCount, setTodayAttendanceCount] = useState(0);
  const [todayPeriods, setTodayPeriods] = useState<TimetableRow[]>([]);
  const [notices, setNotices] = useState<NoticeRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const todayEnum = JS_DAY_TO_ENUM[new Date().getDay()];
  const todayIso = new Date().toISOString().slice(0, 10);

  const loadTeacherDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const supabase = getSupabaseClient();

      const [
        teacherRes,
        sessionsRes,
        classesRes,
        sectionsRes,
        subjectsRes,
        studentsRes,
        attendanceRes,
        noticesRes,
      ] = await Promise.all([
        supabase
          .from('teachers')
          .select('*')
          .eq('profile_id', user.id)
          .maybeSingle(),
        supabase
          .from('academic_sessions')
          .select('*')
          .order('is_active', { ascending: false })
          .order('start_date', { ascending: false }),
        supabase.from('classes').select('*'),
        supabase.from('sections').select('*'),
        supabase.from('subjects').select('*'),
        supabase.from('students').select('id', { count: 'exact', head: true }),
        supabase
          .from('student_attendance')
          .select('attendance_date, status')
          .eq('attendance_date', todayIso),
        supabase
          .from('notices')
          .select('*')
          .eq('is_published', true)
          .order('is_pinned', { ascending: false })
          .order('publish_at', { ascending: false })
          .limit(5),
      ]);

      const firstErr =
        teacherRes.error ||
        sessionsRes.error ||
        classesRes.error ||
        sectionsRes.error ||
        subjectsRes.error ||
        studentsRes.error ||
        attendanceRes.error ||
        noticesRes.error;
      if (firstErr) {
        setError(formatDbError(firstErr, 'Failed to load teacher dashboard.'));
      }

      const teacherRow = teacherRes.data ?? null;
      setTeacher(teacherRow);
      setSessions(sessionsRes.data ?? []);
      setClasses(classesRes.data ?? []);
      setSections(sectionsRes.data ?? []);
      setSubjects(subjectsRes.data ?? []);
      setStudentCount(studentsRes.count ?? 0);
      setNotices(noticesRes.data ?? []);

      const attRows = attendanceRes.data ?? [];
      setTodayAttendanceCount(attRows.length);
      if (attRows.length > 0) {
        const sum = attRows.reduce((acc, r) => acc + attendanceWeight(r.status), 0);
        setTodayAttendanceRate(Number(((sum / attRows.length) * 100).toFixed(1)));
      } else {
        setTodayAttendanceRate(null);
      }

      if (teacherRow) {
        const [assignRes, timetableRes] = await Promise.all([
          supabase
            .from('teacher_assignments')
            .select('*')
            .eq('teacher_id', teacherRow.id)
            .eq('is_active', true),
          supabase
            .from('timetables')
            .select('*')
            .eq('teacher_id', teacherRow.id)
            .eq('day_of_week', todayEnum)
            .order('period_number', { ascending: true }),
        ]);

        if (assignRes.error || timetableRes.error) {
          setError(
            formatDbError(assignRes.error || timetableRes.error, 'Failed to load assignments.')
          );
        }

        setAssignments(assignRes.data ?? []);
        setTodayPeriods(timetableRes.data ?? []);
      } else {
        setAssignments([]);
        setTodayPeriods([]);
      }
    } catch (err) {
      setError(formatDbError(err, 'Failed to load teacher dashboard.'));
    } finally {
      setIsLoading(false);
    }
  }, [todayEnum, todayIso, user.id]);

  useEffect(() => {
    void loadTeacherDashboard();
  }, [loadTeacherDashboard]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const activeSession = useMemo(
    () => sessions.find((s) => s.is_active) ?? sessions[0] ?? null,
    [sessions]
  );

  // Merge sections where teacher is assigned as class_teacher directly on sections table
  const classTeacherSections = useMemo(
    () => (teacher ? sections.filter((sec) => sec.class_teacher_id === teacher.id) : []),
    [sections, teacher]
  );

  const uniqueSectionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const a of assignments) ids.add(a.section_id);
    for (const s of classTeacherSections) ids.add(s.id);
    return ids;
  }, [assignments, classTeacherSections]);

  const uniqueSubjectIds = useMemo(() => {
    const ids = new Set<string>();
    for (const a of assignments) {
      if (a.subject_id) ids.add(a.subject_id);
    }
    return ids;
  }, [assignments]);

  const quickActions = [
    {
      to: '/app/attendance',
      label: language === 'hi' ? 'उपस्थिति दर्ज करें' : 'Mark Attendance',
      desc: language === 'hi' ? 'दैनिक या विषयवार उपस्थिति' : 'Daily or subject-wise roll call',
      icon: CalendarCheck,
      tone: 'bg-emerald-50 text-emerald-700',
    },
    {
      to: '/app/students',
      label: language === 'hi' ? 'मेरी कक्षा के छात्र' : 'My Students (Read-Only)',
      desc: language === 'hi' ? 'आवंटित सेक्शन की छात्र सूची' : 'View assigned class roster',
      icon: GraduationCap,
      tone: 'bg-accent-50 text-accent-700',
    },
    {
      to: '/app/timetables',
      label: language === 'hi' ? 'समय-सारणी' : 'Timetable',
      desc: language === 'hi' ? 'दैनिक व साप्ताहिक पीरियड' : 'Your teaching schedule',
      icon: CalendarClock,
      tone: 'bg-navy-50 text-navy-700',
    },
    {
      to: '/app/homework',
      label: language === 'hi' ? 'गृहकार्य' : 'Homework',
      desc: language === 'hi' ? 'असाइनमेंट दें और देखें' : 'Assign & manage homework',
      icon: ClipboardList,
      tone: 'bg-amber-50 text-amber-700',
    },
    {
      to: '/app/exams',
      label: language === 'hi' ? 'परीक्षा व अंक' : 'Exams & Grades',
      desc: language === 'hi' ? 'परीक्षा सूची और अंक प्रविष्टि' : 'Schedule & marks entry',
      icon: FileSpreadsheet,
      tone: 'bg-violet-50 text-violet-700',
    },
    {
      to: '/app/announcements',
      label: language === 'hi' ? 'सूचनाएं' : 'Notices',
      desc: language === 'hi' ? 'विद्यालय की घोषणाएं देखें' : 'School announcements',
      icon: Megaphone,
      tone: 'bg-rose-50 text-rose-700',
    },
    {
      to: '/app/leaves',
      label: language === 'hi' ? 'अवकाश आवेदन' : 'Leave Requests',
      desc: language === 'hi' ? 'अपनी छुट्टी का आवेदन करें' : 'Apply & track leaves',
      icon: CalendarOff,
      tone: 'bg-slate-100 text-slate-700',
    },
  ];

  const displayName = teacher ? fullName(teacher.first_name, teacher.last_name) : user.fullName;

  return (
    <div className="space-y-6">
      {/* Teacher Header Card */}
      <div className="school-card relative overflow-hidden p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <Avatar
              src={user.avatarUrl || teacher?.photo_url}
              name={displayName}
              initials={user.avatarInitials}
              size="lg"
              toneClass="bg-navy-800 text-white"
              className="shadow-sm ring-2 ring-slate-100"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${roleMeta.badgeClass}`}
                >
                  {language === 'hi' ? roleMeta.labelHi : roleMeta.labelEn}
                </span>
                {activeSession && (
                  <StatusBadge
                    label={
                      language === 'hi'
                        ? `सत्र ${activeSession.name}`
                        : `Session ${activeSession.name}`
                    }
                    tone="sky"
                  />
                )}
                {teacher?.employee_code && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-navy-800">
                    {teacher.employee_code}
                  </span>
                )}
              </div>
              <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
                {t.dashboard.greeting}, {displayName.split(' ')[0]}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                {[teacher?.designation || user.designation || 'Teacher', teacher?.department]
                  .filter(Boolean)
                  .join(' • ')}
                {teacher?.email || user.email ? ` • ${teacher?.email || user.email}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadTeacherDashboard()}
            disabled={isLoading}
            className="btn-secondary w-fit shrink-0 px-3.5 py-2 text-xs"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{t.common.refresh}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <p className="font-medium">{error}</p>
        </div>
      )}

      {/* Teacher KPIs */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="school-card p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">
              {language === 'hi' ? 'मेरी कक्षाएं' : 'Assigned Classes'}
            </p>
            <BookOpen className="h-4 w-4 text-navy-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-navy-900">
            {isLoading ? '—' : uniqueSectionIds.size}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500">
            {isLoading
              ? t.common.loading
              : language === 'hi'
                ? `${uniqueSubjectIds.size} विषय`
                : `${uniqueSubjectIds.size} subject${uniqueSubjectIds.size === 1 ? '' : 's'}`}
          </p>
        </div>

        <Link to="/app/students" className="school-card-hover block p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">
              {language === 'hi' ? 'मेरे छात्र' : 'My Students'}
            </p>
            <GraduationCap className="h-4 w-4 text-accent-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-navy-900">
            {isLoading ? '—' : studentCount}
          </p>
          <p className="mt-1 text-[11px] font-semibold text-accent-700">
            {language === 'hi' ? 'केवल पठन सूची →' : 'View read-only list →'}
          </p>
        </Link>

        <Link to="/app/attendance" className="school-card-hover block p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">
              {language === 'hi' ? 'आज की उपस्थिति' : "Today's Attendance"}
            </p>
            <CalendarCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-navy-900">
            {isLoading
              ? '—'
              : todayAttendanceRate !== null
                ? `${todayAttendanceRate}%`
                : '—'}
          </p>
          <p className="mt-1 text-[11px] font-semibold text-emerald-700">
            {todayAttendanceCount > 0
              ? language === 'hi'
                ? `${todayAttendanceCount} दर्ज`
                : `${todayAttendanceCount} marked today`
              : language === 'hi'
                ? 'उपस्थिति दर्ज करें →'
                : 'Mark attendance →'}
          </p>
        </Link>

        <Link to="/app/timetables" className="school-card-hover block p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">
              {language === 'hi' ? 'आज के पीरियड' : "Today's Periods"}
            </p>
            <CalendarClock className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-navy-900">
            {isLoading ? '—' : todayPeriods.length}
          </p>
          <p className="mt-1 text-[11px] font-medium capitalize text-slate-500">{todayEnum}</p>
        </Link>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Assigned Classes & Subjects */}
        <section className="school-card p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-navy-900">
                {language === 'hi' ? 'आवंटित कक्षाएं और विषय' : 'Assigned Classes & Subjects'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {language === 'hi'
                  ? 'आपके लिए सौंपे गए सेक्शन और विषय'
                  : 'Sections and subjects mapped to your profile'}
              </p>
            </div>
            <Link
              to="/app/students"
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent-700 hover:text-navy-900"
            >
              <span>{language === 'hi' ? 'छात्र देखें' : 'Students'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : assignments.length === 0 && classTeacherSections.length === 0 ? (
            <EmptyState
              compact
              icon={UserCheck}
              title={
                language === 'hi'
                  ? 'अभी कोई कक्षा आवंटित नहीं'
                  : 'No classes assigned yet'
              }
              description={
                teacher
                  ? language === 'hi'
                    ? 'एडमिन द्वारा कक्षा/विषय सौंपे जाने पर यहाँ दिखाई देंगे।'
                    : 'Your school admin will assign your classes and subjects soon.'
                  : language === 'hi'
                    ? 'आपका लॉगिन अभी शिक्षक रिकॉर्ड से लिंक नहीं हुआ है।'
                    : 'Your login is not linked to a teacher record yet. Please contact your School Admin.'
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {assignments.map((a) => {
                const cls = classMap.get(a.class_id);
                const sec = sectionMap.get(a.section_id);
                const sub = a.subject_id ? subjectMap.get(a.subject_id) : null;
                return (
                  <div
                    key={a.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-surface-muted/60 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-navy-900">
                          {cls?.name ?? 'Class'} {sec ? `- ${sec.name}` : ''}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {sub
                            ? `${sub.name} (${sub.code})`
                            : language === 'hi'
                              ? 'कक्षा शिक्षक दायित्व'
                              : 'Class Teacher'}
                        </p>
                      </div>
                      {a.is_class_teacher && (
                        <StatusBadge
                          label={language === 'hi' ? 'कक्षा शिक्षक' : 'Class Teacher'}
                          tone="navy"
                        />
                      )}
                    </div>
                    <div className="mt-3 flex items-center gap-3 text-[11px] font-semibold">
                      <Link to="/app/attendance" className="text-emerald-700 hover:underline">
                        {language === 'hi' ? 'उपस्थिति' : 'Attendance'}
                      </Link>
                      <Link to="/app/students" className="text-accent-700 hover:underline">
                        {language === 'hi' ? 'छात्र सूची' : 'Roster'}
                      </Link>
                      <Link to="/app/homework" className="text-navy-700 hover:underline">
                        {language === 'hi' ? 'गृहकार्य' : 'Homework'}
                      </Link>
                    </div>
                  </div>
                );
              })}

              {classTeacherSections
                .filter((sec) => !assignments.some((a) => a.section_id === sec.id && a.is_class_teacher))
                .map((sec) => {
                  const cls = classMap.get(sec.class_id);
                  return (
                    <div
                      key={`ct-${sec.id}`}
                      className="flex flex-col justify-between rounded-xl border border-navy-200/70 bg-navy-50/50 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-navy-900">
                            {cls?.name ?? 'Class'} - {sec.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {sec.room_number
                              ? `${language === 'hi' ? 'कमरा' : 'Room'} ${sec.room_number}`
                              : language === 'hi'
                                ? 'मुख्य कक्षा शिक्षक'
                                : 'Designated Class Teacher'}
                          </p>
                        </div>
                        <StatusBadge
                          label={language === 'hi' ? 'कक्षा शिक्षक' : 'Class Teacher'}
                          tone="navy"
                        />
                      </div>
                      <div className="mt-3 flex items-center gap-3 text-[11px] font-semibold">
                        <Link to="/app/attendance" className="text-emerald-700 hover:underline">
                          {language === 'hi' ? 'उपस्थिति' : 'Attendance'}
                        </Link>
                        <Link to="/app/students" className="text-accent-700 hover:underline">
                          {language === 'hi' ? 'छात्र सूची' : 'Roster'}
                        </Link>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>

        {/* Today's Timetable */}
        <section className="school-card p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-navy-900">
                {language === 'hi' ? 'आज की समय-सारणी' : "Today's Timetable"}
              </h3>
              <p className="mt-0.5 text-xs capitalize text-slate-500">{todayEnum}</p>
            </div>
            <Link
              to="/app/timetables"
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent-700 hover:text-navy-900"
            >
              <span>{language === 'hi' ? 'सभी देखें' : 'Full view'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : todayPeriods.length === 0 ? (
            <EmptyState
              compact
              icon={CalendarClock}
              title={
                language === 'hi' ? 'आज कोई पीरियड नहीं' : 'No classes scheduled today'
              }
              description={
                language === 'hi'
                  ? 'पूर्ण साप्ताहिक समय-सारणी देखने के लिए समय-सारणी खोलें।'
                  : 'Open Timetable to view your full weekly schedule.'
              }
            />
          ) : (
            <div className="space-y-2">
              {todayPeriods.map((period) => {
                const cls = classMap.get(period.class_id);
                const sec = sectionMap.get(period.section_id);
                const sub = period.subject_id ? subjectMap.get(period.subject_id) : null;
                return (
                  <div
                    key={period.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-surface-muted/70 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {period.is_break
                          ? language === 'hi'
                            ? 'अवकाश (Break)'
                            : 'Break'
                          : sub?.name || (language === 'hi' ? 'कक्षा' : 'Period')}
                      </p>
                      <p className="text-xs text-slate-500">
                        {cls?.name ?? ''} {sec ? `- ${sec.name}` : ''}
                        {period.room_number ? ` • Rm ${period.room_number}` : ''}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-800 ring-1 ring-slate-200">
                      <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                      {formatTimeShort(period.start_time)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Notices & Quick Modules */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Notices */}
        <section className="school-card p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-navy-900">
              {language === 'hi' ? 'ताज़ा सूचनाएं' : 'Recent Notices'}
            </h3>
            <Link
              to="/app/announcements"
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent-700 hover:text-navy-900"
            >
              <span>{language === 'hi' ? 'सभी सूचनाएं' : 'View all'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : notices.length === 0 ? (
            <EmptyState
              compact
              icon={Megaphone}
              title={language === 'hi' ? 'कोई सूचना नहीं' : 'No notices yet'}
              description={
                language === 'hi'
                  ? 'विद्यालय की नई घोषणाएं यहाँ दिखाई देंगी।'
                  : 'Published school announcements will appear here.'
              }
            />
          ) : (
            <div className="space-y-2.5">
              {notices.map((notice) => (
                <Link
                  key={notice.id}
                  to="/app/announcements"
                  className="block rounded-xl border border-slate-100 bg-surface-muted/70 p-3 transition-colors hover:border-accent-200 hover:bg-accent-50/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-1 text-sm font-semibold text-navy-900">
                      {notice.title}
                    </p>
                    <StatusBadge
                      label={notice.priority}
                      tone={
                        notice.priority === 'urgent'
                          ? 'rose'
                          : notice.priority === 'important'
                            ? 'amber'
                            : 'slate'
                      }
                    />
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600">{notice.content}</p>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    {formatDateShort(notice.publish_at, language)}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Quick Actions */}
        <section className="school-card p-5 sm:p-6 lg:col-span-7">
          <h3 className="mb-4 font-display text-base font-bold text-navy-900">
            {language === 'hi' ? 'त्वरित कार्य' : 'Quick Access'}
          </h3>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {quickActions.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="group flex items-center gap-3 rounded-xl border border-slate-100 bg-surface-muted/70 p-3.5 transition-all hover:border-accent-200 hover:bg-accent-50/40"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.tone}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-navy-900 group-hover:text-accent-700">
                      {item.label}
                    </p>
                    <p className="truncate text-xs text-slate-500">{item.desc}</p>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-accent-600"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
