import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Building2,
  Calendar,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Megaphone,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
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
import { logActivity } from '@/lib/activityLog';
import { cn } from '@/lib/cn';
import { emptyToNull, formatDateShort, formatDbError } from '@/lib/dbErrors';
import { getSupabaseClient } from '@/lib/supabase';
import type { AppOutletContext } from '@/layouts/AppLayout';
import type {
  ClassRow,
  NoticeAudience,
  NoticePriority,
  NoticeRow,
  ProfileRow,
  SectionRow,
  TeacherAssignmentRow,
  TeacherRow,
} from '@/types/database';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

function nowDatetimeLocal(): string {
  return toDatetimeLocalValue(new Date().toISOString());
}

const AUDIENCE_META: Record<
  NoticeAudience,
  { en: string; hi: string; tone: 'sky' | 'navy' | 'emerald' | 'amber' | 'slate' }
> = {
  all: { en: 'All School', hi: 'संपूर्ण विद्यालय', tone: 'sky' },
  admins: { en: 'Admins', hi: 'प्रशासक', tone: 'navy' },
  teachers: { en: 'Teachers', hi: 'शिक्षक', tone: 'emerald' },
  students: { en: 'Students', hi: 'छात्र', tone: 'amber' },
  class: { en: 'Specific Class', hi: 'विशिष्ट कक्षा', tone: 'slate' },
};

const PRIORITY_META: Record<
  NoticePriority,
  { en: string; hi: string; tone: 'slate' | 'amber' | 'rose' }
> = {
  normal: { en: 'Normal', hi: 'सामान्य', tone: 'slate' },
  important: { en: 'Important', hi: 'महत्वपूर्ण', tone: 'amber' },
  urgent: { en: 'Urgent', hi: 'अत्यावश्यक', tone: 'rose' },
};

