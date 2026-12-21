import { getSupabaseClient } from '@/lib/supabase';
import type { Json } from '@/types/database';
import type { UserProfile } from '@/types';

interface LogActivityInput {
  user: UserProfile;
  schoolId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  description: string;
  metadata?: Record<string, Json>;
}

/**
 * Best-effort append to public.activity_logs (matches RLS: actor_id = auth.uid()).
 * Failures are logged to console only so audit logging never interrupts primary UX.
 */
export async function logActivity({
  user,
  schoolId,
  action,
  entityType,
  entityId = null,
  description,
  metadata = {},
}: LogActivityInput): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('activity_logs').insert({
      school_id: schoolId ?? user.schoolId ?? null,
      actor_id: user.id,
      actor_role: user.role,
      action,
      entity_type: entityType,
      entity_id: entityId,
      description,
      metadata,
      ip_address: null,
    });
    if (error) {
      console.warn('Activity log skipped:', error.message);
    }
  } catch (err) {
    console.warn('Activity log error:', err);
  }
}
