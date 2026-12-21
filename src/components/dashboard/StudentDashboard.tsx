import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Bus,
  CalendarCheck,
  CalendarClock,
  CalendarOff,
  ClipboardList,
  Clock,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  Megaphone,
  Receipt,
  RefreshCw,
} from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { formatCurrencyINR, formatDateShort, formatDbError, fullName } from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import { ROLE_META, type UserProfile } from '@/types';
import type {
  AcademicSessionRow,
  AttendanceStatus,
  ClassRow,
  DayOfWeek,
  FeePaymentRow,
  FeeRecordRow,
  HomeworkRow,
  NoticeRow,
  SectionRow,
  StudentAttendanceRow,
  StudentRow,
  SubjectRow,
  TimetableRow,
} from '@/types/database';

interface StudentDashboardProps {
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

export function StudentDashboard({ user }: StudentDashboardProps) {
  const { language, t } = useLanguage();
  const roleMeta = ROLE_META[user.role];

  const [student, setStudent] = useState<StudentRow | null>(null);
  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [attendance, setAttendance] = useState<StudentAttendanceRow[]>([]);
  const [feeRecords, setFeeRecords] = useState<FeeRecordRow[]>([]);
  const [feePayments, setFeePayments] = useState<FeePaymentRow[]>([]);
  const [todayPeriods, setTodayPeriods] = useState<TimetableRow[]>([]);
  const [homeworkList, setHomeworkList] = useState<HomeworkRow[]>([]);
  const [notices, setNotices] = useState<NoticeRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const todayEnum = JS_DAY_TO_ENUM[new Date().getDay()];

  const loadStudentDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const supabase = getSupabaseClient();

      const [
        studentRes,
        sessionsRes,
        classesRes,
        sectionsRes,
        subjectsRes,
        attendanceRes,
        feeRecordsRes,
        feePaymentsRes,
        homeworkRes,
        noticesRes,
      ] = await Promise.all([
        supabase
          .from('students')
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
        supabase
          .from('student_attendance')
          .select('*')
          .order('attendance_date', { ascending: false })
          .limit(365),
        supabase
          .from('fee_records')
          .select('*')
          .order('due_date', { ascending: true })
          .limit(100),
        supabase
          .from('fee_payments')
          .select('*')
          .order('payment_date', { ascending: false })
          .limit(5),
        supabase
          .from('homework')
          .select('*')
          .eq('is_published', true)
          .order('due_date', { ascending: false })
          .limit(4),
        supabase
          .from('notices')
          .select('*')
          .eq('is_published', true)
          .order('is_pinned', { ascending: false })
          .order('publish_at', { ascending: false })
          .limit(5),
      ]);

      const firstErr =
        studentRes.error ||
        sessionsRes.error ||
        classesRes.error ||
        sectionsRes.error ||
        subjectsRes.error ||
        attendanceRes.error ||
        feeRecordsRes.error ||
        feePaymentsRes.error ||
        homeworkRes.error ||
        noticesRes.error;
      if (firstErr) {
        setError(formatDbError(firstErr, 'Failed to load student dashboard.'));
      }

      const studentRow = studentRes.data ?? null;
      setStudent(studentRow);
      setSessions(sessionsRes.data ?? []);
      setClasses(classesRes.data ?? []);
      setSections(sectionsRes.data ?? []);
      setSubjects(subjectsRes.data ?? []);
      setAttendance(attendanceRes.data ?? []);
      setFeeRecords(feeRecordsRes.data ?? []);
      setFeePayments(feePaymentsRes.data ?? []);
      setHomeworkList(homeworkRes.data ?? []);
      setNotices(noticesRes.data ?? []);

      if (studentRow) {
        const ttRes = await supabase
          .from('timetables')
          .select('*')
          .eq('section_id', studentRow.section_id)
          .eq('day_of_week', todayEnum)
          .order('period_number', { ascending: true });
        if (ttRes.error) {
          setError(formatDbError(ttRes.error, 'Failed to load timetable.'));
        }
        setTodayPeriods(ttRes.data ?? []);
      } else {
        setTodayPeriods([]);
      }
    } catch (err) {
      setError(formatDbError(err, 'Failed to load student dashboard.'));
    } finally {
      setIsLoading(false);
    }
  }, [todayEnum, user.id]);

  useEffect(() => {
    void loadStudentDashboard();
  }, [loadStudentDashboard]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);

  const attendanceSummary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let halfDay = 0;
    let weighted = 0;
    for (const row of attendance) {
      weighted += attendanceWeight(row.status);
      if (row.status === 'present' || row.status === 'excused') present += 1;
      else if (row.status === 'absent') absent += 1;
      else if (row.status === 'late') late += 1;
      else if (row.status === 'half_day') halfDay += 1;
    }
    const total = attendance.length;
    const rate = total > 0 ? Number(((weighted / total) * 100).toFixed(1)) : null;
    return { total, present, absent, late, halfDay, rate };
  }, [attendance]);

  const feeSummary = useMemo(() => {
    let totalDue = 0;
    let totalPaid = 0;
    let pendingCount = 0;
    for (const rec of feeRecords) {
      if (rec.status === 'waived') continue;
      const net = Math.max(
        0,
        Number(rec.amount_due) - Number(rec.discount_amount) + Number(rec.late_fee_amount)
      );
      const paid = Math.max(0, Number(rec.amount_paid));
      totalDue += net;
      totalPaid += paid;
      if (net - paid > 0.01) pendingCount += 1;
    }
    const balance = Math.max(0, totalDue - totalPaid);
    return { totalDue, totalPaid, balance, pendingCount };
  }, [feeRecords]);

  const displayName = student ? fullName(student.first_name, student.last_name) : user.fullName;
  const studentClass = student ? classMap.get(student.class_id)?.name : null;
  const studentSection = student ? sectionMap.get(student.section_id)?.name : null;
  const studentSession = student ? sessionMap.get(student.academic_session_id)?.name : null;

  const quickLinks = [
    {
      to: '/app/attendance',
      label: language === 'hi' ? 'मेरी उपस्थिति' : 'Attendance',
      icon: CalendarCheck,
      tone: 'bg-emerald-50 text-emerald-700',
    },
    {
      to: '/app/fees',
      label: language === 'hi' ? 'शुल्क व रसीदें' : 'Fees & Receipts',
      icon: CreditCard,
      tone: 'bg-amber-50 text-amber-700',
    },
    {
      to: '/app/timetables',
      label: language === 'hi' ? 'समय-सारणी' : 'Timetable',
      icon: CalendarClock,
      tone: 'bg-navy-50 text-navy-700',
    },
    {
      to: '/app/homework',
      label: language === 'hi' ? 'गृहकार्य' : 'Homework',
      icon: ClipboardList,
      tone: 'bg-accent-50 text-accent-700',
    },
    {
      to: '/app/academics',
      label: language === 'hi' ? 'विषय व पाठ्यक्रम' : 'Academics',
      icon: BookOpen,
      tone: 'bg-sky-50 text-sky-700',
    },
    {
      to: '/app/exams',
      label: language === 'hi' ? 'परीक्षा व परिणाम' : 'Exams & Grades',
      icon: FileSpreadsheet,
      tone: 'bg-violet-50 text-violet-700',
    },
    {
      to: '/app/announcements',
      label: language === 'hi' ? 'सूचनाएं' : 'Notices',
      icon: Megaphone,
      tone: 'bg-rose-50 text-rose-700',
    },
    {
      to: '/app/leaves',
      label: language === 'hi' ? 'अवकाश आवेदन' : 'Leave Requests',
      icon: CalendarOff,
      tone: 'bg-slate-100 text-slate-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Student Profile Hero Card */}
      <div className="school-card overflow-hidden p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <Avatar
              src={user.avatarUrl || student?.photo_url}
              name={displayName}
              initials={user.avatarInitials}
              size="lg"
              toneClass="bg-accent-600 text-white"
              className="shadow-sm ring-2 ring-slate-100"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${roleMeta.badgeClass}`}
                >
                  {language === 'hi' ? roleMeta.labelHi : roleMeta.labelEn}
                </span>
                {studentSession && (
                  <StatusBadge label={studentSession} tone="sky" />
                )}
                {student?.admission_number && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-navy-800">
                    {student.admission_number}
                  </span>
                )}
                {student?.uses_transport && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                    <Bus className="h-3 w-3" aria-hidden="true" />
                    {student.transport_route || (language === 'hi' ? 'स्कूल बस' : 'School Bus')}
                  </span>
                )}
              </div>

              <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
                {t.dashboard.greeting}, {displayName.split(' ')[0]}
              </h2>

              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 sm:text-sm">
                <span className="font-medium text-navy-800">
                  {studentClass
                    ? `${studentClass}${studentSection ? ` - ${studentSection}` : ''}`
                    : language === 'hi'
                      ? 'कक्षा विवरण प्रतीक्षित'
                      : 'Class info pending'}
                </span>
                {student?.roll_number && (
                  <span>
                    • {language === 'hi' ? 'रोल नं.' : 'Roll No.'}: <strong>{student.roll_number}</strong>
                  </span>
                )}
                {(student?.father_name || student?.mother_name) && (
                  <span className="text-slate-500">
                    • {student.father_name || student.mother_name}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadStudentDashboard()}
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

        {/* Profile quick chips */}
        {student && (
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                {language === 'hi' ? 'पूरा नाम' : 'Full Name'}
              </p>
              <p className="mt-0.5 font-semibold text-navy-900">{displayName}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                {language === 'hi' ? 'प्रवेश संख्या' : 'Admission No.'}
              </p>
              <p className="mt-0.5 font-mono font-semibold text-navy-900">
                {student.admission_number}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                {language === 'hi' ? 'जन्मतिथि' : 'Date of Birth'}
              </p>
              <p className="mt-0.5 font-semibold text-navy-900">
                {formatDateShort(student.date_of_birth, language)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                {language === 'hi' ? 'संपर्क मोबाइल' : 'Phone'}
              </p>
              <p className="mt-0.5 font-semibold text-navy-900">
                {student.phone || student.father_phone || student.mother_phone || '—'}
              </p>
            </div>
          </div>
        )}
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

      {/* Student Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link to="/app/attendance" className="school-card-hover block p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {language === 'hi' ? 'मेरी उपस्थिति' : 'My Attendance'}
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                {isLoading
                  ? '—'
                  : attendanceSummary.rate !== null
                    ? `${attendanceSummary.rate}%`
                    : '—'}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CalendarCheck className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-600">
            {attendanceSummary.total > 0
              ? language === 'hi'
                ? `उपस्थित: ${attendanceSummary.present} • अनुपस्थित: ${attendanceSummary.absent} • विलंब: ${attendanceSummary.late}`
                : `Present: ${attendanceSummary.present} • Absent: ${attendanceSummary.absent} • Late: ${attendanceSummary.late}`
              : language === 'hi'
                ? 'अभी कोई उपस्थिति दर्ज नहीं'
                : 'No attendance marked yet'}
          </p>
        </Link>

        <Link to="/app/fees" className="school-card-hover block p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {language === 'hi' ? 'बकाया शुल्क' : 'Pending Fees'}
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                {isLoading ? '—' : formatCurrencyINR(feeSummary.balance)}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <CreditCard className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-2 text-xs font-semibold text-amber-700">
            {feeSummary.pendingCount > 0
              ? language === 'hi'
                ? `${feeSummary.pendingCount} लंबित इनवॉइस • भुगतान: ${formatCurrencyINR(feeSummary.totalPaid)}`
                : `${feeSummary.pendingCount} pending invoice${feeSummary.pendingCount === 1 ? '' : 's'} • Paid: ${formatCurrencyINR(feeSummary.totalPaid)}`
              : feeRecords.length > 0
                ? language === 'hi'
                  ? 'सभी शुल्क भुगतान पूर्ण'
                  : 'All fees paid'
                : language === 'hi'
                  ? 'कोई शुल्क इनवॉइस नहीं'
                  : 'No fee invoices yet'}
          </p>
        </Link>

        <Link to="/app/timetables" className="school-card-hover block p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {language === 'hi' ? 'आज की कक्षाएं' : "Today's Classes"}
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-navy-900">
                {isLoading ? '—' : todayPeriods.filter((p) => !p.is_break).length}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-50 text-accent-600">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-2 text-xs capitalize text-slate-600">
            {todayEnum} • {language === 'hi' ? 'समय-सारणी देखें →' : 'View timetable →'}
          </p>
        </Link>
      </div>

      {/* Timetable & Recent Fee Receipts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="school-card p-5 sm:p-6 lg:col-span-6">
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
              <span>{language === 'hi' ? 'पूरी समय-सारणी' : 'Full view'}</span>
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
              title={language === 'hi' ? 'आज कोई पीरियड नहीं' : 'No classes scheduled today'}
              description={
                language === 'hi'
                  ? 'पूर्ण साप्ताहिक समय-सारणी देखने के लिए समय-सारणी खोलें।'
                  : 'Check the Timetable module for your weekly schedule.'
              }
            />
          ) : (
            <div className="space-y-2">
              {todayPeriods.map((period) => {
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
                          : sub?.name || `Period ${period.period_number}`}
                      </p>
                      <p className="text-xs text-slate-500">
                        {language === 'hi' ? `पीरियड ${period.period_number}` : `Period ${period.period_number}`}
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

        {/* Recent Fee Receipts */}
        <section className="school-card p-5 sm:p-6 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-navy-900">
                {language === 'hi' ? 'हाल की शुल्क रसीदें' : 'Recent Fee Receipts'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {language === 'hi' ? 'भुगतान इतिहास व रसीदें' : 'Your latest payments & receipts'}
              </p>
            </div>
            <Link
              to="/app/fees"
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent-700 hover:text-navy-900"
            >
              <span>{language === 'hi' ? 'सभी शुल्क' : 'View fees'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : feePayments.length === 0 ? (
            <EmptyState
              compact
              icon={Receipt}
              title={language === 'hi' ? 'अभी कोई भुगतान रसीद नहीं' : 'No payment receipts yet'}
              description={
                language === 'hi'
                  ? 'शुल्क जमा होने पर आपकी रसीदें यहाँ दिखाई देंगी।'
                  : 'Your fee payment receipts will appear here after payments are recorded.'
              }
            />
          ) : (
            <div className="space-y-2">
              {feePayments.map((payment) => (
                <Link
                  key={payment.id}
                  to="/app/fees"
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-surface-muted/70 px-3.5 py-2.5 transition-colors hover:border-emerald-200 hover:bg-emerald-50/40"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-bold text-navy-900">
                      {payment.receipt_group_number || payment.receipt_number}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatDateShort(payment.payment_date, language)} •{' '}
                      <span className="uppercase">{payment.payment_method.replace('_', ' ')}</span>
                    </p>
                  </div>
                  <StatusBadge label={formatCurrencyINR(Number(payment.amount))} tone="emerald" />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Homework & Notices */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="school-card p-5 sm:p-6 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-navy-900">
              {language === 'hi' ? 'नवीनतम गृहकार्य' : 'Recent Homework'}
            </h3>
            <Link
              to="/app/homework"
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent-700 hover:text-navy-900"
            >
              <span>{language === 'hi' ? 'सभी देखें' : 'View all'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : homeworkList.length === 0 ? (
            <EmptyState
              compact
              icon={ClipboardList}
              title={language === 'hi' ? 'कोई गृहकार्य नहीं' : 'No homework assigned yet'}
              description={
                language === 'hi'
                  ? 'शिक्षकों द्वारा दिया गया गृहकार्य यहाँ दिखाई देगा।'
                  : 'Published homework for your class will appear here.'
              }
            />
          ) : (
            <div className="space-y-2.5">
              {homeworkList.map((hw) => {
                const sub = subjectMap.get(hw.subject_id);
                return (
                  <Link
                    key={hw.id}
                    to="/app/homework"
                    className="block rounded-xl border border-slate-100 bg-surface-muted/70 p-3 transition-colors hover:border-accent-200 hover:bg-accent-50/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-1 text-sm font-semibold text-navy-900">
                        {hw.title}
                      </p>
                      {sub && <StatusBadge label={sub.name} tone="sky" />}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {language === 'hi' ? 'अंतिम तिथि:' : 'Due:'}{' '}
                      <span className="font-medium text-navy-800">
                        {formatDateShort(hw.due_date, language)}
                      </span>
                    </p>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="school-card p-5 sm:p-6 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-navy-900">
              {language === 'hi' ? 'विद्यालय सूचनाएं' : 'School Notices'}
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
            <div className="space-y-2">
              {[1, 2].map((i) => (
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
                  : 'Published school notices will appear here.'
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
                  <p className="mt-1 text-[11px] text-slate-400">
                    {formatDateShort(notice.publish_at, language)}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Quick Access Links */}
      <div className="school-card p-5 sm:p-6">
        <h3 className="mb-4 font-display text-base font-bold text-navy-900">
          {language === 'hi' ? 'सभी छात्र मॉड्यूल' : 'Quick Access'}
        </h3>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {quickLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="group flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-100 bg-surface-muted/70 px-3 py-4 text-center transition-all hover:border-accent-200 hover:bg-accent-50/40"
              >
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${item.tone}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-xs font-semibold text-navy-900 group-hover:text-accent-700">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
