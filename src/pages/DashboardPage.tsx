import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CreditCard,
  Database,
  GraduationCap,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StudentDashboard } from '@/components/dashboard/StudentDashboard';
import { TeacherDashboard } from '@/components/dashboard/TeacherDashboard';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useLanguage } from '@/i18n/LanguageContext';
import { formatCurrencyINR, formatDbError } from '@/lib/dbErrors';
import { getNavItemsForRole } from '@/lib/navigation';
import { getSupabaseClient } from '@/lib/supabase';
import { ROLE_META } from '@/types';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type { AttendanceStatus } from '@/types/database';

interface AttendancePoint {
  date: string;
  label: string;
  rate: number;
  present: number;
  total: number;
}

interface FeeChartPoint {
  period: string;
  collected: number;
  pending: number;
}

interface DashboardStats {
  activeSessionName: string | null;
  totalStudents: number;
  activeStudents: number;
  totalTeachers: number | null;
  activeTeachers: number | null;
  avgAttendanceRate: number | null;
  attendanceRecordCount: number;
  feeCollectionRate: number | null;
  feeCollectedTotal: number;
  feePendingTotal: number;
  feeInvoiceCount: number;
  classCount: number;
  attendanceSeries: AttendancePoint[];
  feeSeries: FeeChartPoint[];
}

const INITIAL_STATS: DashboardStats = {
  activeSessionName: null,
  totalStudents: 0,
  activeStudents: 0,
  totalTeachers: null,
  activeTeachers: null,
  avgAttendanceRate: null,
  attendanceRecordCount: 0,
  feeCollectionRate: null,
  feeCollectedTotal: 0,
  feePendingTotal: 0,
  feeInvoiceCount: 0,
  classCount: 0,
  attendanceSeries: [],
  feeSeries: [],
};

function attendanceWeight(status: AttendanceStatus): number {
  if (status === 'present' || status === 'late' || status === 'excused') return 1;
  if (status === 'half_day') return 0.5;
  return 0;
}

function formatShortDay(dateStr: string, language: 'en' | 'hi'): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(language === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
  });
}

function formatMonthPeriod(dateStr: string, language: 'en' | 'hi'): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr.slice(0, 7);
  return d.toLocaleDateString(language === 'hi' ? 'hi-IN' : 'en-IN', {
    month: 'short',
    year: '2-digit',
  });
}

export function DashboardPage() {
  const { user } = useOutletContext<AppOutletContext>();

  if (user.role === 'teacher') {
    return <TeacherDashboard user={user} />;
  }

  if (user.role === 'student') {
    return <StudentDashboard user={user} />;
  }

  return <AdminDashboard user={user} />;
}

