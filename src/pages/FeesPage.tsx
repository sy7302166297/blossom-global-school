import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  Bus,
  CalendarPlus,
  CheckCircle2,
  CreditCard,
  IndianRupee,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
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
import {
  emptyToNull,
  formatCurrencyINR,
  formatDateShort,
  formatDbError,
  fullName,
} from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type {
  AcademicSessionRow,
  ClassRow,
  FeeFrequency,
  FeePaymentRow,
  FeeRecordRow,
  FeeStatus,
  FeeStructureRow,
  FeeType,
  PaymentMethod,
  SectionRow,
  StudentRow,
} from '@/types/database';

type TabKey = 'records' | 'structures' | 'payments';

const FEE_TYPE_ORDER: FeeType[] = [
  'tuition',
  'transport',
  'annual',
  'admission',
  'exam',
  'other',
];

const FEE_TYPE_META: Record<
  FeeType,
  {
    en: string;
    hi: string;
    categoryDefault: string;
    tone: 'sky' | 'amber' | 'navy' | 'emerald' | 'rose' | 'slate';
  }
> = {
  tuition: {
    en: 'Tuition Fee',
    hi: 'ट्यूशन शुल्क',
    categoryDefault: 'Tuition Fee',
    tone: 'sky',
  },
  transport: {
    en: 'Transport / Bus Fee',
    hi: 'परिवहन / बस शुल्क',
    categoryDefault: 'Transport / Bus Fee',
    tone: 'amber',
  },
  annual: {
    en: 'Annual Charges',
    hi: 'वार्षिक शुल्क',
    categoryDefault: 'Annual Charges',
    tone: 'navy',
  },
  admission: {
    en: 'Admission Fee',
    hi: 'प्रवेश शुल्क',
    categoryDefault: 'Admission Fee',
    tone: 'emerald',
  },
  exam: {
    en: 'Exam Fee',
    hi: 'परीक्षा शुल्क',
    categoryDefault: 'Exam Fee',
    tone: 'rose',
  },
  other: {
    en: 'Other / Misc Charges',
    hi: 'अन्य / विविध शुल्क',
    categoryDefault: 'Other / Misc Charges',
    tone: 'slate',
  },
};

const FEE_STATUS_META: Record<
  FeeStatus,
  { en: string; hi: string; tone: 'emerald' | 'amber' | 'rose' | 'sky' | 'slate' }
> = {
  pending: { en: 'Pending', hi: 'बकाया', tone: 'amber' },
  partial: { en: 'Partial', hi: 'आंशिक', tone: 'sky' },
  paid: { en: 'Paid', hi: 'भुगतान पूर्ण', tone: 'emerald' },
  overdue: { en: 'Overdue', hi: 'अतिदेय', tone: 'rose' },
  waived: { en: 'Waived', hi: 'माफ़', tone: 'slate' },
};

const FEE_FREQUENCY_META: Record<FeeFrequency, { en: string; hi: string }> = {
  monthly: { en: 'Monthly', hi: 'मासिक' },
  quarterly: { en: 'Quarterly', hi: 'त्रैमासिक' },
  half_yearly: { en: 'Half-Yearly', hi: 'अर्धवार्षिक' },
  annual: { en: 'Annual', hi: 'वार्षिक' },
  one_time: { en: 'One-Time', hi: 'एकमुश्त' },
};

const PAYMENT_METHOD_META: Record<PaymentMethod, { en: string; hi: string }> = {
  cash: { en: 'Cash', hi: 'नकद' },
  upi: { en: 'UPI', hi: 'यूपीआई' },
  bank_transfer: { en: 'Bank Transfer', hi: 'बैंक ट्रांसफर' },
  cheque: { en: 'Cheque', hi: 'चेक' },
  card: { en: 'Card', hi: 'कार्ड' },
  online: { en: 'Online', hi: 'ऑनलाइन' },
};

interface GroupedReceipt {
  groupKey: string;
  displayReceiptNumber: string;
  studentId: string;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionReference: string | null;
  notes: string | null;
  totalAmount: number;
  payments: FeePaymentRow[];
}

interface ExtraHeadDraft {
  id: string;
  fee_structure_id?: string | null;
  billing_period?: string | null;
  fee_type: FeeType;
  title: string;
  head_label: string;
  amount: string;
}

interface BulkFeeLine {
  key: string;
  student: StudentRow;
  structure: FeeStructureRow;
  title: string;
  headLabel: string | null;
  amount: number;
  isDuplicate: boolean;
}

function getTodayIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function generateCode(prefix: string): string {
  const datePart = getTodayIso().replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${datePart}-${rand}`;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function netPayable(
  rec: Pick<FeeRecordRow, 'amount_due' | 'discount_amount' | 'late_fee_amount'>
): number {
  return Math.max(
    0,
    Number(rec.amount_due) - Number(rec.discount_amount) + Number(rec.late_fee_amount)
  );
}

function computeRecordStatus(
  net: number,
  paid: number,
  dueDate: string,
  currentStatus: FeeStatus
): FeeStatus {
  if (currentStatus === 'waived') return 'waived';
  if (paid >= net && net > 0) return 'paid';
  if (paid > 0) return 'partial';
  return dueDate < getTodayIso() ? 'overdue' : 'pending';
}

function amountToIndianWords(amount: number): string {
  const num = Math.round(Number.isFinite(amount) ? Math.max(0, amount) : 0);
  if (num === 0) return 'Zero Rupees Only';

  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    const t = tens[Math.floor(n / 10)];
    const o = ones[n % 10];
    return o ? `${t} ${o}` : t;
  };

  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    const parts: string[] = [];
    if (h > 0) parts.push(`${ones[h]} Hundred`);
    if (rem > 0) parts.push(twoDigits(rem));
    return parts.join(' ');
  };

  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;

  const words: string[] = [];
  if (crore > 0) words.push(`${threeDigits(crore)} Crore`);
  if (lakh > 0) words.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) words.push(`${twoDigits(thousand)} Thousand`);
  if (rest > 0) words.push(threeDigits(rest));

  return `${words.join(' ')} Rupees Only`;
}

export function FeesPage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const { school, schoolId, isLoading: isSchoolLoading, error: schoolError } =
    useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const isStudent = user.role === 'student';

  const [activeTab, setActiveTab] = useState<TabKey>('records');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [feeTypeFilter, setFeeTypeFilter] = useState<string>('all');

  const [sessions, setSessions] = useState<AcademicSessionRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructureRow[]>([]);
  const [feeRecords, setFeeRecords] = useState<FeeRecordRow[]>([]);
  const [feePayments, setFeePayments] = useState<FeePaymentRow[]>([]);

  // Fee Structure Modal
  const [structureModalOpen, setStructureModalOpen] = useState(false);
  const [editingStructure, setEditingStructure] = useState<FeeStructureRow | null>(null);
  const [structureForm, setStructureForm] = useState({
    class_id: '',
    fee_type: 'tuition' as FeeType,
    category: 'Tuition Fee',
    name: '',
    route_label: '',
    description: '',
    amount: '',
    frequency: 'monthly' as FeeFrequency,
    due_day: '10',
    late_fee_per_day: '0',
    is_mandatory: true,
    is_active: true,
  });

  // Assign Fee Structure to Selected Students Modal
  const [assignStructure, setAssignStructure] = useState<FeeStructureRow | null>(null);
  const [assignSearch, setAssignSearch] = useState('');
  const [assignShowAllClasses, setAssignShowAllClasses] = useState(false);
  const [assignSelectedIds, setAssignSelectedIds] = useState<Set<string>>(new Set());
  const [assignForm, setAssignForm] = useState({
    title: '',
    head_label: '',
    amount_due: '',
    discount_amount: '0',
    due_date: getTodayIso(),
    notes: '',
  });

  // Single Fee Record (Invoice) Modal
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<FeeRecordRow | null>(null);
  const [recordForm, setRecordForm] = useState({
    student_id: '',
    fee_structure_id: '',
    fee_type: 'tuition' as FeeType,
    head_label: '',
    invoice_number: '',
    title: '',
    amount_due: '',
    discount_amount: '0',
    late_fee_amount: '0',
    due_date: getTodayIso(),
    status: 'pending' as FeeStatus,
    notes: '',
  });

  // Multi-Head Fee Collection Modal
  const [collectModalOpen, setCollectModalOpen] = useState(false);
  const [collectStudentId, setCollectStudentId] = useState<string>('');
  const [collectSelected, setCollectSelected] = useState<Record<string, boolean>>({});
  const [collectAmounts, setCollectAmounts] = useState<Record<string, string>>({});
  const [extraHeads, setExtraHeads] = useState<ExtraHeadDraft[]>([]);
  const [collectForm, setCollectForm] = useState({
    receipt_number: '',
    payment_method: 'upi' as PaymentMethod,
    payment_date: getTodayIso(),
    transaction_reference: '',
    notes: '',
  });

  // Printable Itemized Receipt Modal
  const [activeReceipt, setActiveReceipt] = useState<GroupedReceipt | null>(null);

  // Bulk Generate Monthly Fees for Class Modal
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkClassId, setBulkClassId] = useState<string>('');
  const [bulkMonth, setBulkMonth] = useState<string>(() => getTodayIso().slice(0, 7));
  const [bulkDueDate, setBulkDueDate] = useState<string>(() => getTodayIso());
  const [bulkFrequencies, setBulkFrequencies] = useState<Record<FeeFrequency, boolean>>({
    monthly: true,
    quarterly: false,
    half_yearly: false,
    annual: false,
    one_time: false,
  });
  const [bulkExcludedKeys, setBulkExcludedKeys] = useState<Set<string>>(new Set());
  const [bulkDiscounts, setBulkDiscounts] = useState<Record<string, string>>({});

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'structure' | 'record' | 'receipt';
    id: string;
    label: string;
    receipt?: GroupedReceipt;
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
      const [sessRes, clsRes, secRes, fsRes, frRes, fpRes] = await Promise.all([
        supabase
          .from('academic_sessions')
          .select('*')
          .order('is_active', { ascending: false })
          .order('start_date', { ascending: false }),
        supabase
          .from('classes')
          .select('*')
          .eq('is_active', true)
          .order('numeric_level')
          .order('name'),
        supabase.from('sections').select('*').eq('is_active', true).order('name'),
        supabase.from('fee_structures').select('*').order('created_at', { ascending: false }),
        supabase.from('fee_records').select('*').order('due_date', { ascending: false }),
        supabase.from('fee_payments').select('*').order('payment_date', { ascending: false }),
      ]);

      if (sessRes.error) throw sessRes.error;
      if (clsRes.error) throw clsRes.error;
      if (secRes.error) throw secRes.error;
      if (fsRes.error) throw fsRes.error;
      if (frRes.error) throw frRes.error;
      if (fpRes.error) throw fpRes.error;

      setSessions(sessRes.data ?? []);
      setClasses(clsRes.data ?? []);
      setSections(secRes.data ?? []);
      setFeeStructures(fsRes.data ?? []);
      setFeeRecords(frRes.data ?? []);
      setFeePayments(fpRes.data ?? []);

      const stuRes = isAdmin
        ? await supabase
            .from('students')
            .select('*')
            .order('first_name', { ascending: true })
        : await supabase.from('students').select('*').eq('profile_id', user.id);

      if (stuRes.error) throw stuRes.error;
      setStudents(stuRes.data ?? []);
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to load fees data.') });
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, user.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const recordMap = useMemo(() => new Map(feeRecords.map((r) => [r.id, r])), [feeRecords]);
  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);

  // Grouped Receipts (single itemized receipt per multi-head collection)
  const groupedReceipts = useMemo<GroupedReceipt[]>(() => {
    const groups = new Map<string, GroupedReceipt>();
    for (const pay of feePayments) {
      const key = pay.receipt_group_id || pay.id;
      const existing = groups.get(key);
      if (existing) {
        existing.payments.push(pay);
        existing.totalAmount += Number(pay.amount);
        if (pay.payment_date > existing.paymentDate) {
          existing.paymentDate = pay.payment_date;
        }
      } else {
        groups.set(key, {
          groupKey: key,
          displayReceiptNumber: pay.receipt_group_number || pay.receipt_number,
          studentId: pay.student_id,
          paymentDate: pay.payment_date,
          paymentMethod: pay.payment_method,
          transactionReference: pay.transaction_reference,
          notes: pay.notes,
          totalAmount: Number(pay.amount),
          payments: [pay],
        });
      }
    }
    return Array.from(groups.values()).sort((a, b) =>
      b.paymentDate.localeCompare(a.paymentDate)
    );
  }, [feePayments]);

  // KPI Aggregates
  const kpis = useMemo(() => {
    let totalBilled = 0;
    let totalCollected = 0;
    let totalPending = 0;
    let overdueCount = 0;
    for (const rec of feeRecords) {
      const net = netPayable(rec);
      const paid = Number(rec.amount_paid);
      if (rec.status !== 'waived') {
        totalBilled += net;
        totalCollected += paid;
        totalPending += Math.max(0, net - paid);
      }
      if (
        rec.status === 'overdue' ||
        (rec.status !== 'paid' && rec.status !== 'waived' && rec.due_date < getTodayIso())
      ) {
        overdueCount += 1;
      }
    }
    return { totalBilled, totalCollected, totalPending, overdueCount };
  }, [feeRecords]);

  // Breakdown by Fee Head
  const headBreakdown = useMemo(() => {
    const map = new Map<
      FeeType,
      { count: number; billed: number; collected: number; pending: number }
    >();
    for (const rec of feeRecords) {
      if (rec.status === 'waived') continue;
      const head: FeeType = rec.fee_type ?? 'tuition';
      const entry = map.get(head) ?? { count: 0, billed: 0, collected: 0, pending: 0 };
      const net = netPayable(rec);
      const paid = Number(rec.amount_paid);
      entry.count += 1;
      entry.billed += net;
      entry.collected += paid;
      entry.pending += Math.max(0, net - paid);
      map.set(head, entry);
    }
    return FEE_TYPE_ORDER.filter((ft) => map.has(ft)).map((ft) => ({
      feeType: ft,
      ...map.get(ft)!,
    }));
  }, [feeRecords]);

  // Filters
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return feeRecords.filter((rec) => {
      if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
      if (feeTypeFilter !== 'all' && (rec.fee_type ?? 'tuition') !== feeTypeFilter) return false;
      const stu = studentMap.get(rec.student_id);
      if (classFilter !== 'all' && stu?.class_id !== classFilter) return false;
      if (q) {
        const stuName = stu ? fullName(stu.first_name, stu.last_name).toLowerCase() : '';
        const headLabel = (rec.head_label ?? '').toLowerCase();
        const typeLabel = FEE_TYPE_META[rec.fee_type ?? 'tuition'].en.toLowerCase();
        return (
          rec.invoice_number.toLowerCase().includes(q) ||
          rec.title.toLowerCase().includes(q) ||
          headLabel.includes(q) ||
          typeLabel.includes(q) ||
          stuName.includes(q) ||
          (stu?.admission_number ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [classFilter, feeRecords, feeTypeFilter, searchQuery, statusFilter, studentMap]);

  const filteredStructures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return feeStructures.filter((fs) => {
      if (classFilter !== 'all' && fs.class_id !== classFilter) return false;
      if (feeTypeFilter !== 'all' && (fs.fee_type ?? 'tuition') !== feeTypeFilter) return false;
      if (q) {
        const typeLabel = FEE_TYPE_META[fs.fee_type ?? 'tuition'].en.toLowerCase();
        return (
          fs.name.toLowerCase().includes(q) ||
          fs.category.toLowerCase().includes(q) ||
          (fs.route_label ?? '').toLowerCase().includes(q) ||
          typeLabel.includes(q) ||
          (classMap.get(fs.class_id)?.name ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [classFilter, classMap, feeStructures, feeTypeFilter, searchQuery]);

  const filteredReceipts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groupedReceipts.filter((grp) => {
      const stu = studentMap.get(grp.studentId);
      if (classFilter !== 'all' && stu?.class_id !== classFilter) return false;
      if (feeTypeFilter !== 'all') {
        const hasType = grp.payments.some((p) => {
          const rec = recordMap.get(p.fee_record_id);
          return (rec?.fee_type ?? 'tuition') === feeTypeFilter;
        });
        if (!hasType) return false;
      }
      if (q) {
        const stuName = stu ? fullName(stu.first_name, stu.last_name).toLowerCase() : '';
        return (
          grp.displayReceiptNumber.toLowerCase().includes(q) ||
          stuName.includes(q) ||
          (stu?.admission_number ?? '').toLowerCase().includes(q) ||
          (grp.transactionReference ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [classFilter, feeTypeFilter, groupedReceipts, recordMap, searchQuery, studentMap]);

  // Students eligible in Assign modal
  const assignCandidateStudents = useMemo(() => {
    if (!assignStructure) return [];
    const q = assignSearch.trim().toLowerCase();
    return students
      .filter((s) => s.status === 'active')
      .filter((s) => (assignShowAllClasses ? true : s.class_id === assignStructure.class_id))
      .filter((s) => {
        if (!q) return true;
        return (
          fullName(s.first_name, s.last_name).toLowerCase().includes(q) ||
          s.admission_number.toLowerCase().includes(q) ||
          (s.roll_number ?? '').toLowerCase().includes(q)
        );
      });
  }, [assignSearch, assignShowAllClasses, assignStructure, students]);

  const alreadyAssignedStudentIds = useMemo(() => {
    if (!assignStructure) return new Set<string>();
    return new Set(
      feeRecords
        .filter((r) => r.fee_structure_id === assignStructure.id)
        .map((r) => r.student_id)
    );
  }, [assignStructure, feeRecords]);

  // Unpaid fee records for student inside Collect Fee modal
  const collectStudentPendingRecords = useMemo(() => {
    if (!collectStudentId) return [];
    return feeRecords
      .filter((r) => r.student_id === collectStudentId && r.status !== 'waived')
      .filter((r) => netPayable(r) - Number(r.amount_paid) > 0)
      .sort((a, b) => {
        const orderA = FEE_TYPE_ORDER.indexOf(a.fee_type ?? 'tuition');
        const orderB = FEE_TYPE_ORDER.indexOf(b.fee_type ?? 'tuition');
        if (orderA !== orderB) return orderA - orderB;
        return a.due_date.localeCompare(b.due_date);
      });
  }, [collectStudentId, feeRecords]);

  const collectTotals = useMemo(() => {
    let payingExisting = 0;
    let selectedNetBalanceAfter = 0;
    let selectedCount = 0;

    for (const rec of collectStudentPendingRecords) {
      const bal = Math.max(0, netPayable(rec) - Number(rec.amount_paid));
      if (collectSelected[rec.id]) {
        const val = Number(collectAmounts[rec.id] || 0);
        const safeVal = Number.isFinite(val) && val > 0 ? val : 0;
        payingExisting += safeVal;
        selectedNetBalanceAfter += Math.max(0, bal - safeVal);
        if (safeVal > 0) selectedCount += 1;
      } else {
        selectedNetBalanceAfter += bal;
      }
    }

    let payingExtra = 0;
    for (const ex of extraHeads) {
      const val = Number(ex.amount || 0);
      if (Number.isFinite(val) && val > 0) {
        payingExtra += val;
        selectedCount += 1;
      }
    }

    return {
      selectedCount,
      payingTotal: payingExisting + payingExtra,
      pendingAfterPayment: selectedNetBalanceAfter,
    };
  }, [collectAmounts, collectSelected, collectStudentPendingRecords, extraHeads]);

  // Structure CRUD
  const openCreateStructure = () => {
    setEditingStructure(null);
    setStructureForm({
      class_id: classes[0]?.id ?? '',
      fee_type: 'tuition',
      category: FEE_TYPE_META.tuition.categoryDefault,
      name: '',
      route_label: '',
      description: '',
      amount: '',
      frequency: 'monthly',
      due_day: '10',
      late_fee_per_day: '0',
      is_mandatory: true,
      is_active: true,
    });
    setStructureModalOpen(true);
  };

  const openEditStructure = (fs: FeeStructureRow) => {
    setEditingStructure(fs);
    setStructureForm({
      class_id: fs.class_id,
      fee_type: fs.fee_type ?? 'tuition',
      category: fs.category,
      name: fs.name,
      route_label: fs.route_label ?? '',
      description: fs.description ?? '',
      amount: String(fs.amount),
      frequency: fs.frequency,
      due_day: fs.due_day !== null ? String(fs.due_day) : '',
      late_fee_per_day: String(fs.late_fee_per_day),
      is_mandatory: fs.is_mandatory,
      is_active: fs.is_active,
    });
    setStructureModalOpen(true);
  };

  const handleSaveStructure = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !schoolId || !activeSession) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        school_id: schoolId,
        academic_session_id: activeSession.id,
        class_id: structureForm.class_id,
        fee_type: structureForm.fee_type,
        category:
          structureForm.category.trim() || FEE_TYPE_META[structureForm.fee_type].categoryDefault,
        name: structureForm.name.trim(),
        route_label: emptyToNull(structureForm.route_label),
        description: emptyToNull(structureForm.description),
        amount: Number(structureForm.amount),
        frequency: structureForm.frequency,
        due_day: structureForm.due_day.trim() ? Number(structureForm.due_day) : null,
        late_fee_per_day: Number(structureForm.late_fee_per_day || 0),
        is_mandatory: structureForm.is_mandatory,
        is_active: structureForm.is_active,
      };

      if (editingStructure) {
        const { error } = await supabase
          .from('fee_structures')
          .update(payload)
          .eq('id', editingStructure.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('fee_structures').insert(payload);
        if (error) throw error;
      }

      setStructureModalOpen(false);
      setFeedback({
        type: 'success',
        message: editingStructure
          ? language === 'hi'
            ? 'शुल्क संरचना अपडेट की गई।'
            : 'Fee structure updated.'
          : language === 'hi'
            ? 'नई शुल्क संरचना जोड़ी गई।'
            : 'Fee structure created.',
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to save fee structure.') });
    } finally {
      setIsSaving(false);
    }
  };

  // Assign Fee Structure to Selected Students
  const openAssignModal = (fs: FeeStructureRow) => {
    setAssignStructure(fs);
    setAssignSearch('');
    setAssignShowAllClasses(false);
    // Auto-select bus users only for Transport / Bus fee structures
    const initialSelected =
      fs.fee_type === 'transport'
        ? new Set(
            students
              .filter((s) => s.status === 'active' && s.class_id === fs.class_id && s.uses_transport)
              .map((s) => s.id)
          )
        : new Set<string>();
    setAssignSelectedIds(initialSelected);
    setAssignForm({
      title: fs.name,
      head_label: fs.route_label ?? '',
      amount_due: String(fs.amount),
      discount_amount: '0',
      due_date: getTodayIso(),
      notes: '',
    });
  };

  // Resolve the exact active Transport / Bus Fee structure assigned to a student
  const resolveStudentTransportStructure = useCallback(
    (student: StudentRow): FeeStructureRow | null => {
      if (!student.uses_transport) return null;
      if (student.transport_fee_structure_id) {
        const direct = feeStructures.find(
          (fs) =>
            fs.id === student.transport_fee_structure_id &&
            fs.fee_type === 'transport' &&
            fs.is_active
        );
        if (direct) return direct;
      }
      if (student.transport_route) {
        const norm = student.transport_route.trim().toLowerCase();
        const byRoute = feeStructures.find(
          (fs) =>
            fs.fee_type === 'transport' &&
            fs.is_active &&
            ((fs.route_label ?? '').trim().toLowerCase() === norm ||
              fs.name.trim().toLowerCase() === norm)
        );
        if (byRoute) return byRoute;
      }
      // Fallback ONLY when class has exactly one active transport structure
      const classBus = feeStructures.filter(
        (fs) =>
          fs.class_id === student.class_id &&
          fs.fee_type === 'transport' &&
          fs.is_active
      );
      return classBus.length === 1 ? classBus[0] : null;
    },
    [feeStructures]
  );

  // Format YYYY-MM to short label like "Dec 2026"
  const formatMonthLabel = useCallback(
    (monthStr: string): string => {
      if (!monthStr) return '';
      const d = new Date(`${monthStr}-01T00:00:00`);
      if (Number.isNaN(d.getTime())) return monthStr;
      return d.toLocaleDateString(language === 'hi' ? 'hi-IN' : 'en-IN', {
        month: 'short',
        year: 'numeric',
      });
    },
    [language]
  );

  // Live preview of bulk auto-calculated fee lines for the selected class & month
  const bulkClassStudents = useMemo(
    () =>
      students.filter((s) => s.status === 'active' && s.class_id === bulkClassId),
    [bulkClassId, students]
  );

  const bulkPreviewLines = useMemo<BulkFeeLine[]>(() => {
    if (!bulkClassId || !bulkMonth) return [];
    const monthLabel = formatMonthLabel(bulkMonth);
    const activeNonTransport = feeStructures.filter(
      (fs) =>
        fs.class_id === bulkClassId &&
        fs.is_active &&
        fs.fee_type !== 'transport' &&
        bulkFrequencies[fs.frequency]
    );

    const lines: BulkFeeLine[] = [];
    for (const stu of bulkClassStudents) {
      const candidateStructures: FeeStructureRow[] = [...activeNonTransport];
      // Add exact assigned Transport / Bus Fee ONLY if student.uses_transport is true
      if (stu.uses_transport) {
        const busFs = resolveStudentTransportStructure(stu);
        if (busFs && bulkFrequencies[busFs.frequency]) {
          candidateStructures.push(busFs);
        }
      }

      for (const fs of candidateStructures) {
        const key = `${stu.id}::${fs.id}`;
        const isDuplicate = feeRecords.some(
          (r) =>
            r.student_id === stu.id &&
            r.fee_structure_id === fs.id &&
            (r.billing_period === bulkMonth ||
              (!r.billing_period &&
                r.due_date.startsWith(bulkMonth) &&
                r.title.toLowerCase().includes(fs.name.toLowerCase())))
        );
        lines.push({
          key,
          student: stu,
          structure: fs,
          title: monthLabel ? `${fs.name} — ${monthLabel}` : fs.name,
          headLabel:
            fs.fee_type === 'transport'
              ? stu.transport_route || fs.route_label || null
              : fs.route_label || null,
          amount: Number(fs.amount),
          isDuplicate,
        });
      }
    }
    return lines;
  }, [
    bulkClassId,
    bulkClassStudents,
    bulkFrequencies,
    bulkMonth,
    feeRecords,
    feeStructures,
    formatMonthLabel,
    resolveStudentTransportStructure,
  ]);

  const bulkSummary = useMemo(() => {
    let toCreate = 0;
    let skippedDuplicates = 0;
    let totalAmount = 0;
    for (const line of bulkPreviewLines) {
      if (line.isDuplicate) {
        skippedDuplicates += 1;
        continue;
      }
      if (bulkExcludedKeys.has(line.key)) continue;
      const discount = Math.max(0, Number(bulkDiscounts[line.key] || 0));
      toCreate += 1;
      totalAmount += Math.max(0, line.amount - discount);
    }
    return { toCreate, skippedDuplicates, totalAmount };
  }, [bulkDiscounts, bulkExcludedKeys, bulkPreviewLines]);

  const openBulkGenerateModal = () => {
    const defaultClass = classes[0]?.id ?? '';
    setBulkClassId(defaultClass);
    setBulkMonth(getTodayIso().slice(0, 7));
    setBulkDueDate(getTodayIso());
    setBulkExcludedKeys(new Set());
    setBulkDiscounts({});
    setBulkModalOpen(true);
  };

  const handleBulkGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !schoolId || !activeSession || !bulkClassId || !bulkMonth) return;

    const toInsert = bulkPreviewLines
      .filter((line) => !line.isDuplicate && !bulkExcludedKeys.has(line.key))
      .map((line, index) => {
        const discount = Math.max(0, Number(bulkDiscounts[line.key] || 0));
        const net = Math.max(0, line.amount - discount);
        const status = computeRecordStatus(net, 0, bulkDueDate, 'pending');
        const stamp = bulkMonth.replace(/-/g, '');
        const rand = Math.floor(1000 + Math.random() * 8999);
        return {
          school_id: schoolId,
          academic_session_id: activeSession.id,
          student_id: line.student.id,
          fee_structure_id: line.structure.id,
          fee_type: line.structure.fee_type ?? 'tuition',
          head_label: line.headLabel,
          billing_period: bulkMonth,
          invoice_number: `INV-${stamp}-${rand}${index + 1}`,
          title: line.title,
          amount_due: line.amount,
          discount_amount: discount,
          late_fee_amount: 0,
          amount_paid: 0,
          due_date: bulkDueDate,
          status,
          notes: null,
        };
      });

    if (toInsert.length === 0) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'जनरेट करने के लिए कोई नया शुल्क रिकॉर्ड नहीं चुना गया है।'
            : 'No new fee records selected to generate (duplicates are already skipped).',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('fee_records').insert(toInsert);
      if (error) throw error;

      setBulkModalOpen(false);
      setFeedback({
        type: 'success',
        message:
          language === 'hi'
            ? `${formatMonthLabel(bulkMonth)} के लिए ${toInsert.length} शुल्क रिकॉर्ड सफलतापूर्वक जनरेट किए गए (${bulkSummary.skippedDuplicates} डुप्लिकेट छोड़े गए)।`
            : `Generated ${toInsert.length} fee record(s) for ${formatMonthLabel(bulkMonth)} (${bulkSummary.skippedDuplicates} duplicate(s) skipped).`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, 'Failed to bulk generate monthly fees.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Toggle per-student uses_transport directly from Fees & Billing modals
  const handleToggleStudentTransport = async (student: StudentRow, nextValue: boolean) => {
    if (!isAdmin) return;
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('students')
        .update({
          uses_transport: nextValue,
          transport_route: nextValue ? student.transport_route : null,
          transport_fee_structure_id: nextValue ? student.transport_fee_structure_id : null,
        })
        .eq('id', student.id);
      if (error) throw error;

      setStudents((prev) =>
        prev.map((s) =>
          s.id === student.id
            ? {
                ...s,
                uses_transport: nextValue,
                transport_route: nextValue ? s.transport_route : null,
                transport_fee_structure_id: nextValue ? s.transport_fee_structure_id : null,
              }
            : s
        )
      );

      // Sync assignment modal selection when toggling inside a transport fee structure
      if (assignStructure?.fee_type === 'transport') {
        setAssignSelectedIds((prev) => {
          const next = new Set(prev);
          if (nextValue) next.add(student.id);
          else next.delete(student.id);
          return next;
        });
      }

      // Sync pending transport fee record checkboxes inside Collect Fee modal
      if (collectModalOpen && collectStudentId === student.id) {
        setCollectSelected((prev) => {
          const next = { ...prev };
          for (const rec of feeRecords) {
            if (rec.student_id === student.id && rec.fee_type === 'transport') {
              next[rec.id] = nextValue;
            }
          }
          return next;
        });
        // Remove ad-hoc transport extra head when opting out
        if (!nextValue) {
          setExtraHeads((prev) => prev.filter((ex) => ex.fee_type !== 'transport'));
        }
      }

      setFeedback({
        type: 'success',
        message: nextValue
          ? language === 'hi'
            ? `${fullName(student.first_name, student.last_name)} के लिए बस सेवा सक्रिय की गई।`
            : `Enabled School Bus / Transport for ${fullName(student.first_name, student.last_name)}.`
          : language === 'hi'
            ? `${fullName(student.first_name, student.last_name)} के लिए बस सेवा बंद की गई (बस शुल्क स्वतः हटाया गया)।`
            : `Disabled School Bus / Transport for ${fullName(student.first_name, student.last_name)}. Bus Fee excluded.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, 'Failed to update student transport status.'),
      });
    }
  };

  const handleAssignToStudents = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !schoolId || !activeSession || !assignStructure) return;
    if (assignSelectedIds.size === 0) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'कृपया कम से कम एक छात्र चुनें।'
            : 'Select at least one student to assign this fee.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      const amountDue = Number(assignForm.amount_due);
      const discount = Number(assignForm.discount_amount || 0);
      const baseStamp = getTodayIso().replace(/-/g, '');
      const ids = Array.from(assignSelectedIds);

      const rows = ids.map((studentId, index) => {
        const rand = Math.floor(1000 + Math.random() * 8999);
        const invoiceNumber = `INV-${baseStamp}-${rand}${index + 1}`;
        const status = computeRecordStatus(
          Math.max(0, amountDue - discount),
          0,
          assignForm.due_date,
          'pending'
        );
        return {
          school_id: schoolId,
          academic_session_id: activeSession.id,
          student_id: studentId,
          fee_structure_id: assignStructure.id,
          fee_type: assignStructure.fee_type ?? 'tuition',
          head_label: emptyToNull(assignForm.head_label),
          billing_period: assignForm.due_date ? assignForm.due_date.slice(0, 7) : null,
          invoice_number: invoiceNumber,
          title: assignForm.title.trim() || assignStructure.name,
          amount_due: amountDue,
          discount_amount: discount,
          late_fee_amount: 0,
          amount_paid: 0,
          due_date: assignForm.due_date,
          status,
          notes: emptyToNull(assignForm.notes),
        };
      });

      const { error } = await supabase.from('fee_records').insert(rows);
      if (error) throw error;

      setAssignStructure(null);
      setFeedback({
        type: 'success',
        message:
          language === 'hi'
            ? `${rows.length} चयनित छात्रों को "${assignStructure.name}" असाइन किया गया।`
            : `Assigned "${assignStructure.name}" to ${rows.length} selected student(s).`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, 'Failed to assign fee structure to students.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Single Fee Record (Invoice) CRUD
  const openCreateRecord = () => {
    setEditingRecord(null);
    setRecordForm({
      student_id: students[0]?.id ?? '',
      fee_structure_id: '',
      fee_type: 'tuition',
      head_label: '',
      invoice_number: generateCode('INV'),
      title: '',
      amount_due: '',
      discount_amount: '0',
      late_fee_amount: '0',
      due_date: getTodayIso(),
      status: 'pending',
      notes: '',
    });
    setRecordModalOpen(true);
  };

  const openEditRecord = (rec: FeeRecordRow) => {
    setEditingRecord(rec);
    setRecordForm({
      student_id: rec.student_id,
      fee_structure_id: rec.fee_structure_id ?? '',
      fee_type: rec.fee_type ?? 'tuition',
      head_label: rec.head_label ?? '',
      invoice_number: rec.invoice_number,
      title: rec.title,
      amount_due: String(rec.amount_due),
      discount_amount: String(rec.discount_amount),
      late_fee_amount: String(rec.late_fee_amount),
      due_date: rec.due_date,
      status: rec.status,
      notes: rec.notes ?? '',
    });
    setRecordModalOpen(true);
  };

  const handleSaveRecord = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !schoolId || !activeSession) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      const amountDue = Number(recordForm.amount_due);
      const discount = Number(recordForm.discount_amount || 0);
      const lateFee = Number(recordForm.late_fee_amount || 0);
      const existingPaid = editingRecord ? Number(editingRecord.amount_paid) : 0;
      const computedStatus = computeRecordStatus(
        Math.max(0, amountDue - discount + lateFee),
        existingPaid,
        recordForm.due_date,
        recordForm.status
      );

      const payload = {
        school_id: schoolId,
        academic_session_id: activeSession.id,
        student_id: recordForm.student_id,
        fee_structure_id: emptyToNull(recordForm.fee_structure_id),
        fee_type: recordForm.fee_type,
        head_label: emptyToNull(recordForm.head_label),
        billing_period: editingRecord?.billing_period ?? (recordForm.due_date ? recordForm.due_date.slice(0, 7) : null),
        invoice_number: recordForm.invoice_number.trim(),
        title: recordForm.title.trim(),
        amount_due: amountDue,
        discount_amount: discount,
        late_fee_amount: lateFee,
        amount_paid: existingPaid,
        due_date: recordForm.due_date,
        status: computedStatus,
        notes: emptyToNull(recordForm.notes),
      };

      if (editingRecord) {
        const { error } = await supabase
          .from('fee_records')
          .update(payload)
          .eq('id', editingRecord.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('fee_records').insert(payload);
        if (error) throw error;
      }

      setRecordModalOpen(false);
      setFeedback({
        type: 'success',
        message: editingRecord
          ? language === 'hi'
            ? 'शुल्क इनवॉइस अपडेट किया गया।'
            : 'Fee invoice updated.'
          : language === 'hi'
            ? 'नया शुल्क इनवॉइस बनाया गया।'
            : 'Fee invoice created.',
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to save fee invoice.') });
    } finally {
      setIsSaving(false);
    }
  };

  // Multi-Head Collect Fee Modal
  const initCollectSelectionForStudent = useCallback(
    (studentId: string, focusRecordId?: string) => {
      const stu = students.find((s) => s.id === studentId);
      const stuUsesBus = Boolean(stu?.uses_transport);
      const pending = feeRecords
        .filter((r) => r.student_id === studentId && r.status !== 'waived')
        .filter((r) => netPayable(r) - Number(r.amount_paid) > 0);
      const nextSel: Record<string, boolean> = {};
      const nextAmt: Record<string, string> = {};
      for (const rec of pending) {
        const bal = Math.max(0, netPayable(rec) - Number(rec.amount_paid));
        const isTransport = (rec.fee_type ?? 'tuition') === 'transport';
        // Auto-include Transport / Bus Fee ONLY if student.uses_transport is enabled
        nextSel[rec.id] = focusRecordId
          ? rec.id === focusRecordId
          : isTransport
            ? stuUsesBus
            : true;
        nextAmt[rec.id] = String(bal);
      }
      setCollectSelected(nextSel);
      setCollectAmounts(nextAmt);
      setExtraHeads([]);
    },
    [feeRecords, students]
  );

  // Auto-calculate class fee structures directly into Collect Fee modal
  // (Pulls all matching class heads + exact assigned Transport/Bus Fee ONLY if uses_transport is true)
  const handleLoadClassFeeStructures = () => {
    const stu = studentMap.get(collectStudentId);
    if (!stu) return;
    const unpaidStructureIds = new Set(
      collectStudentPendingRecords
        .map((r) => r.fee_structure_id)
        .filter((id): id is string => Boolean(id))
    );
    const activeNonTransport = feeStructures.filter(
      (fs) =>
        fs.class_id === stu.class_id &&
        fs.is_active &&
        fs.fee_type !== 'transport' &&
        !unpaidStructureIds.has(fs.id)
    );
    const included: FeeStructureRow[] = [...activeNonTransport];
    if (stu.uses_transport) {
      const matchedBus = resolveStudentTransportStructure(stu);
      if (matchedBus && !unpaidStructureIds.has(matchedBus.id)) {
        included.push(matchedBus);
      }
    }
    if (included.length === 0) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'इस कक्षा के लिए जोड़ने योग्य कोई अतिरिक्त सक्रिय शुल्क संरचना नहीं मिली।'
            : 'No additional active fee structures found for this student’s class.',
      });
      return;
    }
    const currentPeriod = collectForm.payment_date.slice(0, 7);
    const monthLabel = formatMonthLabel(currentPeriod);
    setExtraHeads(
      included.map((fs) => ({
        id: generateUuid(),
        fee_structure_id: fs.id,
        billing_period: currentPeriod,
        fee_type: fs.fee_type ?? 'tuition',
        title: monthLabel ? `${fs.name} — ${monthLabel}` : fs.name,
        head_label:
          fs.fee_type === 'transport'
            ? stu.transport_route || fs.route_label || ''
            : fs.route_label ?? '',
        amount: String(fs.amount),
      }))
    );
  };

  const openCollectModal = (studentId?: string, focusRecordId?: string) => {
    const resolvedStudentId = studentId || students[0]?.id || '';
    setCollectStudentId(resolvedStudentId);
    setCollectForm({
      receipt_number: generateCode('RCP'),
      payment_method: 'upi',
      payment_date: getTodayIso(),
      transaction_reference: '',
      notes: '',
    });
    initCollectSelectionForStudent(resolvedStudentId, focusRecordId);
    setCollectModalOpen(true);
  };

  const handleAddExtraHead = () => {
    setExtraHeads((prev) => [
      ...prev,
      {
        id: generateUuid(),
        fee_type: 'other',
        title: FEE_TYPE_META.other.categoryDefault,
        head_label: '',
        amount: '',
      },
    ]);
  };

  const handleCollectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !schoolId || !activeSession || !collectStudentId) return;

    const selectedExisting = collectStudentPendingRecords
      .filter((r) => collectSelected[r.id])
      .map((rec) => ({
        rec,
        payAmount: Number(collectAmounts[rec.id] || 0),
      }))
      .filter((item) => Number.isFinite(item.payAmount) && item.payAmount > 0);

    const validExtras = extraHeads
      .map((ex) => ({
        ...ex,
        numericAmount: Number(ex.amount || 0),
      }))
      .filter((ex) => Number.isFinite(ex.numericAmount) && ex.numericAmount > 0);

    const totalItems = selectedExisting.length + validExtras.length;
    if (totalItems === 0) {
      setFeedback({
        type: 'error',
        message:
          language === 'hi'
            ? 'कृपया भुगतान के लिए कम से कम एक शुल्क मद चुनें।'
            : 'Please select or add at least one fee head with an amount greater than 0.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      const supabase = getSupabaseClient();
      const groupId = generateUuid();
      const baseReceiptNo = collectForm.receipt_number.trim() || generateCode('RCP');
      const paymentDateIso = `${collectForm.payment_date}T12:00:00Z`;
      const createdPayments: FeePaymentRow[] = [];

      // 1. Create any ad-hoc extra fee records first
      const extraRecordsToPay: Array<{ rec: FeeRecordRow; payAmount: number }> = [];
      for (let i = 0; i < validExtras.length; i += 1) {
        const ex = validExtras[i];
        const invNo = `${generateCode('INV')}-${i + 1}`;
        const { data: createdRec, error: recErr } = await supabase
          .from('fee_records')
          .insert({
            school_id: schoolId,
            academic_session_id: activeSession.id,
            student_id: collectStudentId,
            fee_structure_id: ex.fee_structure_id ?? null,
            fee_type: ex.fee_type,
            head_label: emptyToNull(ex.head_label),
            billing_period: ex.billing_period ?? null,
            invoice_number: invNo,
            title: ex.title.trim() || FEE_TYPE_META[ex.fee_type].en,
            amount_due: ex.numericAmount,
            discount_amount: 0,
            late_fee_amount: 0,
            amount_paid: ex.numericAmount,
            due_date: collectForm.payment_date,
            status: 'paid',
            notes: emptyToNull(collectForm.notes),
          })
          .select('*')
          .single();

        if (recErr) throw recErr;
        if (createdRec) {
          extraRecordsToPay.push({ rec: createdRec, payAmount: ex.numericAmount });
        }
      }

      // 2. Insert payment rows sharing receipt_group_id & receipt_group_number
      const allLines = [...selectedExisting, ...extraRecordsToPay];
      const paymentInserts = allLines.map((line, index) => ({
        school_id: schoolId,
        fee_record_id: line.rec.id,
        student_id: collectStudentId,
        receipt_number:
          allLines.length === 1 ? baseReceiptNo : `${baseReceiptNo}-${index + 1}`,
        receipt_group_id: groupId,
        receipt_group_number: baseReceiptNo,
        amount: line.payAmount,
        payment_method: collectForm.payment_method,
        payment_date: paymentDateIso,
        transaction_reference: emptyToNull(collectForm.transaction_reference),
        notes: emptyToNull(collectForm.notes),
        received_by: user.id,
      }));

      const { data: insertedPayments, error: payErr } = await supabase
        .from('fee_payments')
        .insert(paymentInserts)
        .select('*');
      if (payErr) throw payErr;
      if (insertedPayments) createdPayments.push(...insertedPayments);

      // 3. Update parent existing fee_records balances & statuses
      for (const item of selectedExisting) {
        const newPaid = Number(item.rec.amount_paid) + item.payAmount;
        const net = netPayable(item.rec);
        const nextStatus = computeRecordStatus(net, newPaid, item.rec.due_date, item.rec.status);
        const { error: updErr } = await supabase
          .from('fee_records')
          .update({ amount_paid: newPaid, status: nextStatus })
          .eq('id', item.rec.id);
        if (updErr) throw updErr;
      }

      const totalPaid = allLines.reduce((sum, l) => sum + l.payAmount, 0);

      setCollectModalOpen(false);
      await loadData();

      // Automatically open the combined itemized receipt for immediate printing!
      if (createdPayments.length > 0) {
        setActiveReceipt({
          groupKey: groupId,
          displayReceiptNumber: baseReceiptNo,
          studentId: collectStudentId,
          paymentDate: paymentDateIso,
          paymentMethod: collectForm.payment_method,
          transactionReference: emptyToNull(collectForm.transaction_reference),
          notes: emptyToNull(collectForm.notes),
          totalAmount: totalPaid,
          payments: createdPayments,
        });
      }

      setFeedback({
        type: 'success',
        message:
          language === 'hi'
            ? `${allLines.length} शुल्क मदों में कुल ${formatCurrencyINR(totalPaid)} का भुगतान दर्ज किया गया।`
            : `Collected ${formatCurrencyINR(totalPaid)} across ${allLines.length} fee head(s). Receipt ${baseReceiptNo} generated.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to collect fee payment.') });
    } finally {
      setIsSaving(false);
    }
  };

  // Delete handler (supports grouped receipt deletion + balance recalculation)
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      if (deleteTarget.type === 'structure') {
        const { error } = await supabase.from('fee_structures').delete().eq('id', deleteTarget.id);
        if (error) throw error;
      } else if (deleteTarget.type === 'record') {
        const { error } = await supabase.from('fee_records').delete().eq('id', deleteTarget.id);
        if (error) throw error;
      } else if (deleteTarget.type === 'receipt' && deleteTarget.receipt) {
        const paymentsToDelete = deleteTarget.receipt.payments;
        const payIds = paymentsToDelete.map((p) => p.id);
        const { error } = await supabase.from('fee_payments').delete().in('id', payIds);
        if (error) throw error;

        // Group subtracted amount per fee_record_id
        const deductedByRecord = new Map<string, number>();
        for (const pay of paymentsToDelete) {
          deductedByRecord.set(
            pay.fee_record_id,
            (deductedByRecord.get(pay.fee_record_id) ?? 0) + Number(pay.amount)
          );
        }

        for (const [recId, deducted] of deductedByRecord.entries()) {
          const parentRec = recordMap.get(recId);
          if (!parentRec) continue;
          const newPaid = Math.max(0, Number(parentRec.amount_paid) - deducted);
          const net = netPayable(parentRec);
          const nextStatus = computeRecordStatus(net, newPaid, parentRec.due_date, parentRec.status);
          const { error: recError } = await supabase
            .from('fee_records')
            .update({ amount_paid: newPaid, status: nextStatus })
            .eq('id', recId);
          if (recError) throw recError;
        }
      }

      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        message: language === 'hi' ? 'रिकॉर्ड हटाया गया।' : 'Record deleted successfully.',
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: formatDbError(err, 'Failed to delete record.') });
    } finally {
      setIsSaving(false);
    }
  };

  // Compute pending balances for the active printable receipt
  const receiptDetails = useMemo(() => {
    if (!activeReceipt) return null;
    const student = studentMap.get(activeReceipt.studentId) ?? null;
    const receiptLineItems = activeReceipt.payments.map((pay) => {
      const rec = recordMap.get(pay.fee_record_id) ?? null;
      const feeType: FeeType = rec?.fee_type ?? 'tuition';
      const net = rec ? netPayable(rec) : Number(pay.amount);
      const balance = rec ? Math.max(0, net - Number(rec.amount_paid)) : 0;
      return { pay, rec, feeType, net, balance };
    });

    const receiptHeadsBalance = receiptLineItems.reduce((sum, item) => sum + item.balance, 0);
    const overallStudentPending = feeRecords
      .filter((r) => r.student_id === activeReceipt.studentId && r.status !== 'waived')
      .reduce((sum, r) => sum + Math.max(0, netPayable(r) - Number(r.amount_paid)), 0);

    return {
      student,
      receiptLineItems,
      receiptHeadsBalance,
      overallStudentPending,
    };
  }, [activeReceipt, feeRecords, recordMap, studentMap]);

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
            {language === 'hi' ? 'शुल्क, बिलिंग व भुगतान' : 'Fees, Billing & Payments'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            {isStudent
              ? language === 'hi'
                ? 'ट्यूशन, परिवहन, वार्षिक व अन्य शुल्क मदों की स्थिति और संयुक्त रसीदें देखें।'
                : 'View your itemized fee structures, pending balances, and multi-head payment receipts.'
              : language === 'hi'
                ? 'ट्यूशन, बस/परिवहन, वार्षिक, प्रवेश, परीक्षा और अन्य शुल्क मद प्रबंधित व संग्रहित करें।'
                : 'Manage Tuition, Bus/Transport, Annual, Admission, Exam & Other fee heads with itemized receipts.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void loadData()} className="btn-secondary">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={openBulkGenerateModal}
                disabled={!activeSession || classes.length === 0 || feeStructures.length === 0}
                className="btn-secondary border-accent-300 bg-accent-50/70 text-navy-900 hover:bg-accent-100"
              >
                <CalendarPlus className="h-4 w-4 text-accent-700" aria-hidden="true" />
                <span>
                  {language === 'hi'
                    ? 'मासिक शुल्क जनरेट करें'
                    : 'Generate Monthly Fees'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => openCollectModal()}
                disabled={!activeSession || students.length === 0}
                className="btn-primary bg-emerald-700 hover:bg-emerald-800"
              >
                <IndianRupee className="h-4 w-4" aria-hidden="true" />
                <span>{language === 'hi' ? 'शुल्क संग्रह करें' : 'Collect Fee'}</span>
              </button>
              {activeTab === 'structures' && (
                <button
                  type="button"
                  onClick={openCreateStructure}
                  disabled={!activeSession || classes.length === 0}
                  className="btn-primary"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{language === 'hi' ? 'नई शुल्क संरचना' : 'Add Fee Structure'}</span>
                </button>
              )}
              {activeTab === 'records' && (
                <button
                  type="button"
                  onClick={openCreateRecord}
                  disabled={!activeSession || students.length === 0}
                  className="btn-primary"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{language === 'hi' ? 'नया इनवॉइस' : 'Create Invoice'}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <div className="no-print">
        <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      </div>

      {/* KPI Cards */}
      <div className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="school-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {language === 'hi' ? 'कुल देय शुल्क' : 'Total Billed'}
            </span>
            <IndianRupee className="h-4 w-4 text-navy-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-navy-900 sm:text-2xl">
            {formatCurrencyINR(kpis.totalBilled)}
          </p>
        </div>
        <div className="school-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600">
              {language === 'hi' ? 'कुल प्राप्त' : 'Collected'}
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-emerald-700 sm:text-2xl">
            {formatCurrencyINR(kpis.totalCollected)}
          </p>
        </div>
        <div className="school-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-600">
              {language === 'hi' ? 'कुल बकाया' : 'Pending Balance'}
            </span>
            <CreditCard className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-amber-700 sm:text-2xl">
            {formatCurrencyINR(kpis.totalPending)}
          </p>
        </div>
        <div className="school-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-rose-600">
              {language === 'hi' ? 'अतिदेय इनवॉइस' : 'Overdue Invoices'}
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-rose-700 sm:text-2xl">
            {kpis.overdueCount}
          </p>
        </div>
      </div>

      {/* Fee Head Mini Breakdown */}
      {headBreakdown.length > 0 && (
        <div className="no-print flex flex-wrap gap-2">
          {headBreakdown.map((item) => {
            const meta = FEE_TYPE_META[item.feeType];
            const isActive = feeTypeFilter === item.feeType;
            return (
              <button
                key={item.feeType}
                type="button"
                onClick={() =>
                  setFeeTypeFilter((prev) => (prev === item.feeType ? 'all' : item.feeType))
                }
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-all',
                  isActive
                    ? 'border-navy-800 bg-navy-800 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-navy-900 hover:border-accent-300'
                )}
              >
                <span className="font-semibold">{language === 'hi' ? meta.hi : meta.en}</span>
                <span className={cn('text-[11px]', isActive ? 'text-accent-200' : 'text-slate-500')}>
                  {formatCurrencyINR(item.collected)} / {formatCurrencyINR(item.billed)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Tabs */}
      <div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => {
            setActiveTab('records');
            setSearchQuery('');
          }}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
            activeTab === 'records'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-navy-900'
          )}
        >
          <CreditCard className="h-4 w-4" aria-hidden="true" />
          <span>{language === 'hi' ? 'शुल्क इनवॉइस' : 'Fee Records'}</span>
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setActiveTab('structures');
              setSearchQuery('');
            }}
            className={cn(
              'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
              activeTab === 'structures'
                ? 'bg-navy-800 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-navy-900'
            )}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>{language === 'hi' ? 'शुल्क संरचना' : 'Fee Structures'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setActiveTab('payments');
            setSearchQuery('');
          }}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
            activeTab === 'payments'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-navy-900'
          )}
        >
          <Receipt className="h-4 w-4" aria-hidden="true" />
          <span>{language === 'hi' ? 'भुगतान रसीदें' : 'Payments & Receipts'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="no-print school-card p-4">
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
              placeholder={
                language === 'hi'
                  ? 'छात्र, इनवॉइस, रूट या रसीद खोजें...'
                  : 'Search student, invoice, route, or receipt...'
              }
              className="input-field py-2 pl-9"
            />
          </div>
          <select
            value={feeTypeFilter}
            onChange={(e) => setFeeTypeFilter(e.target.value)}
            className="input-field py-2"
          >
            <option value="all">{language === 'hi' ? 'सभी शुल्क मदें' : 'All Fee Heads'}</option>
            {FEE_TYPE_ORDER.map((ft) => (
              <option key={ft} value={ft}>
                {language === 'hi' ? FEE_TYPE_META[ft].hi : FEE_TYPE_META[ft].en}
              </option>
            ))}
          </select>
          {!isStudent && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="input-field py-2"
            >
              <option value="all">{language === 'hi' ? 'सभी कक्षाएं' : 'All Classes'}</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          )}
          {activeTab === 'records' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field py-2"
            >
              <option value="all">{language === 'hi' ? 'सभी स्थितियाँ' : 'All Statuses'}</option>
              {Object.entries(FEE_STATUS_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {language === 'hi' ? meta.hi : meta.en}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* TAB 1: FEE RECORDS */}
      {activeTab === 'records' && (
        <div className="no-print school-card overflow-hidden">
          {filteredRecords.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={CreditCard}
                title={language === 'hi' ? 'कोई शुल्क रिकॉर्ड नहीं मिला' : 'No fee records found'}
                description={
                  isStudent
                    ? language === 'hi'
                      ? 'आपके खाते में अभी कोई शुल्क इनवॉइस जारी नहीं किया गया है।'
                      : 'No fee invoices have been issued to your account yet.'
                    : language === 'hi'
                      ? 'इनवॉइस बनाएं या शुल्क संरचना टैब से चयनित छात्रों को शुल्क असाइन करें।'
                      : 'Create an invoice or assign a fee structure (e.g., Tuition or Bus Fee) to selected students.'
                }
                action={
                  isAdmin && activeSession && students.length > 0 ? (
                    <button type="button" onClick={openCreateRecord} className="btn-primary">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{language === 'hi' ? 'इनवॉइस बनाएं' : 'Create Invoice'}</span>
                    </button>
                  ) : undefined
                }
                compact
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-surface-muted/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">{language === 'hi' ? 'इनवॉइस' : 'Invoice'}</th>
                    <th className="px-5 py-3">{language === 'hi' ? 'शुल्क मद' : 'Fee Head'}</th>
                    <th className="px-5 py-3">{language === 'hi' ? 'छात्र' : 'Student'}</th>
                    <th className="px-5 py-3 text-right">{language === 'hi' ? 'देय राशि' : 'Net Due'}</th>
                    <th className="px-5 py-3 text-right">{language === 'hi' ? 'भुगतान' : 'Paid'}</th>
                    <th className="px-5 py-3 text-right">{language === 'hi' ? 'बकाया' : 'Balance'}</th>
                    <th className="px-5 py-3">{language === 'hi' ? 'अंतिम तिथि' : 'Due Date'}</th>
                    <th className="px-5 py-3">{t.common.status}</th>
                    {isAdmin && (
                      <th className="px-5 py-3 text-right">{t.common.actions}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.map((rec) => {
                    const stu = studentMap.get(rec.student_id);
                    const net = netPayable(rec);
                    const paid = Number(rec.amount_paid);
                    const balance = Math.max(0, net - paid);
                    const meta = FEE_STATUS_META[rec.status];
                    const typeMeta = FEE_TYPE_META[rec.fee_type ?? 'tuition'];
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3">
                          <p className="font-mono text-xs font-semibold text-navy-800">
                            {rec.invoice_number}
                          </p>
                          <p className="text-xs text-slate-500">{rec.title}</p>
                        </td>
                        <td className="px-5 py-3">
                          <StatusBadge
                            label={language === 'hi' ? typeMeta.hi : typeMeta.en}
                            tone={typeMeta.tone}
                          />
                          {rec.head_label && (
                            <p className="mt-1 text-[11px] text-slate-500">{rec.head_label}</p>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <p className="font-semibold text-navy-900">
                            {stu ? fullName(stu.first_name, stu.last_name) : '—'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {stu ? classMap.get(stu.class_id)?.name ?? '' : ''}
                            {stu ? ` • ${sectionMap.get(stu.section_id)?.name ?? ''}` : ''}
                          </p>
                        </td>
                        <td className="px-5 py-3 text-right font-medium text-navy-900">
                          {formatCurrencyINR(net)}
                        </td>
                        <td className="px-5 py-3 text-right font-medium text-emerald-700">
                          {formatCurrencyINR(paid)}
                        </td>
                        <td className="px-5 py-3 text-right font-bold text-navy-900">
                          {formatCurrencyINR(balance)}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          {formatDateShort(rec.due_date, language)}
                        </td>
                        <td className="px-5 py-3">
                          <StatusBadge
                            label={language === 'hi' ? meta.hi : meta.en}
                            tone={meta.tone}
                          />
                        </td>
                        {isAdmin && (
                          <td className="px-5 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {balance > 0 && rec.status !== 'waived' && (
                                <button
                                  type="button"
                                  onClick={() => openCollectModal(rec.student_id, rec.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  <IndianRupee className="h-3 w-3" aria-hidden="true" />
                                  <span>{language === 'hi' ? 'भुगतान लें' : 'Pay'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditRecord(rec)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-accent-50 hover:text-accent-700"
                                title={t.common.edit}
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    type: 'record',
                                    id: rec.id,
                                    label: rec.invoice_number,
                                  })
                                }
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                title={t.common.delete}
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
          )}
        </div>
      )}

      {/* TAB 2: FEE STRUCTURES (Admin Only) */}
      {isAdmin && activeTab === 'structures' && (
        <div className="no-print">
          {filteredStructures.length === 0 ? (
            <EmptyState
              icon={Layers}
              title={language === 'hi' ? 'कोई शुल्क संरचना नहीं मिली' : 'No fee structures found'}
              description={
                isAdmin
                  ? language === 'hi'
                    ? 'प्रत्येक कक्षा के लिए ट्यूशन (मासिक), वार्षिक शुल्क, बस शुल्क (रूट-वार), परीक्षा शुल्क आदि जोड़ें।'
                    : 'Create multiple fee structures per class (e.g., Tuition monthly, Annual Charge yearly, Bus Fee by route/distance).'
                  : language === 'hi'
                    ? 'आपकी कक्षा के लिए अभी कोई सक्रिय शुल्क संरचना उपलब्ध नहीं है।'
                    : 'No active fee structures are configured for your class yet.'
              }
              action={
                isAdmin && activeSession && classes.length > 0 ? (
                  <button type="button" onClick={openCreateStructure} className="btn-primary">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{language === 'hi' ? 'शुल्क संरचना जोड़ें' : 'Add Fee Structure'}</span>
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredStructures.map((fs) => {
                const freqMeta = FEE_FREQUENCY_META[fs.frequency];
                const typeMeta = FEE_TYPE_META[fs.fee_type ?? 'tuition'];
                return (
                  <div key={fs.id} className="school-card flex flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          <StatusBadge
                            label={language === 'hi' ? typeMeta.hi : typeMeta.en}
                            tone={typeMeta.tone}
                          />
                          <StatusBadge
                            label={language === 'hi' ? freqMeta.hi : freqMeta.en}
                            tone="navy"
                          />
                        </div>
                        <StatusBadge
                          label={fs.is_active ? t.common.active : t.common.inactive}
                          tone={fs.is_active ? 'emerald' : 'slate'}
                        />
                      </div>
                      <h3 className="mt-3 font-display text-base font-bold text-navy-900">
                        {fs.name}
                      </h3>
                      <p className="text-xs font-medium text-navy-600">
                        {classMap.get(fs.class_id)?.name ?? '—'}
                        {fs.is_mandatory
                          ? language === 'hi'
                            ? ' • अनिवार्य'
                            : ' • Mandatory'
                          : language === 'hi'
                            ? ' • वैकल्पिक'
                            : ' • Optional'}
                      </p>
                      {fs.route_label && (
                        <p className="mt-1.5 inline-flex rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {fs.route_label}
                        </p>
                      )}
                      {fs.description && (
                        <p className="mt-2 text-xs leading-relaxed text-slate-500">
                          {fs.description}
                        </p>
                      )}
                      <p className="mt-4 font-display text-2xl font-bold text-navy-900">
                        {formatCurrencyINR(Number(fs.amount))}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {fs.due_day
                          ? `${language === 'hi' ? 'देय दिन:' : 'Due day:'} ${fs.due_day}`
                          : ''}
                        {Number(fs.late_fee_per_day) > 0
                          ? ` • ${language === 'hi' ? 'विलंब शुल्क:' : 'Late fee:'} ${formatCurrencyINR(Number(fs.late_fee_per_day))}${language === 'hi' ? '/दिन' : '/day'}`
                          : ''}
                      </p>
                    </div>
                    {isAdmin && (
                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          onClick={() => openAssignModal(fs)}
                          disabled={!fs.is_active || students.length === 0}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-accent-50 px-3 py-1.5 text-xs font-semibold text-accent-700 hover:bg-accent-100 disabled:opacity-50"
                        >
                          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {language === 'hi' ? 'छात्रों को असाइन करें' : 'Assign Students'}
                          </span>
                        </button>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEditStructure(fs)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-accent-50 hover:text-accent-700"
                            title={t.common.edit}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ type: 'structure', id: fs.id, label: fs.name })
                            }
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title={t.common.delete}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: GROUPED PAYMENTS & RECEIPTS */}
      {activeTab === 'payments' && (
        <div className="no-print school-card overflow-hidden">
          {filteredReceipts.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Receipt}
                title={language === 'hi' ? 'कोई भुगतान रसीद नहीं' : 'No payment receipts yet'}
                description={
                  language === 'hi'
                    ? 'शुल्क संग्रह के बाद सभी संयुक्त मद-वार रसीदें यहाँ दिखाई देंगी।'
                    : 'Itemized multi-head payment receipts will appear here once fee payments are collected.'
                }
                compact
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-sm">
                <thead className="bg-surface-muted/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">{language === 'hi' ? 'रसीद नं.' : 'Receipt'}</th>
                    <th className="px-5 py-3">{language === 'hi' ? 'छात्र' : 'Student'}</th>
                    <th className="px-5 py-3">{language === 'hi' ? 'भुगतान मदें' : 'Paid Heads'}</th>
                    <th className="px-5 py-3">{language === 'hi' ? 'दिनांक' : 'Date'}</th>
                    <th className="px-5 py-3">{language === 'hi' ? 'माध्यम' : 'Mode'}</th>
                    <th className="px-5 py-3 text-right">{language === 'hi' ? 'कुल राशि' : 'Total Paid'}</th>
                    <th className="px-5 py-3 text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReceipts.map((grp) => {
                    const stu = studentMap.get(grp.studentId);
                    const methodMeta = PAYMENT_METHOD_META[grp.paymentMethod];
                    const uniqueHeads = Array.from(
                      new Set(
                        grp.payments.map(
                          (p) => (recordMap.get(p.fee_record_id)?.fee_type ?? 'tuition') as FeeType
                        )
                      )
                    );
                    return (
                      <tr key={grp.groupKey} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3">
                          <p className="font-mono text-xs font-semibold text-navy-800">
                            {grp.displayReceiptNumber}
                          </p>
                          {grp.transactionReference && (
                            <p className="text-[11px] text-slate-400">
                              Ref: {grp.transactionReference}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <p className="font-semibold text-navy-900">
                            {stu ? fullName(stu.first_name, stu.last_name) : '—'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {stu ? classMap.get(stu.class_id)?.name ?? '' : ''}
                            {stu ? ` • ${sectionMap.get(stu.section_id)?.name ?? ''}` : ''}
                          </p>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex flex-wrap gap-1">
                            {uniqueHeads.map((ft) => (
                              <StatusBadge
                                key={ft}
                                label={language === 'hi' ? FEE_TYPE_META[ft].hi : FEE_TYPE_META[ft].en}
                                tone={FEE_TYPE_META[ft].tone}
                              />
                            ))}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          {formatDateShort(grp.paymentDate, language)}
                        </td>
                        <td className="px-5 py-3">
                          <StatusBadge
                            label={language === 'hi' ? methodMeta.hi : methodMeta.en}
                            tone="sky"
                          />
                        </td>
                        <td className="px-5 py-3 text-right font-bold text-emerald-700">
                          {formatCurrencyINR(grp.totalAmount)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setActiveReceipt(grp)}
                              className="inline-flex items-center gap-1 rounded-lg bg-accent-50 px-2.5 py-1.5 text-xs font-semibold text-accent-700 hover:bg-accent-100"
                            >
                              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{language === 'hi' ? 'रसीद' : 'Receipt'}</span>
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    type: 'receipt',
                                    id: grp.groupKey,
                                    label: grp.displayReceiptNumber,
                                    receipt: grp,
                                  })
                                }
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                title={t.common.delete}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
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
      )}

      {/* Fee Structure Create/Edit Modal */}
      <Modal
        open={structureModalOpen}
        onClose={() => setStructureModalOpen(false)}
        title={
          editingStructure
            ? language === 'hi'
              ? 'शुल्क संरचना संपादित करें'
              : 'Edit Fee Structure'
            : language === 'hi'
              ? 'नई शुल्क संरचना जोड़ें'
              : 'Add Fee Structure'
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setStructureModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="structure-form"
              disabled={isSaving}
              className="btn-primary"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="structure-form" onSubmit={handleSaveStructure} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'कक्षा *' : 'Class *'}
              </label>
              <select
                required
                value={structureForm.class_id}
                onChange={(e) =>
                  setStructureForm((prev) => ({ ...prev, class_id: e.target.value }))
                }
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
                {language === 'hi' ? 'शुल्क मद / प्रकार *' : 'Fee Head / Type *'}
              </label>
              <select
                required
                value={structureForm.fee_type}
                onChange={(e) => {
                  const nextType = e.target.value as FeeType;
                  setStructureForm((prev) => ({
                    ...prev,
                    fee_type: nextType,
                    category: FEE_TYPE_META[nextType].categoryDefault,
                    is_mandatory: nextType === 'transport' ? false : prev.is_mandatory,
                    frequency:
                      nextType === 'annual'
                        ? 'annual'
                        : nextType === 'admission'
                          ? 'one_time'
                          : prev.frequency,
                  }));
                }}
                className="input-field"
              >
                {FEE_TYPE_ORDER.map((ft) => (
                  <option key={ft} value={ft}>
                    {language === 'hi' ? FEE_TYPE_META[ft].hi : FEE_TYPE_META[ft].en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'संरचना का नाम *' : 'Structure Name *'}
              </label>
              <input
                type="text"
                required
                value={structureForm.name}
                onChange={(e) => setStructureForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder={
                  structureForm.fee_type === 'transport'
                    ? 'e.g., Bus Fee — Route A (0–5 km)'
                    : structureForm.fee_type === 'annual'
                      ? 'e.g., Annual Development Charges'
                      : 'e.g., Grade 5 Monthly Tuition Fee'
                }
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {structureForm.fee_type === 'transport'
                  ? language === 'hi'
                    ? 'बस रूट / दूरी'
                    : 'Route / Distance Label'
                  : language === 'hi'
                    ? 'उप-लेबल (वैकल्पिक)'
                    : 'Label / Tag (Optional)'}
              </label>
              <input
                type="text"
                value={structureForm.route_label}
                onChange={(e) =>
                  setStructureForm((prev) => ({ ...prev, route_label: e.target.value }))
                }
                placeholder={
                  structureForm.fee_type === 'transport'
                    ? 'e.g., Route 2 • 6–10 km'
                    : 'e.g., Lab + Library'
                }
                className="input-field"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'राशि (₹) *' : 'Amount (INR) *'}
              </label>
              <input
                type="number"
                required
                min="0"
                step="1"
                value={structureForm.amount}
                onChange={(e) => setStructureForm((prev) => ({ ...prev, amount: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'आवृत्ति *' : 'Frequency *'}
              </label>
              <select
                value={structureForm.frequency}
                onChange={(e) =>
                  setStructureForm((prev) => ({
                    ...prev,
                    frequency: e.target.value as FeeFrequency,
                  }))
                }
                className="input-field"
              >
                {Object.entries(FEE_FREQUENCY_META).map(([key, meta]) => (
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
                {language === 'hi' ? 'देय दिन (1-31)' : 'Due Day (1–31)'}
              </label>
              <input
                type="number"
                min="1"
                max="31"
                value={structureForm.due_day}
                onChange={(e) => setStructureForm((prev) => ({ ...prev, due_day: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'विलंब शुल्क / दिन' : 'Late Fee / Day (₹)'}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={structureForm.late_fee_per_day}
                onChange={(e) =>
                  setStructureForm((prev) => ({ ...prev, late_fee_per_day: e.target.value }))
                }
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
              value={structureForm.description}
              onChange={(e) =>
                setStructureForm((prev) => ({ ...prev, description: e.target.value }))
              }
              className="input-field"
            />
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy-800">
              <input
                type="checkbox"
                checked={structureForm.is_mandatory}
                onChange={(e) =>
                  setStructureForm((prev) => ({ ...prev, is_mandatory: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-navy-800"
              />
              <span>
                {language === 'hi'
                  ? 'अनिवार्य शुल्क (अनचेक = वैकल्पिक, जैसे बस)'
                  : 'Mandatory (unchecked = optional, e.g., Bus Fee)'}
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy-800">
              <input
                type="checkbox"
                checked={structureForm.is_active}
                onChange={(e) =>
                  setStructureForm((prev) => ({ ...prev, is_active: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-navy-800"
              />
              <span>{t.common.active}</span>
            </label>
          </div>
        </form>
      </Modal>

      {/* Assign Fee Structure to Selected Students Modal */}
      <Modal
        open={Boolean(assignStructure)}
        onClose={() => setAssignStructure(null)}
        title={language === 'hi' ? 'छात्रों को शुल्क असाइन करें' : 'Assign Fee to Students'}
        subtitle={
          assignStructure
            ? `${assignStructure.name} • ${formatCurrencyINR(Number(assignStructure.amount))}${assignStructure.route_label ? ` • ${assignStructure.route_label}` : ''}`
            : undefined
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignStructure(null)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="assign-fee-form"
              disabled={isSaving || assignSelectedIds.size === 0}
              className="btn-primary"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {language === 'hi'
                  ? `${assignSelectedIds.size} छात्रों को असाइन करें`
                  : `Assign to ${assignSelectedIds.size} Student(s)`}
              </span>
            </button>
          </>
        }
      >
        {assignStructure && (
          <form id="assign-fee-form" onSubmit={handleAssignToStudents} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy-800">
                  {language === 'hi' ? 'इनवॉइस शीर्षक *' : 'Invoice Title *'}
                </label>
                <input
                  type="text"
                  required
                  value={assignForm.title}
                  onChange={(e) => setAssignForm((prev) => ({ ...prev, title: e.target.value }))}
                  className="input-field py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy-800">
                  {language === 'hi' ? 'रूट / विवरण लेबल' : 'Route / Head Label'}
                </label>
                <input
                  type="text"
                  value={assignForm.head_label}
                  onChange={(e) =>
                    setAssignForm((prev) => ({ ...prev, head_label: e.target.value }))
                  }
                  placeholder="Optional (e.g., Route A — 5 km)"
                  className="input-field py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy-800">
                  {language === 'hi' ? 'देय राशि (₹) *' : 'Amount Due (₹) *'}
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  value={assignForm.amount_due}
                  onChange={(e) =>
                    setAssignForm((prev) => ({ ...prev, amount_due: e.target.value }))
                  }
                  className="input-field py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy-800">
                  {language === 'hi' ? 'अंतिम तिथि *' : 'Due Date *'}
                </label>
                <input
                  type="date"
                  required
                  value={assignForm.due_date}
                  onChange={(e) =>
                    setAssignForm((prev) => ({ ...prev, due_date: e.target.value }))
                  }
                  className="input-field py-2 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={assignSearch}
                    onChange={(e) => setAssignSearch(e.target.value)}
                    placeholder={language === 'hi' ? 'छात्र खोजें...' : 'Filter students...'}
                    className="input-field py-1.5 pl-8 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                    <input
                      type="checkbox"
                      checked={assignShowAllClasses}
                      onChange={(e) => setAssignShowAllClasses(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>{language === 'hi' ? 'सभी कक्षाएं' : 'All classes'}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setAssignSelectedIds(
                        new Set(
                          assignCandidateStudents
                            .filter((s) => s.uses_transport)
                            .map((s) => s.id)
                        )
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
                  >
                    <Bus className="h-3 w-3" aria-hidden="true" />
                    <span>{language === 'hi' ? 'केवल बस छात्र' : 'Bus Users Only'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAssignSelectedIds(new Set(assignCandidateStudents.map((s) => s.id)))
                    }
                    className="text-xs font-semibold text-accent-700 hover:underline"
                  >
                    {language === 'hi' ? 'सभी चुनें' : 'Select All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignSelectedIds(new Set())}
                    className="text-xs font-semibold text-slate-500 hover:underline"
                  >
                    {language === 'hi' ? 'साफ़ करें' : 'Clear'}
                  </button>
                </div>
              </div>

              <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-100">
                {assignCandidateStudents.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    {language === 'hi' ? 'कोई सक्रिय छात्र नहीं मिला।' : 'No active students found.'}
                  </p>
                ) : (
                  assignCandidateStudents.map((stu) => {
                    const checked = assignSelectedIds.has(stu.id);
                    const already = alreadyAssignedStudentIds.has(stu.id);
                    return (
                      <div
                        key={stu.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50"
                      >
                        <label className="flex flex-1 cursor-pointer items-center gap-2.5 min-w-[180px]">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setAssignSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(stu.id);
                                else next.delete(stu.id);
                                return next;
                              });
                            }}
                            className="h-4 w-4 rounded border-slate-300 text-navy-800"
                          />
                          <div>
                            <p className="font-semibold text-navy-900">
                              {fullName(stu.first_name, stu.last_name)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {stu.admission_number} • {classMap.get(stu.class_id)?.name ?? ''} /{' '}
                              {sectionMap.get(stu.section_id)?.name ?? ''}
                            </p>
                          </div>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleStudentTransport(stu, !stu.uses_transport)
                            }
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset transition-colors',
                              stu.uses_transport
                                ? 'bg-amber-50 text-amber-800 ring-amber-200 hover:bg-amber-100'
                                : 'bg-slate-100 text-slate-500 ring-slate-200 hover:bg-slate-200'
                            )}
                            title={
                              language === 'hi'
                                ? 'बस सेवा चालू / बंद करें'
                                : 'Toggle Uses School Bus'
                            }
                          >
                            <Bus className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>
                              {stu.uses_transport
                                ? language === 'hi'
                                  ? 'बस: हाँ'
                                  : 'Uses Bus'
                                : language === 'hi'
                                  ? 'बस: नहीं'
                                  : 'No Bus'}
                            </span>
                          </button>
                          {already && (
                            <StatusBadge
                              label={language === 'hi' ? 'पहले से असाइन' : 'Assigned'}
                              tone="amber"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Single Fee Record (Invoice) Create/Edit Modal */}
      <Modal
        open={recordModalOpen}
        onClose={() => setRecordModalOpen(false)}
        title={
          editingRecord
            ? language === 'hi'
              ? 'शुल्क इनवॉइस संपादित करें'
              : 'Edit Fee Invoice'
            : language === 'hi'
              ? 'नया शुल्क इनवॉइस बनाएं'
              : 'Create Fee Invoice'
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRecordModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button type="submit" form="record-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="record-form" onSubmit={handleSaveRecord} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'छात्र *' : 'Student *'}
              </label>
              <select
                required
                value={recordForm.student_id}
                onChange={(e) => setRecordForm((prev) => ({ ...prev, student_id: e.target.value }))}
                className="input-field"
              >
                {students.map((stu) => (
                  <option key={stu.id} value={stu.id}>
                    {fullName(stu.first_name, stu.last_name)} ({stu.admission_number})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'शुल्क संरचना (वैकल्पिक)' : 'Fee Structure (Optional)'}
              </label>
              <select
                value={recordForm.fee_structure_id}
                onChange={(e) => {
                  const fs = feeStructures.find((item) => item.id === e.target.value);
                  setRecordForm((prev) => ({
                    ...prev,
                    fee_structure_id: e.target.value,
                    fee_type: fs ? fs.fee_type ?? 'tuition' : prev.fee_type,
                    head_label: fs ? fs.route_label ?? '' : prev.head_label,
                    title: fs ? fs.name : prev.title,
                    amount_due: fs ? String(fs.amount) : prev.amount_due,
                  }));
                }}
                className="input-field"
              >
                <option value="">{language === 'hi' ? 'कस्टम इनवॉइस' : 'Custom Invoice'}</option>
                {feeStructures.map((fs) => (
                  <option key={fs.id} value={fs.id}>
                    [{FEE_TYPE_META[fs.fee_type ?? 'tuition'].en}] {fs.name} (
                    {formatCurrencyINR(Number(fs.amount))})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'शुल्क मद / प्रकार *' : 'Fee Head / Type *'}
              </label>
              <select
                required
                value={recordForm.fee_type}
                onChange={(e) =>
                  setRecordForm((prev) => ({ ...prev, fee_type: e.target.value as FeeType }))
                }
                className="input-field"
              >
                {FEE_TYPE_ORDER.map((ft) => (
                  <option key={ft} value={ft}>
                    {language === 'hi' ? FEE_TYPE_META[ft].hi : FEE_TYPE_META[ft].en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'रूट / विवरण लेबल' : 'Route / Head Label'}
              </label>
              <input
                type="text"
                value={recordForm.head_label}
                onChange={(e) =>
                  setRecordForm((prev) => ({ ...prev, head_label: e.target.value }))
                }
                placeholder="e.g., Route B — 8 km / Jan 2027"
                className="input-field"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'इनवॉइस संख्या *' : 'Invoice Number *'}
              </label>
              <input
                type="text"
                required
                value={recordForm.invoice_number}
                onChange={(e) =>
                  setRecordForm((prev) => ({ ...prev, invoice_number: e.target.value }))
                }
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'शीर्षक *' : 'Title *'}
              </label>
              <input
                type="text"
                required
                value={recordForm.title}
                onChange={(e) => setRecordForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g., Q1 Tuition Fee"
                className="input-field"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'मूल राशि (₹) *' : 'Amount Due (₹) *'}
              </label>
              <input
                type="number"
                required
                min="0"
                step="1"
                value={recordForm.amount_due}
                onChange={(e) =>
                  setRecordForm((prev) => ({ ...prev, amount_due: e.target.value }))
                }
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'छूट (₹)' : 'Discount (₹)'}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={recordForm.discount_amount}
                onChange={(e) =>
                  setRecordForm((prev) => ({ ...prev, discount_amount: e.target.value }))
                }
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'विलंब शुल्क (₹)' : 'Late Fee (₹)'}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={recordForm.late_fee_amount}
                onChange={(e) =>
                  setRecordForm((prev) => ({ ...prev, late_fee_amount: e.target.value }))
                }
                className="input-field"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'अंतिम तिथि *' : 'Due Date *'}
              </label>
              <input
                type="date"
                required
                value={recordForm.due_date}
                onChange={(e) => setRecordForm((prev) => ({ ...prev, due_date: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {t.common.status}
              </label>
              <select
                value={recordForm.status}
                onChange={(e) =>
                  setRecordForm((prev) => ({ ...prev, status: e.target.value as FeeStatus }))
                }
                className="input-field"
              >
                <option value="pending">
                  {language === 'hi' ? 'बकाया (स्वतः गणना)' : 'Auto (Pending/Overdue)'}
                </option>
                <option value="waived">{language === 'hi' ? 'माफ़ (Waived)' : 'Waived'}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-navy-800">
              {language === 'hi' ? 'टिप्पणी' : 'Notes'}
            </label>
            <textarea
              rows={2}
              value={recordForm.notes}
              onChange={(e) => setRecordForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="input-field"
            />
          </div>
        </form>
      </Modal>

      {/* Multi-Head Fee Collection Modal */}
      <Modal
        open={collectModalOpen}
        onClose={() => setCollectModalOpen(false)}
        title={language === 'hi' ? 'बहु-मद शुल्क संग्रह' : 'Collect Fee (Multi-Head Receipt)'}
        subtitle={
          language === 'hi'
            ? 'एक ही रसीद में ट्यूशन, बस, वार्षिक शुल्क और अन्य मदें एकत्र करें।'
            : 'Select multiple fee heads (Tuition, Bus, Annual, Exam, Other) to generate one itemized receipt.'
        }
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCollectModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="collect-fee-form"
              disabled={isSaving || collectTotals.payingTotal <= 0}
              className="btn-primary bg-emerald-700 hover:bg-emerald-800"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {language === 'hi'
                  ? `भुगतान लें • ${formatCurrencyINR(collectTotals.payingTotal)}`
                  : `Collect ${formatCurrencyINR(collectTotals.payingTotal)} & Print Receipt`}
              </span>
            </button>
          </>
        }
      >
        <form id="collect-fee-form" onSubmit={handleCollectSubmit} className="space-y-5">
          {/* Student Selector */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'छात्र चुनें *' : 'Select Student *'}
              </label>
              <select
                required
                value={collectStudentId}
                onChange={(e) => {
                  setCollectStudentId(e.target.value);
                  initCollectSelectionForStudent(e.target.value);
                }}
                className="input-field"
              >
                {students.map((stu) => (
                  <option key={stu.id} value={stu.id}>
                    {fullName(stu.first_name, stu.last_name)} ({stu.admission_number}) —{' '}
                    {classMap.get(stu.class_id)?.name ?? ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'रसीद संख्या *' : 'Receipt Number *'}
              </label>
              <input
                type="text"
                required
                value={collectForm.receipt_number}
                onChange={(e) =>
                  setCollectForm((prev) => ({ ...prev, receipt_number: e.target.value }))
                }
                className="input-field font-mono"
              />
            </div>
          </div>

          {/* Per-Student Bus / Transport Opt-In Toggle */}
          {(() => {
            const stu = studentMap.get(collectStudentId);
            if (!stu) return null;
            return (
              <div
                className={cn(
                  'flex flex-col gap-2 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between',
                  stu.uses_transport
                    ? 'border-amber-200 bg-amber-50/60'
                    : 'border-slate-200 bg-surface-muted/60'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <Bus
                    className={cn(
                      'h-4 w-4 shrink-0',
                      stu.uses_transport ? 'text-amber-600' : 'text-slate-400'
                    )}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-bold text-navy-900">
                      {language === 'hi'
                        ? 'स्कूल बस / परिवहन सुविधा'
                        : 'Uses School Bus / Transport'}
                      {stu.uses_transport && stu.transport_route && (
                        <span className="ml-2 font-normal text-amber-800">
                          ({stu.transport_route})
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {stu.uses_transport
                        ? language === 'hi'
                          ? 'सक्रिय — बस शुल्क स्वतः शामिल किया गया है।'
                          : 'Opted In — Transport / Bus Fee is automatically included.'
                        : language === 'hi'
                          ? 'बंद — बस शुल्क स्वतः हटाया गया है।'
                          : 'Opted Out — Transport / Bus Fee is automatically excluded.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleStudentTransport(stu, !stu.uses_transport)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                    stu.uses_transport
                      ? 'bg-white text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50'
                      : 'bg-amber-600 text-white hover:bg-amber-700'
                  )}
                >
                  {stu.uses_transport
                    ? language === 'hi'
                      ? 'बस शुल्क हटाएं'
                      : 'Remove Bus Opt-In'
                    : language === 'hi'
                      ? 'बस सेवा चालू करें'
                      : 'Enable Bus'}
                </button>
              </div>
            );
          })()}

          {/* Existing Pending Fee Heads */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {language === 'hi' ? 'बकाया शुल्क मदें' : 'Pending Fee Heads'}
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadClassFeeStructures}
                  className="inline-flex items-center gap-1 rounded-lg bg-navy-50 px-2.5 py-1 text-xs font-semibold text-navy-800 hover:bg-navy-100"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {language === 'hi'
                      ? 'कक्षा शुल्क संरचना लोड करें'
                      : 'Load Class Fee Heads'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleAddExtraHead}
                  className="inline-flex items-center gap-1 rounded-lg bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 hover:bg-accent-100"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {language === 'hi' ? 'अतिरिक्त मद जोड़ें' : 'Add Extra Head'}
                  </span>
                </button>
              </div>
            </div>

            {collectStudentPendingRecords.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500">
                {language === 'hi'
                  ? 'इस छात्र के लिए कोई बकाया इनवॉइस नहीं है। आप ऊपर से अतिरिक्त शुल्क मद जोड़ सकते हैं।'
                  : 'No unpaid invoices for this student. Use "Add Extra Head" above to collect an ad-hoc charge.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
                {collectStudentPendingRecords.map((rec) => {
                  const bal = Math.max(0, netPayable(rec) - Number(rec.amount_paid));
                  const typeMeta = FEE_TYPE_META[rec.fee_type ?? 'tuition'];
                  const checked = Boolean(collectSelected[rec.id]);
                  return (
                    <div
                      key={rec.id}
                      className={cn(
                        'flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between',
                        checked ? 'bg-emerald-50/40' : 'bg-white'
                      )}
                    >
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setCollectSelected((prev) => ({
                              ...prev,
                              [rec.id]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              label={language === 'hi' ? typeMeta.hi : typeMeta.en}
                              tone={typeMeta.tone}
                            />
                            {(rec.fee_type ?? 'tuition') === 'transport' &&
                              !studentMap.get(collectStudentId)?.uses_transport && (
                                <StatusBadge
                                  label={
                                    language === 'hi'
                                      ? 'बस बंद (वैकल्पिक)'
                                      : 'Opted Out of Bus'
                                  }
                                  tone="slate"
                                />
                              )}
                            <span className="font-mono text-[11px] text-slate-400">
                              {rec.invoice_number}
                            </span>
                          </div>
                          <p className="mt-0.5 text-sm font-semibold text-navy-900">
                            {rec.title}
                            {rec.head_label && (
                              <span className="ml-1.5 text-xs font-normal text-slate-500">
                                ({rec.head_label})
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {language === 'hi' ? 'शेष बकाया:' : 'Due balance:'}{' '}
                            <strong className="text-navy-800">{formatCurrencyINR(bal)}</strong> •{' '}
                            {formatDateShort(rec.due_date, language)}
                          </p>
                        </div>
                      </label>

                      <div className="flex items-center gap-2 pl-7 sm:pl-0">
                        <span className="text-xs font-medium text-slate-500">₹</span>
                        <input
                          type="number"
                          min="0"
                          max={bal}
                          step="1"
                          disabled={!checked}
                          value={collectAmounts[rec.id] ?? ''}
                          onChange={(e) =>
                            setCollectAmounts((prev) => ({
                              ...prev,
                              [rec.id]: e.target.value,
                            }))
                          }
                          className="input-field w-32 py-1.5 text-right text-sm font-semibold disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Ad-hoc Extra Heads */}
            {extraHeads.length > 0 && (
              <div className="space-y-2 rounded-xl border border-accent-200 bg-accent-50/40 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-accent-800">
                  {language === 'hi'
                    ? 'अतिरिक्त / तत्काल शुल्क मदें'
                    : 'Additional On-Spot Fee Heads'}
                </p>
                {extraHeads.map((ex) => (
                  <div key={ex.id} className="grid gap-2 sm:grid-cols-12 sm:items-center">
                    <select
                      value={ex.fee_type}
                      onChange={(e) => {
                        const nextType = e.target.value as FeeType;
                        setExtraHeads((prev) =>
                          prev.map((item) =>
                            item.id === ex.id
                              ? {
                                  ...item,
                                  fee_type: nextType,
                                  title: FEE_TYPE_META[nextType].categoryDefault,
                                }
                              : item
                          )
                        );
                      }}
                      className="input-field py-1.5 text-xs sm:col-span-3"
                    >
                      {FEE_TYPE_ORDER.map((ft) => (
                        <option key={ft} value={ft}>
                          {language === 'hi' ? FEE_TYPE_META[ft].hi : FEE_TYPE_META[ft].en}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={ex.title}
                      onChange={(e) =>
                        setExtraHeads((prev) =>
                          prev.map((item) =>
                            item.id === ex.id ? { ...item, title: e.target.value } : item
                          )
                        )
                      }
                      placeholder={language === 'hi' ? 'विवरण' : 'Particulars'}
                      className="input-field py-1.5 text-xs sm:col-span-4"
                    />
                    <input
                      type="text"
                      value={ex.head_label}
                      onChange={(e) =>
                        setExtraHeads((prev) =>
                          prev.map((item) =>
                            item.id === ex.id ? { ...item, head_label: e.target.value } : item
                          )
                        )
                      }
                      placeholder={language === 'hi' ? 'रूट/नोट' : 'Route/Note'}
                      className="input-field py-1.5 text-xs sm:col-span-2"
                    />
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={ex.amount}
                      onChange={(e) =>
                        setExtraHeads((prev) =>
                          prev.map((item) =>
                            item.id === ex.id ? { ...item, amount: e.target.value } : item
                          )
                        )
                      }
                      placeholder="₹"
                      className="input-field py-1.5 text-right text-xs font-semibold sm:col-span-2"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setExtraHeads((prev) => prev.filter((item) => item.id !== ex.id))
                      }
                      className="flex justify-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 sm:col-span-1"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Payment Summary */}
          <div className="grid grid-cols-3 gap-3 rounded-xl bg-navy-900 p-4 text-center text-white">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-300">
                {language === 'hi' ? 'चुनी गई मदें' : 'Heads Selected'}
              </p>
              <p className="mt-1 font-display text-xl font-bold">{collectTotals.selectedCount}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-emerald-300">
                {language === 'hi' ? 'कुल भुगतान' : 'Paying Now'}
              </p>
              <p className="mt-1 font-display text-xl font-bold text-emerald-300">
                {formatCurrencyINR(collectTotals.payingTotal)}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-amber-300">
                {language === 'hi' ? 'शेष बकाया' : 'Pending After'}
              </p>
              <p className="mt-1 font-display text-xl font-bold text-amber-300">
                {formatCurrencyINR(collectTotals.pendingAfterPayment)}
              </p>
            </div>
          </div>

          {/* Payment Details */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'भुगतान माध्यम *' : 'Payment Mode *'}
              </label>
              <select
                value={collectForm.payment_method}
                onChange={(e) =>
                  setCollectForm((prev) => ({
                    ...prev,
                    payment_method: e.target.value as PaymentMethod,
                  }))
                }
                className="input-field"
              >
                {Object.entries(PAYMENT_METHOD_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {language === 'hi' ? meta.hi : meta.en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'भुगतान तिथि *' : 'Payment Date *'}
              </label>
              <input
                type="date"
                required
                value={collectForm.payment_date}
                onChange={(e) =>
                  setCollectForm((prev) => ({ ...prev, payment_date: e.target.value }))
                }
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'संदर्भ (UPI/UTR/चेक)' : 'Txn Reference'}
              </label>
              <input
                type="text"
                value={collectForm.transaction_reference}
                onChange={(e) =>
                  setCollectForm((prev) => ({
                    ...prev,
                    transaction_reference: e.target.value,
                  }))
                }
                placeholder="Optional"
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-navy-800">
              {language === 'hi' ? 'टिप्पणी' : 'Receipt Remarks'}
            </label>
            <input
              type="text"
              value={collectForm.notes}
              onChange={(e) => setCollectForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Optional note printed on receipt"
              className="input-field"
            />
          </div>
        </form>
      </Modal>

      {/* Printable Itemized Fee Receipt Modal (@media print) */}
      <Modal
        open={Boolean(activeReceipt)}
        onClose={() => setActiveReceipt(null)}
        title={language === 'hi' ? 'आइटमाइज़्ड शुल्क रसीद' : 'Itemized Fee Payment Receipt'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setActiveReceipt(null)}
              className="btn-secondary"
            >
              {t.common.close}
            </button>
            <button type="button" onClick={() => window.print()} className="btn-primary">
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>{language === 'hi' ? 'रसीद प्रिंट करें' : 'Print Receipt'}</span>
            </button>
          </>
        }
      >
        {activeReceipt && receiptDetails && (
          <div className="print-card space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
            {/* School Letterhead */}
            <div className="flex flex-col justify-between gap-4 border-b-2 border-navy-800 pb-4 sm:flex-row sm:items-start">
              <div>
                <BrandLogo subtitle={school?.motto ?? 'Modeling Excellence'} />
                {(school?.address_line1 || school?.city || school?.phone) && (
                  <p className="mt-2 text-[11px] text-slate-500">
                    {[school?.address_line1, school?.city, school?.state]
                      .filter(Boolean)
                      .join(', ')}
                    {school?.phone ? ` • Ph: ${school.phone}` : ''}
                  </p>
                )}
              </div>
              <div className="text-left sm:text-right">
                <span className="inline-flex rounded-full bg-navy-900 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                  {language === 'hi' ? 'शुल्क भुगतान रसीद' : 'FEE PAYMENT RECEIPT'}
                </span>
                <p className="mt-2 font-mono text-sm font-bold text-navy-900">
                  {activeReceipt.displayReceiptNumber}
                </p>
                <p className="text-xs text-slate-500">
                  {language === 'hi' ? 'दिनांक:' : 'Date:'}{' '}
                  {formatDateShort(activeReceipt.paymentDate, language)}
                </p>
              </div>
            </div>

            {/* Student & Payment Meta */}
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted/70 p-4 text-xs sm:grid-cols-4">
              <div>
                <p className="text-slate-500">{language === 'hi' ? 'छात्र' : 'Student Name'}</p>
                <p className="mt-0.5 font-bold text-navy-900">
                  {receiptDetails.student
                    ? fullName(receiptDetails.student.first_name, receiptDetails.student.last_name)
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">
                  {language === 'hi' ? 'कक्षा व सेक्शन' : 'Class & Section'}
                </p>
                <p className="mt-0.5 font-semibold text-navy-900">
                  {receiptDetails.student
                    ? `${classMap.get(receiptDetails.student.class_id)?.name ?? '—'} • ${sectionMap.get(receiptDetails.student.section_id)?.name ?? '—'}`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">
                  {language === 'hi' ? 'प्रवेश / रोल नं.' : 'Admission / Roll'}
                </p>
                <p className="mt-0.5 font-mono font-semibold text-navy-900">
                  {receiptDetails.student
                    ? `${receiptDetails.student.admission_number}${receiptDetails.student.roll_number ? ` / ${receiptDetails.student.roll_number}` : ''}`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">{language === 'hi' ? 'अभिभावक' : 'Father / Guardian'}</p>
                <p className="mt-0.5 font-semibold text-navy-900">
                  {receiptDetails.student?.father_name ||
                    receiptDetails.student?.guardian_name ||
                    '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">{language === 'hi' ? 'सत्र' : 'Session'}</p>
                <p className="mt-0.5 font-semibold text-navy-900">
                  {sessionMap.get(
                    receiptDetails.receiptLineItems[0]?.rec?.academic_session_id ?? ''
                  )?.name ??
                    activeSession?.name ??
                    '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">{language === 'hi' ? 'भुगतान माध्यम' : 'Payment Mode'}</p>
                <p className="mt-0.5 font-semibold text-navy-900">
                  {language === 'hi'
                    ? PAYMENT_METHOD_META[activeReceipt.paymentMethod].hi
                    : PAYMENT_METHOD_META[activeReceipt.paymentMethod].en}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-slate-500">
                  {language === 'hi' ? 'लेनदेन संदर्भ' : 'Transaction Reference'}
                </p>
                <p className="mt-0.5 font-mono font-semibold text-navy-900">
                  {activeReceipt.transactionReference || '—'}
                </p>
              </div>
            </div>

            {/* Itemized Fee Heads Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[520px] text-left text-xs sm:text-sm">
                <thead className="bg-navy-50 text-[11px] font-bold uppercase tracking-wide text-navy-800">
                  <tr>
                    <th className="px-4 py-2.5">{language === 'hi' ? 'क्र.' : '#'}</th>
                    <th className="px-4 py-2.5">{language === 'hi' ? 'शुल्क मद' : 'Fee Head'}</th>
                    <th className="px-4 py-2.5">
                      {language === 'hi' ? 'विवरण / इनवॉइस' : 'Particulars / Invoice'}
                    </th>
                    <th className="px-4 py-2.5 text-right">
                      {language === 'hi' ? 'कुल देय' : 'Net Due'}
                    </th>
                    <th className="px-4 py-2.5 text-right">
                      {language === 'hi' ? 'भुगतान राशि' : 'Paid Here'}
                    </th>
                    <th className="px-4 py-2.5 text-right">
                      {language === 'hi' ? 'बकाया' : 'Balance'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receiptDetails.receiptLineItems.map(({ pay, rec, feeType, net, balance }, idx) => (
                    <tr key={pay.id}>
                      <td className="px-4 py-2.5 text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-2.5 font-semibold text-navy-900">
                        {language === 'hi'
                          ? FEE_TYPE_META[feeType].hi
                          : FEE_TYPE_META[feeType].en}
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-navy-900">
                          {rec?.title ?? (language === 'hi' ? 'शुल्क भुगतान' : 'Fee Payment')}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {rec?.head_label ? `${rec.head_label} • ` : ''}
                          {rec?.invoice_number ?? pay.receipt_number}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-700">
                        {formatCurrencyINR(net)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                        {formatCurrencyINR(Number(pay.amount))}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-navy-800">
                        {formatCurrencyINR(balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals & Pending Balance */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-surface-muted/50 p-3.5 text-xs">
                <p className="font-semibold uppercase tracking-wide text-slate-500">
                  {language === 'hi' ? 'शब्दों में राशि' : 'Amount in Words'}
                </p>
                <p className="mt-1 font-semibold text-navy-900">
                  {amountToIndianWords(activeReceipt.totalAmount)}
                </p>
                {activeReceipt.notes && (
                  <p className="mt-2 text-slate-500">
                    <strong>{language === 'hi' ? 'टिप्पणी:' : 'Note:'}</strong>{' '}
                    {activeReceipt.notes}
                  </p>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                <div className="flex items-center justify-between text-emerald-800">
                  <span className="font-bold uppercase tracking-wide">
                    {language === 'hi' ? 'कुल भुगतान (इस रसीद में)' : 'Total Paid (This Receipt)'}
                  </span>
                  <span className="font-display text-lg font-bold">
                    {formatCurrencyINR(activeReceipt.totalAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-slate-600">
                  <span>
                    {language === 'hi' ? 'इन मदों का शेष बकाया' : 'Pending on Receipt Heads'}
                  </span>
                  <span className="font-semibold text-navy-900">
                    {formatCurrencyINR(receiptDetails.receiptHeadsBalance)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-rose-700">
                  <span className="font-semibold">
                    {language === 'hi' ? 'कुल छात्र बकाया' : 'Total Student Pending Balance'}
                  </span>
                  <span className="font-bold">
                    {formatCurrencyINR(receiptDetails.overallStudentPending)}
                  </span>
                </div>
              </div>
            </div>

            {/* Signatures */}
            <div className="mt-8 grid grid-cols-2 gap-8 pt-6 text-center text-[11px] text-slate-500">
              <div>
                <div className="mx-auto w-40 border-t border-slate-300 pt-1.5 font-semibold text-navy-800">
                  {language === 'hi' ? 'अभिभावक / जमाकर्ता हस्ताक्षर' : 'Depositor / Parent Signature'}
                </div>
              </div>
              <div>
                <div className="mx-auto w-40 border-t border-slate-300 pt-1.5 font-semibold text-navy-800">
                  {language === 'hi' ? 'अधिकृत हस्ताक्षरकर्ता' : 'Authorized Signatory'}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Generate Monthly Fees for Class Modal */}
      <Modal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        title={
          language === 'hi'
            ? 'कक्षा के लिए मासिक शुल्क जनरेट करें'
            : 'Generate Monthly Fees for Class'
        }
        subtitle={
          language === 'hi'
            ? 'कक्षा की सभी सक्रिय शुल्क संरचनाएं और बस रूट के अनुसार परिवहन शुल्क स्वतः गणना होंगे।'
            : 'Auto-calculates all matching class fee heads + exact Bus Fee (ONLY if student uses_transport is enabled). Duplicates are automatically skipped.'
        }
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkModalOpen(false)}
              className="btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="bulk-generate-form"
              disabled={isSaving || bulkSummary.toCreate === 0}
              className="btn-primary bg-navy-900 hover:bg-navy-800"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {language === 'hi'
                  ? `${bulkSummary.toCreate} शुल्क रिकॉर्ड जनरेट करें`
                  : `Generate ${bulkSummary.toCreate} Fee Record(s) • ${formatCurrencyINR(bulkSummary.totalAmount)}`}
              </span>
            </button>
          </>
        }
      >
        <form id="bulk-generate-form" onSubmit={handleBulkGenerate} className="space-y-5">
          {/* Controls */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'कक्षा चुनें *' : 'Class *'}
              </label>
              <select
                required
                value={bulkClassId}
                onChange={(e) => {
                  setBulkClassId(e.target.value);
                  setBulkExcludedKeys(new Set());
                  setBulkDiscounts({});
                }}
                className="input-field py-2 text-sm"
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
                {language === 'hi' ? 'बिलिंग माह *' : 'Billing Month *'}
              </label>
              <input
                type="month"
                required
                value={bulkMonth}
                onChange={(e) => {
                  setBulkMonth(e.target.value);
                  setBulkExcludedKeys(new Set());
                }}
                className="input-field py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy-800">
                {language === 'hi' ? 'अंतिम तिथि *' : 'Due Date *'}
              </label>
              <input
                type="date"
                required
                value={bulkDueDate}
                onChange={(e) => setBulkDueDate(e.target.value)}
                className="input-field py-2 text-sm"
              />
            </div>
          </div>

          {/* Frequencies */}
          <div className="rounded-xl border border-slate-200 bg-surface-muted/60 px-4 py-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {language === 'hi'
                ? 'शामिल शुल्क आवृत्तियाँ'
                : 'Include Fee Frequencies'}
            </p>
            <div className="flex flex-wrap gap-4">
              {(['monthly', 'quarterly', 'half_yearly', 'annual', 'one_time'] as FeeFrequency[]).map(
                (freq) => (
                  <label
                    key={freq}
                    className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy-900"
                  >
                    <input
                      type="checkbox"
                      checked={bulkFrequencies[freq]}
                      onChange={(e) =>
                        setBulkFrequencies((prev) => ({
                          ...prev,
                          [freq]: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-navy-800"
                    />
                    <span>
                      {language === 'hi'
                        ? FEE_FREQUENCY_META[freq].hi
                        : FEE_FREQUENCY_META[freq].en}
                    </span>
                  </label>
                )
              )}
            </div>
          </div>

          {/* Summary Bar */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {language === 'hi' ? 'सक्रिय छात्र' : 'Class Students'}
              </p>
              <p className="mt-0.5 font-display text-lg font-bold text-navy-900">
                {bulkClassStudents.length}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                {language === 'hi' ? 'नए रिकॉर्ड' : 'To Generate'}
              </p>
              <p className="mt-0.5 font-display text-lg font-bold text-emerald-800">
                {bulkSummary.toCreate}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                {language === 'hi' ? 'डुप्लिकेट छोड़े' : 'Skipped Duplicates'}
              </p>
              <p className="mt-0.5 font-display text-lg font-bold text-amber-800">
                {bulkSummary.skippedDuplicates}
              </p>
            </div>
            <div className="rounded-xl border border-navy-200 bg-navy-900 p-3 text-center text-white">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                {language === 'hi' ? 'कुल राशि' : 'Total Billing'}
              </p>
              <p className="mt-0.5 font-display text-lg font-bold">
                {formatCurrencyINR(bulkSummary.totalAmount)}
              </p>
            </div>
          </div>

          {/* Preview Table */}
          {bulkClassStudents.length === 0 ? (
            <EmptyState
              icon={CalendarPlus}
              title={
                language === 'hi'
                  ? 'इस कक्षा में कोई सक्रिय छात्र नहीं'
                  : 'No active students in this class'
              }
              description={
                language === 'hi'
                  ? 'कृपया कोई अन्य कक्षा चुनें या पहले छात्र जोड़ें।'
                  : 'Select another class or enroll students first.'
              }
              compact
            />
          ) : bulkPreviewLines.length === 0 ? (
            <EmptyState
              icon={Layers}
              title={
                language === 'hi'
                  ? 'कोई मेल खाती शुल्क संरचना नहीं'
                  : 'No matching fee structures found'
              }
              description={
                language === 'hi'
                  ? 'इस कक्षा और चयनित आवृत्तियों के लिए शुल्क संरचना जोड़ें।'
                  : 'Add active fee structures for this class or enable more frequencies above.'
              }
              compact
            />
          ) : (
            <div className="max-h-80 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="sticky top-0 bg-surface-muted text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 w-10">
                      <span className="sr-only">{language === 'hi' ? 'शामिल करें' : 'Include'}</span>
                    </th>
                    <th className="px-3 py-2.5">{language === 'hi' ? 'छात्र' : 'Student'}</th>
                    <th className="px-3 py-2.5">{language === 'hi' ? 'शुल्क मद' : 'Fee Head'}</th>
                    <th className="px-3 py-2.5">{language === 'hi' ? 'रूट / विवरण' : 'Details / Route'}</th>
                    <th className="px-3 py-2.5 text-right">{language === 'hi' ? 'राशि' : 'Amount'}</th>
                    <th className="px-3 py-2.5 text-right">{language === 'hi' ? 'छूट (₹)' : 'Discount (₹)'}</th>
                    <th className="px-3 py-2.5 text-right">{language === 'hi' ? 'स्थिति' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {bulkPreviewLines.map((line) => {
                    const typeMeta = FEE_TYPE_META[line.structure.fee_type ?? 'tuition'];
                    const excluded = bulkExcludedKeys.has(line.key);
                    const discount = bulkDiscounts[line.key] ?? '';
                    return (
                      <tr
                        key={line.key}
                        className={cn(
                          line.isDuplicate
                            ? 'bg-slate-50/70 opacity-65'
                            : excluded
                              ? 'bg-rose-50/30 opacity-70'
                              : 'hover:bg-slate-50/60'
                        )}
                      >
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            disabled={line.isDuplicate}
                            checked={!line.isDuplicate && !excluded}
                            onChange={(e) => {
                              setBulkExcludedKeys((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.delete(line.key);
                                else next.add(line.key);
                                return next;
                              });
                            }}
                            className="h-4 w-4 rounded border-slate-300 text-navy-800"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-navy-900">
                            {fullName(line.student.first_name, line.student.last_name)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {line.student.admission_number}
                          </p>
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge
                            label={language === 'hi' ? typeMeta.hi : typeMeta.en}
                            tone={typeMeta.tone}
                          />
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          <p className="font-medium text-navy-900">{line.structure.name}</p>
                          {line.headLabel && (
                            <p className="text-[11px] text-amber-800">{line.headLabel}</p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-navy-900">
                          {formatCurrencyINR(line.amount)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            min="0"
                            max={line.amount}
                            disabled={line.isDuplicate || excluded}
                            value={discount}
                            onChange={(e) =>
                              setBulkDiscounts((prev) => ({
                                ...prev,
                                [line.key]: e.target.value,
                              }))
                            }
                            placeholder="0"
                            className="input-field ml-auto w-20 py-1 text-right text-xs disabled:bg-slate-100"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {line.isDuplicate ? (
                            <StatusBadge
                              label={language === 'hi' ? 'पहले से मौजूद' : 'Already Generated'}
                              tone="amber"
                            />
                          ) : excluded ? (
                            <StatusBadge
                              label={language === 'hi' ? 'हटाया गया' : 'Skipped'}
                              tone="rose"
                            />
                          ) : (
                            <StatusBadge
                              label={language === 'hi' ? 'तैयार' : 'Ready'}
                              tone="emerald"
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={language === 'hi' ? 'रिकॉर्ड हटाएं?' : 'Delete Record?'}
        description={
          deleteTarget?.type === 'receipt'
            ? language === 'hi'
              ? `क्या आप रसीद "${deleteTarget.label}" (और इसकी सभी मद प्रविष्टियाँ) हटाना चाहते हैं? संबंधित इनवॉइस की बकाया राशि स्वतः अपडेट हो जाएगी।`
              : `Are you sure you want to delete receipt "${deleteTarget.label}" and all itemized payment lines inside it? Parent invoice balances will be recalculated automatically.`
            : language === 'hi'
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