export function NoticesPage() {
  const { user } = useOutletContext<AppOutletContext>();
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const { schoolId, isLoading: isSchoolLoading, error: schoolError } = useSchoolContext(user);

  const isAdmin = user.role === 'super_admin' || user.role === 'school_admin';
  const isTeacher = user.role === 'teacher';

  const [notices, setNotices] = useState<NoticeRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [myTeacher, setMyTeacher] = useState<TeacherRow | null>(null);
  const [myAssignments, setMyAssignments] = useState<TeacherAssignmentRow[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [audienceFilter, setAudienceFilter] = useState<NoticeAudience | 'all_filter'>('all_filter');
  const [priorityFilter, setPriorityFilter] = useState<NoticePriority | 'all_filter'>('all_filter');
  const [showDrafts, setShowDrafts] = useState(true);
  const [showExpired, setShowExpired] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState<NoticeRow | null>(null);
  const [form, setForm] = useState({
    title: '',
    content: '',
    audience: 'all' as NoticeAudience,
    priority: 'normal' as NoticePriority,
    class_id: '',
    section_id: '',
    attachment_url: '',
    publish_at: nowDatetimeLocal(),
    expires_at: '',
    is_pinned: false,
    is_published: true,
  });

  // View full notice modal
  const [viewingNotice, setViewingNotice] = useState<NoticeRow | null>(null);

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<NoticeRow | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [noticesRes, clsRes, secRes] = await Promise.all([
        supabase
          .from('notices')
          .select('*')
          .order('is_pinned', { ascending: false })
          .order('publish_at', { ascending: false }),
        supabase
          .from('classes')
          .select('*')
          .eq('is_active', true)
          .order('numeric_level', { ascending: true })
          .order('name', { ascending: true }),
        supabase.from('sections').select('*').eq('is_active', true).order('name', { ascending: true }),
      ]);

      if (noticesRes.error) throw noticesRes.error;
      if (clsRes.error) throw clsRes.error;
      if (secRes.error) throw secRes.error;

      setNotices(noticesRes.data ?? []);
      setClasses(clsRes.data ?? []);
      setSections(secRes.data ?? []);

      if (isAdmin) {
        const profRes = await supabase
          .from('profiles')
          .select('*')
          .order('full_name', { ascending: true });
        if (!profRes.error) {
          setProfiles(profRes.data ?? []);
        }
      } else if (isTeacher) {
        const [tchRes, assignRes] = await Promise.all([
          supabase.from('teachers').select('*').eq('profile_id', user.id).maybeSingle(),
          supabase.from('teacher_assignments').select('*').eq('is_active', true),
        ]);
        if (tchRes.error) throw tchRes.error;
        if (assignRes.error) throw assignRes.error;
        setMyTeacher(tchRes.data ?? null);
        setMyAssignments(assignRes.data ?? []);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, isHi ? 'सूचनाएं लोड करने में त्रुटि।' : 'Failed to load notices.'),
      });
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, isHi, isTeacher, user.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  // Classes/sections teachers are authorized to target (matches RLS notices_insert_policy)
  const assignableClassIds = useMemo(() => {
    if (isAdmin) return new Set(classes.map((c) => c.id));
    if (!isTeacher) return new Set<string>();
    const ids = new Set<string>();
    for (const a of myAssignments) ids.add(a.class_id);
    if (myTeacher) {
      for (const s of sections) {
        if (s.class_teacher_id === myTeacher.id) ids.add(s.class_id);
      }
    }
    return ids;
  }, [classes, isAdmin, isTeacher, myAssignments, myTeacher, sections]);

  const assignableClasses = useMemo(
    () => classes.filter((c) => assignableClassIds.has(c.id)),
    [assignableClassIds, classes]
  );

  const formSections = useMemo(() => {
    if (!form.class_id) return [];
    const inClass = sections.filter((s) => s.class_id === form.class_id);
    if (isAdmin) return inClass;
    if (isTeacher) {
      const assignedSecIds = new Set(myAssignments.map((a) => a.section_id));
      if (myTeacher) {
        for (const s of sections) {
          if (s.class_teacher_id === myTeacher.id) assignedSecIds.add(s.id);
        }
      }
      return inClass.filter((s) => assignedSecIds.has(s.id));
    }
    return inClass;
  }, [form.class_id, isAdmin, isTeacher, myAssignments, myTeacher, sections]);

  const canCreateNotice = isAdmin || (isTeacher && assignableClasses.length > 0);

  const canManageNotice = useCallback(
    (notice: NoticeRow) => {
      if (isAdmin) return true;
      if (isTeacher && notice.published_by === user.id) return true;
      return false;
    },
    [isAdmin, isTeacher, user.id]
  );

  const nowMs = Date.now();
  const isExpired = (notice: NoticeRow) =>
    Boolean(notice.expires_at && new Date(notice.expires_at).getTime() < nowMs);

  const filteredNotices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notices.filter((n) => {
      if (audienceFilter !== 'all_filter' && n.audience !== audienceFilter) return false;
      if (priorityFilter !== 'all_filter' && n.priority !== priorityFilter) return false;
      if (!showDrafts && !n.is_published) return false;
      if (!showExpired && isExpired(n)) return false;
      if (q) {
        const hay = `${n.title} ${n.content}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [audienceFilter, notices, priorityFilter, searchQuery, showDrafts, showExpired]);

  const kpis = useMemo(() => {
    const total = notices.length;
    const pinned = notices.filter((n) => n.is_pinned).length;
    const urgent = notices.filter((n) => n.priority === 'urgent' && n.is_published && !isExpired(n)).length;
    const drafts = notices.filter((n) => !n.is_published).length;
    return { total, pinned, urgent, drafts };
  }, [notices]);

  const openCreateModal = () => {
    setEditingNotice(null);
    const defaultClassId = isTeacher ? assignableClasses[0]?.id ?? '' : '';
    setForm({
      title: '',
      content: '',
      audience: isTeacher ? 'class' : 'all',
      priority: 'normal',
      class_id: defaultClassId,
      section_id: '',
      attachment_url: '',
      publish_at: nowDatetimeLocal(),
      expires_at: '',
      is_pinned: false,
      is_published: true,
    });
    setFormOpen(true);
  };

  const openEditModal = (notice: NoticeRow) => {
    setEditingNotice(notice);
    setForm({
      title: notice.title,
      content: notice.content,
      audience: notice.audience,
      priority: notice.priority,
      class_id: notice.class_id ?? '',
      section_id: notice.section_id ?? '',
      attachment_url: notice.attachment_url ?? '',
      publish_at: toDatetimeLocalValue(notice.publish_at) || nowDatetimeLocal(),
      expires_at: toDatetimeLocalValue(notice.expires_at),
      is_pinned: notice.is_pinned,
      is_published: notice.is_published,
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!schoolId) return;

    const title = form.title.trim();
    const content = form.content.trim();
    if (!title || !content) {
      setFeedback({
        type: 'error',
        message: isHi ? 'कृपया शीर्षक और विवरण दोनों भरें।' : 'Please enter both title and content.',
      });
      return;
    }

    const effectiveAudience: NoticeAudience = isTeacher ? 'class' : form.audience;
    if (effectiveAudience === 'class' && !form.class_id) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'कक्षा-विशिष्ट सूचना के लिए कक्षा चुनना आवश्यक है।'
          : 'Please select a target class for a class-specific notice.',
      });
      return;
    }

    const attachmentUrl = form.attachment_url.trim();
    if (attachmentUrl && !isSafeHttpUrl(attachmentUrl)) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'अटैचमेंट लिंक http:// या https:// से शुरू होना चाहिए।'
          : 'Attachment URL must start with http:// or https://.',
      });
      return;
    }

    const publishIso = form.publish_at
      ? new Date(form.publish_at).toISOString()
      : new Date().toISOString();
    const expiresIso = form.expires_at ? new Date(form.expires_at).toISOString() : null;

    if (expiresIso && new Date(expiresIso).getTime() < new Date(publishIso).getTime()) {
      setFeedback({
        type: 'error',
        message: isHi
          ? 'समाप्ति समय प्रकाशन समय से पहले नहीं हो सकता।'
          : 'Expiry date/time cannot be earlier than publish date/time.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        school_id: schoolId,
        title,
        content,
        audience: effectiveAudience,
        priority: form.priority,
        class_id: effectiveAudience === 'class' ? emptyToNull(form.class_id) : null,
        section_id: effectiveAudience === 'class' ? emptyToNull(form.section_id) : null,
        attachment_url: emptyToNull(attachmentUrl),
        published_by: editingNotice ? editingNotice.published_by ?? user.id : user.id,
        publish_at: publishIso,
        expires_at: expiresIso,
        is_pinned: isAdmin ? form.is_pinned : editingNotice?.is_pinned ?? false,
        is_published: form.is_published,
      };

      if (editingNotice) {
        const { error } = await supabase
          .from('notices')
          .update(payload)
          .eq('id', editingNotice.id);
        if (error) throw error;

        void logActivity({
          user,
          schoolId,
          action: 'update',
          entityType: 'notices',
          entityId: editingNotice.id,
          description: `Updated notice "${title}" (${effectiveAudience})`,
          metadata: { priority: form.priority, audience: effectiveAudience, is_published: form.is_published },
        });
        setFeedback({
          type: 'success',
          message: isHi ? 'सूचना सफलतापूर्वक अपडेट हो गई।' : 'Notice updated successfully.',
        });
      } else {
        const { data, error } = await supabase
          .from('notices')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;

        void logActivity({
          user,
          schoolId,
          action: 'create',
          entityType: 'notices',
          entityId: data?.id ?? null,
          description: `Published notice "${title}" (${effectiveAudience})`,
          metadata: { priority: form.priority, audience: effectiveAudience, is_published: form.is_published },
        });
        setFeedback({
          type: 'success',
          message: isHi ? 'नई सूचना प्रकाशित हो गई।' : 'Notice saved successfully.',
        });
      }

      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, isHi ? 'सूचना सहेजने में विफल।' : 'Failed to save notice.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePin = async (notice: NoticeRow) => {
    if (!isAdmin) return;
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const nextPinned = !notice.is_pinned;
      const { error } = await supabase
        .from('notices')
        .update({ is_pinned: nextPinned })
        .eq('id', notice.id);
      if (error) throw error;

      void logActivity({
        user,
        schoolId,
        action: 'update',
        entityType: 'notices',
        entityId: notice.id,
        description: `${nextPinned ? 'Pinned' : 'Unpinned'} notice "${notice.title}"`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, 'Failed to update pin status.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePublish = async (notice: NoticeRow) => {
    if (!canManageNotice(notice)) return;
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const nextPublished = !notice.is_published;
      const { error } = await supabase
        .from('notices')
        .update({ is_published: nextPublished })
        .eq('id', notice.id);
      if (error) throw error;

      void logActivity({
        user,
        schoolId,
        action: 'update',
        entityType: 'notices',
        entityId: notice.id,
        description: `${nextPublished ? 'Published' : 'Unpublished'} notice "${notice.title}"`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, 'Failed to update publish status.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('notices').delete().eq('id', deleteTarget.id);
      if (error) throw error;

      void logActivity({
        user,
        schoolId,
        action: 'delete',
        entityType: 'notices',
        entityId: deleteTarget.id,
        description: `Deleted notice "${deleteTarget.title}"`,
      });
      setDeleteTarget(null);
      if (viewingNotice?.id === deleteTarget.id) setViewingNotice(null);
      setFeedback({
        type: 'success',
        message: isHi ? 'सूचना हटा दी गई।' : 'Notice deleted successfully.',
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatDbError(err, isHi ? 'सूचना हटाने में विफल।' : 'Failed to delete notice.'),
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={t.common.liveTag} tone="emerald" />
            {!canCreateNotice && <StatusBadge label={t.common.readOnly} tone="slate" />}
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-navy-900">
            {isHi ? 'सूचनाएं एवं घोषणाएं' : 'Notices & Announcements'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin
              ? isHi
                ? 'विद्यालय-स्तरीय, भूमिका-आधारित या कक्षा-विशिष्ट सूचनाएं प्रकाशित और प्रबंधित करें।'
                : 'Publish, pin, edit, and filter school-wide, role-targeted, or class-specific notices.'
              : isTeacher
                ? isHi
                  ? 'विद्यालय की सूचनाएं देखें और अपनी आवंटित कक्षाओं के लिए सूचनाएं साझा करें।'
                  : 'View school notices and post announcements to your assigned classes.'
                : isHi
                  ? 'विद्यालय और अपनी कक्षा से संबंधित सभी नवीनतम सूचनाएं देखें।'
                  : 'Stay updated with school-wide and class announcements.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="btn-secondary px-3.5 py-2 text-xs"
          >
            <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} aria-hidden="true" />
            <span>{t.common.refresh}</span>
          </button>
          {canCreateNotice && (
            <button type="button" onClick={openCreateModal} className="btn-primary px-4 py-2 text-xs">
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{isHi ? 'नई सूचना प्रकाशित करें' : 'New Notice'}</span>
            </button>
          )}
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* KPI Cards */}
      <div className={cn('grid grid-cols-2 gap-3 sm:gap-4', isAdmin ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        <div className="school-card p-4">
          <p className="text-xs font-medium text-slate-500">
            {isHi ? 'कुल सूचनाएं' : 'Total Notices'}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-navy-900">
            {isLoading ? '—' : kpis.total}
          </p>
        </div>
        <div className="school-card p-4">
          <p className="text-xs font-medium text-slate-500">
            {isHi ? 'पिन की गई' : 'Pinned'}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-accent-700">
            {isLoading ? '—' : kpis.pinned}
          </p>
        </div>
        <div className="school-card p-4">
          <p className="text-xs font-medium text-slate-500">
            {isHi ? 'अत्यावश्यक सक्रिय' : 'Active Urgent'}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-rose-600">
            {isLoading ? '—' : kpis.urgent}
          </p>
        </div>
        {isAdmin && (
          <div className="school-card p-4">
            <p className="text-xs font-medium text-slate-500">
              {isHi ? 'ड्राफ्ट' : 'Drafts'}
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-amber-600">
              {isLoading ? '—' : kpis.drafts}
            </p>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="school-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isHi ? 'शीर्षक या सामग्री से खोजें...' : 'Search notice title or content...'
              }
              className="input-field py-2 pl-9"
            />
          </div>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as NoticePriority | 'all_filter')}
            className="input-field py-2 md:w-44"
          >
            <option value="all_filter">{isHi ? 'सभी प्राथमिकताएं' : 'All Priorities'}</option>
            {(Object.keys(PRIORITY_META) as NoticePriority[]).map((p) => (
              <option key={p} value={p}>
                {isHi ? PRIORITY_META[p].hi : PRIORITY_META[p].en}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'all_filter', label: t.common.all },
                { key: 'all', label: isHi ? AUDIENCE_META.all.hi : AUDIENCE_META.all.en },
                { key: 'teachers', label: isHi ? AUDIENCE_META.teachers.hi : AUDIENCE_META.teachers.en },
                { key: 'students', label: isHi ? AUDIENCE_META.students.hi : AUDIENCE_META.students.en },
                { key: 'class', label: isHi ? AUDIENCE_META.class.hi : AUDIENCE_META.class.en },
                ...(isAdmin
                  ? [{ key: 'admins', label: isHi ? AUDIENCE_META.admins.hi : AUDIENCE_META.admins.en }]
                  : []),
              ] as { key: NoticeAudience | 'all_filter'; label: string }[]
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setAudienceFilter(chip.key)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                  audienceFilter === chip.key
                    ? 'bg-navy-800 text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
            {isAdmin && (
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showDrafts}
                  onChange={(e) => setShowDrafts(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
                />
                <span>{isHi ? 'ड्राफ्ट दिखाएं' : 'Show drafts'}</span>
              </label>
            )}
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={showExpired}
                onChange={(e) => setShowExpired(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
              />
              <span>{isHi ? 'समाप्त दिखाएं' : 'Show expired'}</span>
            </label>
          </div>
        </div>
      </div>

      {/* Notices Feed */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="school-card h-32 animate-pulse bg-slate-100/70" />
          ))}
        </div>
      ) : filteredNotices.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title={isHi ? 'कोई सूचना नहीं मिली' : 'No Notices Found'}
          description={
            notices.length === 0
              ? canCreateNotice
                ? isHi
                  ? 'विद्यालय या कक्षा के लिए अपनी पहली घोषणा प्रकाशित करें।'
                  : 'Publish your first school or class announcement to keep everyone informed.'
                : isHi
                  ? 'अभी तक कोई सूचना प्रकाशित नहीं की गई है।'
                  : 'No announcements have been published yet.'
              : isHi
                ? 'चयनित फ़िल्टर से कोई सूचना मेल नहीं खाती।'
                : 'Try adjusting your search or audience filters.'
          }
          action={
            notices.length === 0 && canCreateNotice ? (
              <button type="button" onClick={openCreateModal} className="btn-primary">
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{isHi ? 'पहली सूचना बनाएं' : 'Create First Notice'}</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredNotices.map((notice) => {
            const aud = AUDIENCE_META[notice.audience];
            const pri = PRIORITY_META[notice.priority];
            const cls = notice.class_id ? classMap.get(notice.class_id) : null;
            const sec = notice.section_id ? sectionMap.get(notice.section_id) : null;
            const author = notice.published_by ? profileMap.get(notice.published_by) : null;
            const expired = isExpired(notice);
            const manageable = canManageNotice(notice);

            return (
              <article
                key={notice.id}
                className={cn(
                  'school-card-hover p-5 transition-all',
                  notice.is_pinned && 'border-accent-300 bg-accent-50/20',
                  expired && 'opacity-75'
                )}
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {notice.is_pinned && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          <Pin className="h-3 w-3" aria-hidden="true" />
                          {isHi ? 'पिन' : 'Pinned'}
                        </span>
                      )}
                      <StatusBadge label={isHi ? pri.hi : pri.en} tone={pri.tone} />
                      <StatusBadge label={isHi ? aud.hi : aud.en} tone={aud.tone} />
                      {notice.audience === 'class' && cls && (
                        <StatusBadge
                          label={`${cls.name}${sec ? ` — ${sec.name}` : ''}`}
                          tone="navy"
                        />
                      )}
                      {!notice.is_published && (
                        <StatusBadge label={isHi ? 'ड्राफ्ट' : 'Draft'} tone="amber" />
                      )}
                      {expired && (
                        <StatusBadge label={isHi ? 'समाप्त' : 'Expired'} tone="slate" />
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setViewingNotice(notice)}
                      className="mt-2.5 text-left font-display text-base font-bold text-navy-900 transition-colors hover:text-accent-700 sm:text-lg"
                    >
                      {notice.title}
                    </button>
                    <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                      {notice.content}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {isHi ? 'प्रकाशन:' : 'Published:'}{' '}
                        {formatDateShort(notice.publish_at, language)}
                      </span>
                      {notice.expires_at && (
                        <span>
                          {isHi ? 'समाप्ति:' : 'Expires:'}{' '}
                          {formatDateShort(notice.expires_at, language)}
                        </span>
                      )}
                      {author && (
                        <span>
                          {isHi ? 'द्वारा:' : 'By:'} {author.full_name}
                        </span>
                      )}
                      {notice.attachment_url && isSafeHttpUrl(notice.attachment_url) && (
                        <a
                          href={notice.attachment_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-accent-700 hover:underline"
                        >
                          <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isHi ? 'अटैचमेंट देखें' : 'View Attachment'}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>

                  {manageable && (
                    <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void handleTogglePin(notice)}
                          disabled={isSaving}
                          title={
                            notice.is_pinned
                              ? isHi
                                ? 'अनपिन करें'
                                : 'Unpin'
                              : isHi
                                ? 'पिन करें'
                                : 'Pin to top'
                          }
                          aria-label={notice.is_pinned ? 'Unpin notice' : 'Pin notice'}
                          className={cn(
                            'flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 transition-colors',
                            notice.is_pinned
                              ? 'bg-accent-50 text-accent-700 border-accent-200'
                              : 'bg-white text-slate-500 hover:bg-slate-50 hover:text-navy-900'
                          )}
                        >
                          {notice.is_pinned ? (
                            <PinOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Pin className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleTogglePublish(notice)}
                        disabled={isSaving}
                        title={
                          notice.is_published
                            ? isHi
                              ? 'ड्राफ्ट में भेजें'
                              : 'Unpublish'
                            : isHi
                              ? 'प्रकाशित करें'
                              : 'Publish'
                        }
                        aria-label={notice.is_published ? 'Unpublish notice' : 'Publish notice'}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-navy-900"
                      >
                        {notice.is_published ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(notice)}
                        aria-label={t.common.edit}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-navy-900"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(notice)}
                        aria-label={t.common.delete}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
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

      {/* View Full Notice Modal */}
      <Modal
        open={Boolean(viewingNotice)}
        onClose={() => setViewingNotice(null)}
        title={viewingNotice?.title ?? ''}
        subtitle={
          viewingNotice
            ? `${isHi ? 'प्रकाशन:' : 'Published:'} ${formatDateShort(viewingNotice.publish_at, language)}`
            : undefined
        }
        footer={
          <button type="button" onClick={() => setViewingNotice(null)} className="btn-secondary">
            {t.common.close}
          </button>
        }
      >
        {viewingNotice && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label={isHi ? PRIORITY_META[viewingNotice.priority].hi : PRIORITY_META[viewingNotice.priority].en}
                tone={PRIORITY_META[viewingNotice.priority].tone}
              />
              <StatusBadge
                label={isHi ? AUDIENCE_META[viewingNotice.audience].hi : AUDIENCE_META[viewingNotice.audience].en}
                tone={AUDIENCE_META[viewingNotice.audience].tone}
              />
              {viewingNotice.audience === 'class' && viewingNotice.class_id && (
                <StatusBadge
                  label={`${classMap.get(viewingNotice.class_id)?.name ?? ''}${
                    viewingNotice.section_id
                      ? ` — ${sectionMap.get(viewingNotice.section_id)?.name ?? ''}`
                      : ''
                  }`}
                  tone="navy"
                />
              )}
              {viewingNotice.is_pinned && (
                <StatusBadge label={isHi ? 'पिन की गई' : 'Pinned'} tone="sky" />
              )}
            </div>
            <p className="whitespace-pre-line text-sm leading-relaxed text-navy-900">
              {viewingNotice.content}
            </p>
            {viewingNotice.attachment_url && isSafeHttpUrl(viewingNotice.attachment_url) && (
              <a
                href={viewingNotice.attachment_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-accent-200 bg-accent-50 px-4 py-2.5 text-xs font-semibold text-accent-800 hover:bg-accent-100"
              >
                <Paperclip className="h-4 w-4" aria-hidden="true" />
                <span>{isHi ? 'संलग्न दस्तावेज़ खोलें' : 'Open Attached Document'}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => !isSaving && setFormOpen(false)}
        title={
          editingNotice
            ? isHi
              ? 'सूचना संपादित करें'
              : 'Edit Notice'
            : isHi
              ? 'नई सूचना प्रकाशित करें'
              : 'Publish New Notice'
        }
        subtitle={
          isTeacher
            ? isHi
              ? 'शिक्षक केवल अपनी आवंटित कक्षाओं/सेक्शन के लिए सूचना प्रकाशित कर सकते हैं।'
              : 'Teachers can post notices targeted to their assigned classes or sections.'
            : isHi
              ? 'लक्षित भूमिका चुनें और विद्यालय के सभी संबंधित सदस्यों को सूचित करें।'
              : 'Choose the target audience and priority for this announcement.'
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
            <button type="submit" form="notice-form" disabled={isSaving} className="btn-primary">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isSaving ? t.common.saving : t.common.save}</span>
            </button>
          </>
        }
      >
        <form id="notice-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-700">
              {isHi ? 'शीर्षक *' : 'Notice Title *'}
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder={
                isHi ? 'उदा. वार्षिक खेल दिवस सूचना' : 'e.g. Annual Sports Day Schedule'
              }
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-700">
              {isHi ? 'विवरण / संदेश *' : 'Content / Message *'}
            </label>
            <textarea
              required
              rows={4}
              value={form.content}
              onChange={(e) => setForm((prev) => ({ ...prev, content: e.target.value }))}
              placeholder={
                isHi
                  ? 'पूर्ण घोषणा या परिपत्र विवरण लिखें...'
                  : 'Write the full announcement details here...'
              }
              className="input-field resize-y"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'लक्षित समूह (Audience) *' : 'Target Audience *'}
              </label>
              <select
                value={isTeacher ? 'class' : form.audience}
                disabled={isTeacher}
                onChange={(e) => {
                  const aud = e.target.value as NoticeAudience;
                  setForm((prev) => ({
                    ...prev,
                    audience: aud,
                    class_id: aud === 'class' ? prev.class_id : '',
                    section_id: aud === 'class' ? prev.section_id : '',
                  }));
                }}
                className="input-field disabled:bg-slate-50"
              >
                {(Object.keys(AUDIENCE_META) as NoticeAudience[]).map((aud) => (
                  <option key={aud} value={aud}>
                    {isHi ? AUDIENCE_META[aud].hi : AUDIENCE_META[aud].en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'प्राथमिकता *' : 'Priority *'}
              </label>
              <select
                value={form.priority}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, priority: e.target.value as NoticePriority }))
                }
                className="input-field"
              >
                {(Object.keys(PRIORITY_META) as NoticePriority[]).map((p) => (
                  <option key={p} value={p}>
                    {isHi ? PRIORITY_META[p].hi : PRIORITY_META[p].en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(isTeacher || form.audience === 'class') && (
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-surface-muted/60 p-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'लक्षित कक्षा *' : 'Target Class *'}
                </label>
                <select
                  required
                  value={form.class_id}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, class_id: e.target.value, section_id: '' }))
                  }
                  className="input-field"
                >
                  <option value="">{isHi ? 'कक्षा चुनें' : 'Select class'}</option>
                  {assignableClasses.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                  {isHi ? 'सेक्शन (वैकल्पिक)' : 'Section (optional)'}
                </label>
                <select
                  value={form.section_id}
                  onChange={(e) => setForm((prev) => ({ ...prev, section_id: e.target.value }))}
                  className="input-field"
                >
                  <option value="">{isHi ? 'सभी सेक्शन' : 'All sections in class'}</option>
                  {formSections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'प्रकाशन तिथि व समय' : 'Publish Date & Time'}
              </label>
              <input
                type="datetime-local"
                value={form.publish_at}
                onChange={(e) => setForm((prev) => ({ ...prev, publish_at: e.target.value }))}
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-navy-700">
                {isHi ? 'समाप्ति तिथि (वैकल्पिक)' : 'Expiry Date (optional)'}
              </label>
              <input
                type="datetime-local"
                value={form.expires_at}
                onChange={(e) => setForm((prev) => ({ ...prev, expires_at: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-navy-700">
              {isHi ? 'अटैचमेंट लिंक (वैकल्पिक)' : 'Attachment URL (optional)'}
            </label>
            <input
              type="url"
              value={form.attachment_url}
              onChange={(e) => setForm((prev) => ({ ...prev, attachment_url: e.target.value }))}
              placeholder="https://..."
              className="input-field"
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-navy-800">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) => setForm((prev) => ({ ...prev, is_published: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
              />
              <span>{isHi ? 'तुरंत प्रकाशित करें' : 'Publish immediately'}</span>
            </label>

            {isAdmin && (
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-navy-800">
                <input
                  type="checkbox"
                  checked={form.is_pinned}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_pinned: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-navy-800 focus:ring-accent-500"
                />
                <span>{isHi ? 'शीर्ष पर पिन करें' : 'Pin to top'}</span>
              </label>
            )}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={isHi ? 'सूचना हटाएं?' : 'Delete Notice?'}
        description={
          deleteTarget
            ? isHi
              ? `क्या आप वाकई "${deleteTarget.title}" को स्थायी रूप से हटाना चाहते हैं?`
              : `Are you sure you want to permanently delete "${deleteTarget.title}"?`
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