function AdminDashboard({ user }: { user: AppOutletContext['user'] }) {
  const { language, t } = useLanguage();

  const [stats, setStats] = useState<DashboardStats>(INITIAL_STATS);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const canQueryTeachers = isAdmin || user.role === 'teacher';
  const canQueryFees = isAdmin || user.role === 'student';

  const roleMeta = ROLE_META[user.role];
  const modules = getNavItemsForRole(user.role).filter((item) => item.id !== 'dashboard');

  const fetchDashboardData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const supabase = getSupabaseClient();

      const [
        sessionsRes,
        classesRes,
        studentsRes,
        teachersRes,
        attendanceRes,
        feesRes,
      ] = await Promise.all([
        supabase
          .from('academic_sessions')
          .select('name, is_active')
          .order('is_active', { ascending: false })
          .order('start_date', { ascending: false })
          .limit(5),
        supabase.from('classes').select('id', { count: 'exact', head: true }),
        supabase.from('students').select('id, status'),
        canQueryTeachers
          ? supabase.from('teachers').select('id, status')
          : Promise.resolve({ data: null, error: null }),
        supabase
          .from('student_attendance')
          .select('attendance_date, status')
          .order('attendance_date', { ascending: false })
          .limit(2000),
        canQueryFees
          ? supabase
              .from('fee_records')
              .select('amount_due, discount_amount, late_fee_amount, amount_paid, due_date, status')
              .order('due_date', { ascending: true })
              .limit(2000)
          : Promise.resolve({ data: null, error: null }),
      ]);

      const firstError =
        sessionsRes.error ||
        classesRes.error ||
        studentsRes.error ||
        teachersRes.error ||
        attendanceRes.error ||
        feesRes.error;

      if (firstError) {
        setError(formatDbError(firstError, 'Failed to load dashboard metrics.'));
      }

      const sessions = sessionsRes.data ?? [];
      const activeSession = sessions.find((s) => s.is_active) ?? null;

      const students = studentsRes.data ?? [];
      const totalStudents = students.length;
      const activeStudents = students.filter((s) => s.status === 'active').length;

      const teachers = teachersRes.data;
      const totalTeachers = teachers ? teachers.length : null;
      const activeTeachers = teachers
        ? teachers.filter((row) => row.status === 'active').length
        : null;

      // Attendance aggregation
      const attendanceRows = attendanceRes.data ?? [];
      let avgAttendanceRate: number | null = null;
      const attendanceByDate = new Map<string, { present: number; total: number }>();

      if (attendanceRows.length > 0) {
        let weightedSum = 0;
        for (const row of attendanceRows) {
          const w = attendanceWeight(row.status);
          weightedSum += w;
          const bucket = attendanceByDate.get(row.attendance_date) ?? { present: 0, total: 0 };
          bucket.present += w;
          bucket.total += 1;
          attendanceByDate.set(row.attendance_date, bucket);
        }
        avgAttendanceRate = Number(((weightedSum / attendanceRows.length) * 100).toFixed(1));
      }

      const attendanceSeries: AttendancePoint[] = Array.from(attendanceByDate.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-14)
        .map(([date, bucket]) => ({
          date,
          label: formatShortDay(date, language),
          rate: bucket.total > 0 ? Number(((bucket.present / bucket.total) * 100).toFixed(1)) : 0,
          present: Math.round(bucket.present * 10) / 10,
          total: bucket.total,
        }));

      // Fee aggregation
      const feeRows = feesRes.data ?? [];
      let feeCollectedTotal = 0;
      let feePendingTotal = 0;
      let feeNetDueTotal = 0;
      const feesByMonth = new Map<string, { collected: number; pending: number }>();

      for (const row of feeRows) {
        if (row.status === 'waived') continue;
        const netDue = Math.max(
          0,
          Number(row.amount_due) - Number(row.discount_amount) + Number(row.late_fee_amount)
        );
        const paid = Math.max(0, Number(row.amount_paid));
        const pending = Math.max(0, netDue - paid);

        feeNetDueTotal += netDue;
        feeCollectedTotal += paid;
        feePendingTotal += pending;

        const monthKey = row.due_date ? row.due_date.slice(0, 7) : 'Unknown';
        const bucket = feesByMonth.get(monthKey) ?? { collected: 0, pending: 0 };
        bucket.collected += paid;
        bucket.pending += pending;
        feesByMonth.set(monthKey, bucket);
      }

      const feeCollectionRate =
        feeNetDueTotal > 0 ? Number(((feeCollectedTotal / feeNetDueTotal) * 100).toFixed(1)) : null;

      const feeSeries: FeeChartPoint[] = Array.from(feesByMonth.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-8)
        .map(([monthKey, bucket]) => ({
          period:
            monthKey === 'Unknown'
              ? monthKey
              : formatMonthPeriod(`${monthKey}-01`, language),
          collected: Math.round(bucket.collected),
          pending: Math.round(bucket.pending),
        }));

      setStats({
        activeSessionName: activeSession?.name ?? null,
        totalStudents,
        activeStudents,
        totalTeachers,
        activeTeachers,
        avgAttendanceRate,
        attendanceRecordCount: attendanceRows.length,
        feeCollectionRate,
        feeCollectedTotal,
        feePendingTotal,
        feeInvoiceCount: feeRows.length,
        classCount: classesRes.count ?? 0,
        attendanceSeries,
        feeSeries,
      });
    } catch (err) {
      setError(formatDbError(err, 'Failed to load dashboard data from Supabase.'));
    } finally {
      setIsLoading(false);
    }
  }, [canQueryFees, canQueryTeachers, language]);

  useEffect(() => {
    void fetchDashboardData();
  }, [fetchDashboardData]);

  const showSetupBanner =
    isAdmin &&
    !isLoading &&
    !error &&
    stats.totalStudents === 0 &&
    (stats.totalTeachers ?? 0) === 0;

  const kpis = [
    {
      label: t.dashboard.kpiStudents,
      value: isLoading ? '—' : stats.totalStudents.toLocaleString('en-IN'),
      note: isLoading
        ? t.common.loading
        : stats.totalStudents > 0
          ? language === 'hi'
            ? `${stats.activeStudents} सक्रिय`
            : `${stats.activeStudents} active`
          : language === 'hi'
            ? 'अभी कोई रिकॉर्ड नहीं'
            : 'No records yet',
      icon: GraduationCap,
      iconBg: 'bg-accent-50 text-accent-600',
    },
    {
      label: t.dashboard.kpiTeachers,
      value:
        isLoading || stats.totalTeachers === null
          ? '—'
          : stats.totalTeachers.toLocaleString('en-IN'),
      note: isLoading
        ? t.common.loading
        : stats.totalTeachers === null
          ? language === 'hi'
            ? 'केवल एडमिन दृश्य'
            : 'Admin view'
          : stats.totalTeachers > 0
            ? language === 'hi'
              ? `${stats.activeTeachers ?? 0} सक्रिय`
              : `${stats.activeTeachers ?? 0} active`
            : language === 'hi'
              ? 'अभी कोई रिकॉर्ड नहीं'
              : 'No records yet',
      icon: Users,
      iconBg: 'bg-navy-50 text-navy-700',
    },
    {
      label: t.dashboard.kpiAttendance,
      value:
        isLoading || stats.avgAttendanceRate === null
          ? '—'
          : `${stats.avgAttendanceRate}%`,
      note: isLoading
        ? t.common.loading
        : stats.attendanceRecordCount > 0
          ? language === 'hi'
            ? `${stats.attendanceRecordCount.toLocaleString('en-IN')} प्रविष्टियाँ`
            : `${stats.attendanceRecordCount.toLocaleString('en-IN')} entries`
          : language === 'hi'
            ? 'कोई उपस्थिति दर्ज नहीं'
            : 'No attendance marked',
      icon: CalendarCheck,
      iconBg: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: t.dashboard.kpiFees,
      value: isLoading
        ? '—'
        : !canQueryFees
          ? '—'
          : stats.feeCollectionRate !== null
            ? `${stats.feeCollectionRate}%`
            : formatCurrencyINR(0),
      note: isLoading
        ? t.common.loading
        : !canQueryFees
          ? language === 'hi'
            ? 'केवल एडमिन / छात्र'
            : 'Admin / Student view'
          : stats.feeInvoiceCount > 0
            ? `${formatCurrencyINR(stats.feeCollectedTotal)} ${t.dashboard.collected.toLowerCase()}`
            : language === 'hi'
              ? 'कोई इनवॉइस नहीं'
              : 'No invoices yet',
      icon: CreditCard,
      iconBg: 'bg-amber-50 text-amber-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${roleMeta.badgeClass}`}
            >
              {language === 'hi' ? roleMeta.labelHi : roleMeta.labelEn}
            </span>
            {stats.activeSessionName && (
              <StatusBadge
                label={
                  language === 'hi'
                    ? `सत्र ${stats.activeSessionName}`
                    : `Session ${stats.activeSessionName}`
                }
                tone="sky"
              />
            )}
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-navy-900">
            {t.dashboard.greeting}, {user.fullName.split(' ')[0]}
          </h2>
          <p className="mt-1 text-sm text-slate-500">{t.dashboard.overviewSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
            <Database className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            {t.dashboard.sampleDataTag}
          </span>
          <button
            type="button"
            onClick={() => void fetchDashboardData()}
            disabled={isLoading}
            className="btn-secondary px-3 py-1.5 text-xs"
            aria-label={t.common.refresh}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{t.common.refresh}</span>
          </button>
        </div>
      </div>

      {/* Error alert if any query failed */}
      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <p className="font-medium">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void fetchDashboardData()}
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 transition-colors hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>
        </div>
      )}

      {/* Onboarding banner shown only when DB has no students/teachers yet */}
      {showSetupBanner && (
        <div className="school-card relative overflow-hidden border-navy-200/60 bg-navy-800 p-5 text-white sm:p-6">
          <div
            className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-accent-400/20 blur-2xl"
            aria-hidden="true"
          />
          <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <h3 className="font-display text-base font-bold text-white sm:text-lg">
                {t.dashboard.setupTitle}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-navy-100/90 sm:text-sm">
                {t.dashboard.setupBody}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                to="/app/academics"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-navy-900 transition-colors hover:bg-accent-50"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.nav.academics}</span>
              </Link>
              <Link
                to="/app/staff"
                className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2.5 text-xs font-semibold text-white ring-1 ring-white/25 transition-colors hover:bg-white/25"
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.nav.staff}</span>
              </Link>
              <Link
                to="/app/students"
                className="inline-flex items-center gap-2 rounded-xl bg-accent-500 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-accent-400"
              >
                <span>{t.nav.students}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="school-card-hover p-5">
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                  {isLoading ? (
                    <div className="mt-2.5 h-7 w-20 animate-pulse rounded-lg bg-slate-200/80" />
                  ) : (
                    <p className="mt-2 font-display text-2xl font-bold tracking-tight text-navy-900">
                      {kpi.value}
                    </p>
                  )}
                </div>
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${kpi.iconBg}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
              <p className="mt-3 text-xs font-semibold text-accent-700">{kpi.note}</p>
            </div>
          );
        })}
      </div>

      {/* Live Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Attendance Trend Chart */}
        <div className="school-card p-5 sm:p-6 lg:col-span-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-navy-900">
                {t.dashboard.chartTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {t.dashboard.chartSubtitle}
              </p>
            </div>
            <StatusBadge label={t.common.liveTag} tone="sky" />
          </div>

          {isLoading ? (
            <div className="h-64 w-full animate-pulse rounded-xl bg-slate-100" />
          ) : stats.attendanceSeries.length === 0 ? (
            <EmptyState
              compact
              icon={CalendarCheck}
              title={t.dashboard.noAttendanceTitle}
              description={t.dashboard.noAttendanceBody}
              className="h-64"
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={stats.attendanceSeries}
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="attendanceFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: '#64748B' }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 8px 24px -4px rgba(15, 41, 66, 0.08)',
                      fontSize: '12px',
                    }}
                    formatter={(value: number) => [`${value}%`, t.nav.attendance]}
                  />
                  <Area
                    type="monotone"
                    dataKey="rate"
                    stroke="#0F2942"
                    strokeWidth={2.5}
                    fill="url(#attendanceFill)"
                    activeDot={{ r: 5, fill: '#0EA5E9', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Fee Collection Bar Chart */}
        <div className="school-card p-5 sm:p-6 lg:col-span-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-navy-900">
                {t.dashboard.feeChartTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {t.dashboard.feeChartSubtitle}
              </p>
            </div>
            {stats.feeInvoiceCount > 0 && (
              <StatusBadge
                label={`${formatCurrencyINR(stats.feePendingTotal)} ${t.dashboard.pending}`}
                tone="amber"
              />
            )}
          </div>

          {isLoading ? (
            <div className="h-64 w-full animate-pulse rounded-xl bg-slate-100" />
          ) : !canQueryFees ? (
            <EmptyState
              compact
              icon={CreditCard}
              title={language === 'hi' ? 'शुल्क सारांश सीमित' : 'Fee Analytics Restricted'}
              description={
                language === 'hi'
                  ? 'शुल्क संग्रह चार्ट केवल स्कूल एडमिन और छात्रों के लिए उपलब्ध है।'
                  : 'Fee collection charts are restricted to administrators and student accounts.'
              }
              className="h-64"
            />
          ) : stats.feeSeries.length === 0 ? (
            <EmptyState
              compact
              icon={CreditCard}
              title={t.dashboard.noFeesTitle}
              description={t.dashboard.noFeesBody}
              className="h-64"
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.feeSeries}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="period"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: '#64748B' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickFormatter={(v) =>
                      v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 8px 24px -4px rgba(15, 41, 66, 0.08)',
                      fontSize: '12px',
                    }}
                    formatter={(value: number, name: string) => [
                      formatCurrencyINR(value),
                      name === 'collected' ? t.dashboard.collected : t.dashboard.pending,
                    ]}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '12px' }}
                    formatter={(val) =>
                      val === 'collected' ? t.dashboard.collected : t.dashboard.pending
                    }
                  />
                  <Bar
                    dataKey="collected"
                    fill="#0F2942"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="pending"
                    fill="#38BDF8"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Role-Filtered School Modules */}
      <div className="school-card p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-navy-900">
              {t.dashboard.quickModulesTitle}
            </h3>
            {stats.classCount > 0 && (
              <p className="mt-0.5 text-xs text-slate-500">
                {language === 'hi'
                  ? `${stats.classCount} कक्षाएं कॉन्फ़िगर की गई हैं`
                  : `${stats.classCount} classes configured in Supabase`}
              </p>
            )}
          </div>
          <span className="text-[11px] font-medium text-slate-400">
            {modules.length} {language === 'hi' ? 'मॉड्यूल' : 'modules'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((item) => {
            const Icon = item.icon;
            const isLive = item.phase === 'Live';
            return (
              <Link
                key={item.id}
                to={item.path}
                className="group flex items-center justify-between rounded-xl border border-slate-100 bg-surface-muted/70 px-3.5 py-3 transition-all hover:border-accent-200 hover:bg-accent-50/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-navy-700 shadow-sm ring-1 ring-slate-200/70 group-hover:text-accent-600">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <span className="truncate text-sm font-medium text-navy-900">
                    {t.nav[item.id]}
                  </span>
                </div>
                <StatusBadge
                  label={isLive ? t.common.liveTag : item.phase}
                  tone={isLive ? 'emerald' : 'slate'}
                  className="ml-2 shrink-0"
                />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
