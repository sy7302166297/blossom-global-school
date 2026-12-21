import { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase';
import { formatDbError } from '@/lib/dbErrors';
import type { SchoolRow } from '@/types/database';
import type { UserProfile } from '@/types';

interface UseSchoolContextResult {
  school: SchoolRow | null;
  schools: SchoolRow[];
  schoolId: string | null;
  isLoading: boolean;
  error: string | null;
  refreshSchool: () => Promise<void>;
}

export function useSchoolContext(user: UserProfile): UseSchoolContextResult {
  const [schools, setSchools] = useState<SchoolRow[]>([]);
  const [school, setSchool] = useState<SchoolRow | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSchool = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const supabase = getSupabaseClient();
      const { data, error: queryError } = await supabase
        .from('schools')
        .select('*')
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: true });

      if (queryError) {
        setError(formatDbError(queryError, 'Failed to load school information.'));
        setSchools([]);
        setSchool(null);
        return;
      }

      const rows = data ?? [];
      setSchools(rows);

      if (user.schoolId) {
        const matched = rows.find((s) => s.id === user.schoolId) ?? null;
        setSchool(matched ?? rows[0] ?? null);
      } else {
        const active = rows.find((s) => s.is_active) ?? rows[0] ?? null;
        setSchool(active);
      }
    } catch (err) {
      setError(formatDbError(err, 'Failed to load school information.'));
    } finally {
      setIsLoading(false);
    }
  }, [user.schoolId]);

  useEffect(() => {
    void loadSchool();
  }, [loadSchool]);

  return {
    school,
    schools,
    schoolId: user.schoolId ?? school?.id ?? null,
    isLoading,
    error,
    refreshSchool: loadSchool,
  };
}
