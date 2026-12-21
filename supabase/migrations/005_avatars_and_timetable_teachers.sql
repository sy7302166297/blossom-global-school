-- ============================================================================
-- The Blossoms Global School Management Application
-- Migration 005: Profile Avatars Storage Bucket, Teacher Photo URL &
--                Safe Teacher Directory RPC (for Timetable display)
-- ============================================================================
-- Safe, additive, and idempotent migration.
-- ============================================================================

-- 1. Ensure avatar / photo URL columns exist
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url text;

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS photo_url text;

ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS photo_url text;

-- 2. Create public "avatars" Storage bucket (JPG/PNG/WEBP, max 2 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- 3. Storage RLS Policies for bucket "avatars"
DROP POLICY IF EXISTS avatars_public_read ON storage.objects;
CREATE POLICY avatars_public_read
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS avatars_user_insert_own ON storage.objects;
CREATE POLICY avatars_user_insert_own
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS avatars_user_update_own ON storage.objects;
CREATE POLICY avatars_user_update_own
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS avatars_user_delete_own ON storage.objects;
CREATE POLICY avatars_user_delete_own
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- 4. Safe Teacher Directory RPC for Timetables
-- Exposes ONLY non-sensitive display fields (no phone, email, address, PII)
-- so students and teachers can see teacher names & avatars on period slots.
CREATE OR REPLACE FUNCTION public.get_school_teacher_directory()
RETURNS TABLE (
  id uuid,
  first_name text,
  last_name text,
  designation text,
  photo_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    t.id,
    t.first_name,
    t.last_name,
    t.designation,
    COALESCE(p.avatar_url, t.photo_url) AS photo_url
  FROM public.teachers t
  LEFT JOIN public.profiles p ON p.id = t.profile_id
  WHERE auth.uid() IS NOT NULL
    AND public.is_same_school(t.school_id)
    AND t.status IN ('active'::public.teacher_status, 'on_leave'::public.teacher_status);
$$;

REVOKE ALL ON FUNCTION public.get_school_teacher_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_school_teacher_directory() TO authenticated;
