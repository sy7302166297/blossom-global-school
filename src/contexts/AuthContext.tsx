import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { ProfileRow } from '@/types/database';
import type { UserProfile, UserRole } from '@/types';

interface AuthContextValue {
  session: Session | null;
  authUser: User | null;
  profile: UserProfile | null;
  role: UserRole | null;
  isLoading: boolean;
  isConfigured: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getInitials(fullName: string, email: string): string {
  const source = fullName.trim() || email.split('@')[0] || 'U';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function mapProfileRowToUserProfile(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    schoolId: row.school_id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    designation: row.designation,
    avatarUrl: row.avatar_url,
    preferredLanguage: row.preferred_language,
    isActive: row.is_active,
    avatarInitials: getInitials(row.full_name, row.email),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState(isSupabaseConfigured);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    isSupabaseConfigured
      ? null
      : 'Supabase environment variables (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) are missing or still set to placeholders.'
  );

  const fetchProfile = useCallback(async (userId: string) => {
    if (!supabase) {
      setProfile(null);
      return;
    }

    setIsProfileLoading(true);
    setError(null);

    try {
      const { data, error: queryError } = await supabase
        .from('profiles')
        .select(
          'id, school_id, full_name, email, phone, role, designation, avatar_url, preferred_language, is_active, created_at, updated_at'
        )
        .eq('id', userId)
        .maybeSingle();

      if (queryError) {
        setProfile(null);
        setError(
          `Unable to load your profile (${queryError.message}). Ensure database migrations 001 and 002 have been applied.`
        );
        return;
      }

      if (!data) {
        setProfile(null);
        setError(
          'No school profile record was found for this account. Please contact your School Administrator.'
        );
        return;
      }

      if (!data.is_active) {
        setProfile(null);
        setError(
          'Your account has been deactivated. Please contact your School Administrator.'
        );
        return;
      }

      setProfile(mapProfileRowToUserProfile(data));
    } catch (err) {
      setProfile(null);
      setError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while loading your profile.'
      );
    } finally {
      setIsProfileLoading(false);
    }
  }, []);

  // Restore session and listen for auth changes (no DB queries inside callback)
  useEffect(() => {
    if (!supabase) {
      setIsSessionLoading(false);
      return;
    }

    let isMounted = true;

    supabase.auth
      .getSession()
      .then(({ data: { session: currentSession }, error: sessionError }) => {
        if (!isMounted) return;
        if (sessionError) {
          setError(sessionError.message);
        }
        setSession(currentSession);
        setAuthUser(currentSession?.user ?? null);
        setIsSessionLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(
          err instanceof Error ? err.message : 'Failed to initialize auth session.'
        );
        setIsSessionLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession);
      setAuthUser(nextSession?.user ?? null);
      if (!nextSession?.user) {
        setProfile(null);
        setError(null);
      }
      setIsSessionLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Fetch profile whenever authenticated user changes
  useEffect(() => {
    if (!authUser?.id) {
      setProfile(null);
      setIsProfileLoading(false);
      return;
    }
    void fetchProfile(authUser.id);
  }, [authUser?.id, fetchProfile]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ error: string | null }> => {
      if (!supabase) {
        const message =
          'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.';
        setError(message);
        return { error: message };
      }

      setError(null);
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return { error: signInError.message };
      }

      if (data.session?.user) {
        setSession(data.session);
        setAuthUser(data.session.user);
      }

      return { error: null };
    },
    []
  );

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setAuthUser(null);
    setProfile(null);
    setError(null);
    try {
      sessionStorage.removeItem('blossoms_demo_role');
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (authUser?.id) {
      await fetchProfile(authUser.id);
    }
  }, [authUser?.id, fetchProfile]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const isLoading = isSessionLoading || (Boolean(authUser) && isProfileLoading);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      authUser,
      profile,
      role: profile?.role ?? null,
      isLoading,
      isConfigured: isSupabaseConfigured,
      error,
      signIn,
      signOut,
      refreshProfile,
      clearError,
    }),
    [
      session,
      authUser,
      profile,
      isLoading,
      error,
      signIn,
      signOut,
      refreshProfile,
      clearError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
