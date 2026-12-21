-- ============================================================================
-- The Blossoms Global School Management Application
-- Migration 002: Row Level Security (RLS) Helper Functions & Policies (Phase 2)
-- ============================================================================
-- Roles supported (4 roles ONLY — no Parent role or parent_students table):
--   super_admin | school_admin | teacher | student
-- Default posture: Deny-by-default. Every table has RLS enabled.
-- All policies require authenticated users (auth.uid() IS NOT NULL).
-- ============================================================================

-- ============================================================================
-- SECURITY DEFINER HELPER FUNCTIONS (avoid RLS recursion)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND p.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_school_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.school_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND p.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(public.get_my_role() = 'super_admin'::public.user_role, false);
$$;

CREATE OR REPLACE FUNCTION public.is_school_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(public.get_my_role() = 'school_admin'::public.user_role, false);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(
    public.get_my_role() IN ('super_admin'::public.user_role, 'school_admin'::public.user_role),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_same_school(target_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.is_super_admin()
    OR (
      target_school_id IS NOT NULL
      AND target_school_id = public.get_my_school_id()
    );
$$;

CREATE OR REPLACE FUNCTION public.get_my_teacher_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT t.id
  FROM public.teachers t
  WHERE t.profile_id = auth.uid()
    AND t.status IN ('active'::public.teacher_status, 'on_leave'::public.teacher_status)
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_student_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT s.id
  FROM public.students s
  WHERE s.profile_id = auth.uid()
    AND s.status = 'active'::public.student_status
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_student_class_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT s.class_id
  FROM public.students s
  WHERE s.profile_id = auth.uid()
    AND s.status = 'active'::public.student_status
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_student_section_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT s.section_id
  FROM public.students s
  WHERE s.profile_id = auth.uid()
    AND s.status = 'active'::public.student_status
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_own_teacher_record(target_teacher_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT target_teacher_id IS NOT NULL
    AND target_teacher_id = public.get_my_teacher_id();
$$;

CREATE OR REPLACE FUNCTION public.is_own_student_record(target_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT target_student_id IS NOT NULL
    AND target_student_id = public.get_my_student_id();
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_assigned_to_section(target_section_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    WHERE ta.teacher_id = public.get_my_teacher_id()
      AND ta.section_id = target_section_id
      AND ta.is_active = true
  )
  OR EXISTS (
    SELECT 1
    FROM public.sections sec
    WHERE sec.id = target_section_id
      AND sec.class_teacher_id = public.get_my_teacher_id()
      AND sec.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_assigned_to_class(target_class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    WHERE ta.teacher_id = public.get_my_teacher_id()
      AND ta.class_id = target_class_id
      AND ta.is_active = true
  )
  OR EXISTS (
    SELECT 1
    FROM public.sections sec
    WHERE sec.class_id = target_class_id
      AND sec.class_teacher_id = public.get_my_teacher_id()
      AND sec.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_assigned_to_subject(
  target_section_id uuid,
  target_subject_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    WHERE ta.teacher_id = public.get_my_teacher_id()
      AND ta.section_id = target_section_id
      AND ta.is_active = true
      AND (
        ta.subject_id = target_subject_id
        OR (target_subject_id IS NULL AND ta.is_class_teacher = true)
      )
  )
  OR (
    target_subject_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.sections sec
      WHERE sec.id = target_section_id
        AND sec.class_teacher_id = public.get_my_teacher_id()
        AND sec.is_active = true
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_of_class_subject(
  target_class_id uuid,
  target_subject_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    WHERE ta.teacher_id = public.get_my_teacher_id()
      AND ta.class_id = target_class_id
      AND ta.subject_id = target_subject_id
      AND ta.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_of_student(target_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students st
    WHERE st.id = target_student_id
      AND public.is_teacher_assigned_to_section(st.section_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_class_teacher_of_student(target_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students st
    JOIN public.sections sec ON sec.id = st.section_id
    WHERE st.id = target_student_id
      AND (
        sec.class_teacher_id = public.get_my_teacher_id()
        OR EXISTS (
          SELECT 1
          FROM public.teacher_assignments ta
          WHERE ta.teacher_id = public.get_my_teacher_id()
            AND ta.section_id = st.section_id
            AND ta.is_class_teacher = true
            AND ta.is_active = true
        )
      )
  );
$$;

-- Restrict helper execution to authenticated users
REVOKE ALL ON FUNCTION public.get_my_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_school_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_school_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_same_school(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_teacher_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_student_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_student_class_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_student_section_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_own_teacher_record(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_own_student_record(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_teacher_assigned_to_section(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_teacher_assigned_to_class(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_teacher_assigned_to_subject(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_teacher_of_class_subject(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_teacher_of_student(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_class_teacher_of_student(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_school_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_school_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_same_school(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_teacher_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_student_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_student_class_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_student_section_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_own_teacher_record(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_own_student_record(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_assigned_to_section(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_assigned_to_class(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_assigned_to_subject(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_of_class_subject(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_of_student(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_class_teacher_of_student(uuid) TO authenticated;

-- ============================================================================
-- ENABLE ROW LEVEL SECURITY ON ALL 23 TABLES
-- ============================================================================

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homework ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homework_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 1. SCHOOLS
-- ============================================================================

CREATE POLICY schools_select_same_school
  ON public.schools FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND (public.is_super_admin() OR id = public.get_my_school_id())
  );

CREATE POLICY schools_insert_super_admin
  ON public.schools FOR INSERT TO authenticated
  WITH CHECK (public.is_super_admin());

CREATE POLICY schools_update_admins
  ON public.schools FOR UPDATE TO authenticated
  USING (
    public.is_super_admin()
    OR (public.is_school_admin() AND id = public.get_my_school_id())
  )
  WITH CHECK (
    public.is_super_admin()
    OR (public.is_school_admin() AND id = public.get_my_school_id())
  );

CREATE POLICY schools_delete_super_admin
  ON public.schools FOR DELETE TO authenticated
  USING (public.is_super_admin());

-- ============================================================================
-- 2. ACADEMIC SESSIONS
-- ============================================================================

CREATE POLICY academic_sessions_select_same_school
  ON public.academic_sessions FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL AND public.is_same_school(school_id));

CREATE POLICY academic_sessions_insert_admin
  ON public.academic_sessions FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY academic_sessions_update_admin
  ON public.academic_sessions FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY academic_sessions_delete_admin
  ON public.academic_sessions FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 3. PROFILES
-- ============================================================================

CREATE POLICY profiles_select_policy
  ON public.profiles FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND (
      id = auth.uid()
      OR public.is_super_admin()
      OR (public.is_school_admin() AND school_id = public.get_my_school_id())
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND school_id = public.get_my_school_id()
        AND EXISTS (
          SELECT 1
          FROM public.students st
          WHERE st.profile_id = profiles.id
            AND public.is_teacher_assigned_to_section(st.section_id)
        )
      )
    )
  );

CREATE POLICY profiles_insert_admin
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (
    public.is_super_admin()
    OR (
      public.is_school_admin()
      AND school_id = public.get_my_school_id()
      AND role <> 'super_admin'::public.user_role
    )
  );

-- Users can update their own non-privileged profile fields only
CREATE POLICY profiles_update_self
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() AND is_active = true)
  WITH CHECK (
    id = auth.uid()
    AND role = public.get_my_role()
    AND school_id IS NOT DISTINCT FROM public.get_my_school_id()
    AND is_active = true
  );

-- Super Admin can update any profile; School Admin only non-super_admin in same school
CREATE POLICY profiles_update_admin
  ON public.profiles FOR UPDATE TO authenticated
  USING (
    public.is_super_admin()
    OR (
      public.is_school_admin()
      AND school_id = public.get_my_school_id()
      AND role <> 'super_admin'::public.user_role
    )
  )
  WITH CHECK (
    public.is_super_admin()
    OR (
      public.is_school_admin()
      AND school_id = public.get_my_school_id()
      AND role <> 'super_admin'::public.user_role
    )
  );

CREATE POLICY profiles_delete_super_admin
  ON public.profiles FOR DELETE TO authenticated
  USING (public.is_super_admin());

-- ============================================================================
-- 4. CLASSES
-- ============================================================================

CREATE POLICY classes_select_policy
  ON public.classes FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR public.get_my_role() = 'teacher'::public.user_role
      OR (public.get_my_role() = 'student'::public.user_role AND id = public.get_my_student_class_id())
    )
  );

CREATE POLICY classes_insert_admin
  ON public.classes FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY classes_update_admin
  ON public.classes FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY classes_delete_admin
  ON public.classes FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 5. SECTIONS
-- ============================================================================

CREATE POLICY sections_select_policy
  ON public.sections FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR public.get_my_role() = 'teacher'::public.user_role
      OR (public.get_my_role() = 'student'::public.user_role AND id = public.get_my_student_section_id())
    )
  );

CREATE POLICY sections_insert_admin
  ON public.sections FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY sections_update_admin
  ON public.sections FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY sections_delete_admin
  ON public.sections FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 6. SUBJECTS
-- ============================================================================

CREATE POLICY subjects_select_policy
  ON public.subjects FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR public.get_my_role() = 'teacher'::public.user_role
      OR (
        public.get_my_role() = 'student'::public.user_role
        AND (class_id IS NULL OR class_id = public.get_my_student_class_id())
      )
    )
  );

CREATE POLICY subjects_insert_admin
  ON public.subjects FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY subjects_update_admin
  ON public.subjects FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY subjects_delete_admin
  ON public.subjects FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 7. TEACHERS
-- ============================================================================

CREATE POLICY teachers_select_policy
  ON public.teachers FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR profile_id = auth.uid()
    )
  );

CREATE POLICY teachers_insert_admin
  ON public.teachers FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY teachers_update_admin
  ON public.teachers FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY teachers_delete_admin
  ON public.teachers FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 8. STUDENTS (Teachers: assigned sections only; Students: own record only)
-- ============================================================================

CREATE POLICY students_select_policy
  ON public.students FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR profile_id = auth.uid()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_teacher_assigned_to_section(section_id)
      )
    )
  );

CREATE POLICY students_insert_admin
  ON public.students FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY students_update_admin
  ON public.students FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY students_delete_admin
  ON public.students FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 9. TEACHER ASSIGNMENTS
-- ============================================================================

CREATE POLICY teacher_assignments_select_policy
  ON public.teacher_assignments FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR public.is_own_teacher_record(teacher_id)
      OR (
        public.get_my_role() = 'student'::public.user_role
        AND section_id = public.get_my_student_section_id()
      )
    )
  );

CREATE POLICY teacher_assignments_insert_admin
  ON public.teacher_assignments FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY teacher_assignments_update_admin
  ON public.teacher_assignments FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY teacher_assignments_delete_admin
  ON public.teacher_assignments FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 10. STUDENT ATTENDANCE
-- ============================================================================

CREATE POLICY student_attendance_select_policy
  ON public.student_attendance FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR public.is_own_student_record(student_id)
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_teacher_assigned_to_section(section_id)
      )
    )
  );

CREATE POLICY student_attendance_insert_policy
  ON public.student_attendance FOR INSERT TO authenticated
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND marked_by = auth.uid()
        AND public.is_teacher_assigned_to_subject(section_id, subject_id)
      )
    )
  );

CREATE POLICY student_attendance_update_policy
  ON public.student_attendance FOR UPDATE TO authenticated
  USING (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_teacher_assigned_to_subject(section_id, subject_id)
      )
    )
  )
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_teacher_assigned_to_subject(section_id, subject_id)
      )
    )
  );

CREATE POLICY student_attendance_delete_admin
  ON public.student_attendance FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 11. TEACHER ATTENDANCE
-- ============================================================================

CREATE POLICY teacher_attendance_select_policy
  ON public.teacher_attendance FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR public.is_own_teacher_record(teacher_id)
    )
  );

CREATE POLICY teacher_attendance_insert_admin
  ON public.teacher_attendance FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY teacher_attendance_update_admin
  ON public.teacher_attendance FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY teacher_attendance_delete_admin
  ON public.teacher_attendance FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 12. HOMEWORK
-- ============================================================================

CREATE POLICY homework_select_policy
  ON public.homework FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND (
          public.is_own_teacher_record(teacher_id)
          OR public.is_teacher_assigned_to_section(section_id)
        )
      )
      OR (
        public.get_my_role() = 'student'::public.user_role
        AND section_id = public.get_my_student_section_id()
        AND is_published = true
      )
    )
  );

CREATE POLICY homework_insert_policy
  ON public.homework FOR INSERT TO authenticated
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_own_teacher_record(teacher_id)
        AND public.is_teacher_assigned_to_subject(section_id, subject_id)
      )
    )
  );

CREATE POLICY homework_update_policy
  ON public.homework FOR UPDATE TO authenticated
  USING (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_own_teacher_record(teacher_id)
        AND public.is_teacher_assigned_to_subject(section_id, subject_id)
      )
    )
  )
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_own_teacher_record(teacher_id)
        AND public.is_teacher_assigned_to_subject(section_id, subject_id)
      )
    )
  );

CREATE POLICY homework_delete_policy
  ON public.homework FOR DELETE TO authenticated
  USING (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_own_teacher_record(teacher_id)
      )
    )
  );

-- ============================================================================
-- 13. HOMEWORK ATTACHMENTS
-- ============================================================================

CREATE POLICY homework_attachments_select_policy
  ON public.homework_attachments FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND EXISTS (
      SELECT 1
      FROM public.homework hw
      WHERE hw.id = homework_attachments.homework_id
        AND (
          public.is_admin()
          OR (
            public.get_my_role() = 'teacher'::public.user_role
            AND (
              public.is_own_teacher_record(hw.teacher_id)
              OR public.is_teacher_assigned_to_section(hw.section_id)
            )
          )
          OR (
            public.get_my_role() = 'student'::public.user_role
            AND hw.section_id = public.get_my_student_section_id()
            AND hw.is_published = true
          )
        )
    )
  );

CREATE POLICY homework_attachments_insert_policy
  ON public.homework_attachments FOR INSERT TO authenticated
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND uploaded_by = auth.uid()
        AND EXISTS (
          SELECT 1
          FROM public.homework hw
          WHERE hw.id = homework_attachments.homework_id
            AND public.is_own_teacher_record(hw.teacher_id)
        )
      )
    )
  );

CREATE POLICY homework_attachments_update_policy
  ON public.homework_attachments FOR UPDATE TO authenticated
  USING (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND EXISTS (
          SELECT 1
          FROM public.homework hw
          WHERE hw.id = homework_attachments.homework_id
            AND public.is_own_teacher_record(hw.teacher_id)
        )
      )
    )
  )
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND EXISTS (
          SELECT 1
          FROM public.homework hw
          WHERE hw.id = homework_attachments.homework_id
            AND public.is_own_teacher_record(hw.teacher_id)
        )
      )
    )
  );

CREATE POLICY homework_attachments_delete_policy
  ON public.homework_attachments FOR DELETE TO authenticated
  USING (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND EXISTS (
          SELECT 1
          FROM public.homework hw
          WHERE hw.id = homework_attachments.homework_id
            AND public.is_own_teacher_record(hw.teacher_id)
        )
      )
    )
  );

-- ============================================================================
-- 14. EXAMINATIONS
-- ============================================================================

CREATE POLICY examinations_select_policy
  ON public.examinations FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR public.get_my_role() = 'teacher'::public.user_role
      OR (public.get_my_role() = 'student'::public.user_role AND is_published = true)
    )
  );

CREATE POLICY examinations_insert_admin
  ON public.examinations FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY examinations_update_admin
  ON public.examinations FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY examinations_delete_admin
  ON public.examinations FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 15. EXAM SUBJECTS
-- ============================================================================

CREATE POLICY exam_subjects_select_policy
  ON public.exam_subjects FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_teacher_assigned_to_class(class_id)
      )
      OR (
        public.get_my_role() = 'student'::public.user_role
        AND class_id = public.get_my_student_class_id()
        AND EXISTS (
          SELECT 1
          FROM public.examinations ex
          WHERE ex.id = exam_subjects.examination_id
            AND ex.is_published = true
        )
      )
    )
  );

CREATE POLICY exam_subjects_insert_admin
  ON public.exam_subjects FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY exam_subjects_update_admin
  ON public.exam_subjects FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY exam_subjects_delete_admin
  ON public.exam_subjects FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 16. STUDENT MARKS
-- ============================================================================

CREATE POLICY student_marks_select_policy
  ON public.student_marks FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND public.is_teacher_of_student(student_id)
        AND EXISTS (
          SELECT 1
          FROM public.exam_subjects es
          WHERE es.id = student_marks.exam_subject_id
            AND (
              public.is_teacher_of_class_subject(es.class_id, es.subject_id)
              OR public.is_class_teacher_of_student(student_marks.student_id)
            )
        )
      )
      OR (
        public.is_own_student_record(student_id)
        AND EXISTS (
          SELECT 1
          FROM public.exam_subjects es
          JOIN public.examinations ex ON ex.id = es.examination_id
          WHERE es.id = student_marks.exam_subject_id
            AND ex.is_published = true
        )
      )
    )
  );

CREATE POLICY student_marks_insert_policy
  ON public.student_marks FOR INSERT TO authenticated
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND entered_by = auth.uid()
        AND EXISTS (
          SELECT 1
          FROM public.exam_subjects es
          JOIN public.students st ON st.id = student_marks.student_id
          WHERE es.id = student_marks.exam_subject_id
            AND es.class_id = st.class_id
            AND public.is_teacher_assigned_to_subject(st.section_id, es.subject_id)
        )
      )
    )
  );

CREATE POLICY student_marks_update_policy
  ON public.student_marks FOR UPDATE TO authenticated
  USING (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND EXISTS (
          SELECT 1
          FROM public.exam_subjects es
          JOIN public.students st ON st.id = student_marks.student_id
          WHERE es.id = student_marks.exam_subject_id
            AND es.class_id = st.class_id
            AND public.is_teacher_assigned_to_subject(st.section_id, es.subject_id)
        )
      )
    )
  )
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND EXISTS (
          SELECT 1
          FROM public.exam_subjects es
          JOIN public.students st ON st.id = student_marks.student_id
          WHERE es.id = student_marks.exam_subject_id
            AND es.class_id = st.class_id
            AND public.is_teacher_assigned_to_subject(st.section_id, es.subject_id)
        )
      )
    )
  );

CREATE POLICY student_marks_delete_admin
  ON public.student_marks FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 17. FEE STRUCTURES (Admins manage; Students view own class structure)
-- ============================================================================

CREATE POLICY fee_structures_select_policy
  ON public.fee_structures FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'student'::public.user_role
        AND class_id = public.get_my_student_class_id()
        AND is_active = true
      )
    )
  );

CREATE POLICY fee_structures_insert_admin
  ON public.fee_structures FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY fee_structures_update_admin
  ON public.fee_structures FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY fee_structures_delete_admin
  ON public.fee_structures FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 18. FEE RECORDS (Admins manage; Students view own records only)
-- ============================================================================

CREATE POLICY fee_records_select_policy
  ON public.fee_records FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR public.is_own_student_record(student_id)
    )
  );

CREATE POLICY fee_records_insert_admin
  ON public.fee_records FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY fee_records_update_admin
  ON public.fee_records FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY fee_records_delete_admin
  ON public.fee_records FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 19. FEE PAYMENTS (Admins manage; Students view own payments only)
-- ============================================================================

CREATE POLICY fee_payments_select_policy
  ON public.fee_payments FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR public.is_own_student_record(student_id)
    )
  );

CREATE POLICY fee_payments_insert_admin
  ON public.fee_payments FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY fee_payments_update_admin
  ON public.fee_payments FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY fee_payments_delete_admin
  ON public.fee_payments FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 20. TIMETABLES
-- ============================================================================

CREATE POLICY timetables_select_policy
  ON public.timetables FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND (
          public.is_own_teacher_record(teacher_id)
          OR public.is_teacher_assigned_to_section(section_id)
        )
      )
      OR (
        public.get_my_role() = 'student'::public.user_role
        AND section_id = public.get_my_student_section_id()
      )
    )
  );

CREATE POLICY timetables_insert_admin
  ON public.timetables FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY timetables_update_admin
  ON public.timetables FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY timetables_delete_admin
  ON public.timetables FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 21. NOTICES
-- ============================================================================

CREATE POLICY notices_select_policy
  ON public.notices FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        is_published = true
        AND (
          audience = 'all'::public.notice_audience
          OR (
            public.get_my_role() = 'teacher'::public.user_role
            AND (
              audience = 'teachers'::public.notice_audience
              OR (
                audience = 'class'::public.notice_audience
                AND (
                  (section_id IS NOT NULL AND public.is_teacher_assigned_to_section(section_id))
                  OR (section_id IS NULL AND class_id IS NOT NULL AND public.is_teacher_assigned_to_class(class_id))
                )
              )
              OR published_by = auth.uid()
            )
          )
          OR (
            public.get_my_role() = 'student'::public.user_role
            AND (
              audience = 'students'::public.notice_audience
              OR (
                audience = 'class'::public.notice_audience
                AND class_id = public.get_my_student_class_id()
                AND (section_id IS NULL OR section_id = public.get_my_student_section_id())
              )
            )
          )
        )
      )
    )
  );

CREATE POLICY notices_insert_policy
  ON public.notices FOR INSERT TO authenticated
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND published_by = auth.uid()
        AND audience = 'class'::public.notice_audience
        AND (
          (section_id IS NOT NULL AND public.is_teacher_assigned_to_section(section_id))
          OR (section_id IS NULL AND class_id IS NOT NULL AND public.is_teacher_assigned_to_class(class_id))
        )
      )
    )
  );

CREATE POLICY notices_update_policy
  ON public.notices FOR UPDATE TO authenticated
  USING (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND published_by = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND published_by = auth.uid()
        AND audience = 'class'::public.notice_audience
        AND (
          (section_id IS NOT NULL AND public.is_teacher_assigned_to_section(section_id))
          OR (section_id IS NULL AND class_id IS NOT NULL AND public.is_teacher_assigned_to_class(class_id))
        )
      )
    )
  );

CREATE POLICY notices_delete_policy
  ON public.notices FOR DELETE TO authenticated
  USING (
    public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND published_by = auth.uid()
      )
    )
  );

-- ============================================================================
-- 22. LEAVE APPLICATIONS
-- ============================================================================

CREATE POLICY leave_applications_select_policy
  ON public.leave_applications FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND public.is_same_school(school_id)
    AND (
      public.is_admin()
      OR applicant_profile_id = auth.uid()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND student_id IS NOT NULL
        AND public.is_class_teacher_of_student(student_id)
      )
    )
  );

CREATE POLICY leave_applications_insert_policy
  ON public.leave_applications FOR INSERT TO authenticated
  WITH CHECK (
    public.is_same_school(school_id)
    AND applicant_profile_id = auth.uid()
    AND applicant_role = public.get_my_role()
    AND status = 'pending'::public.leave_status
    AND reviewed_by IS NULL
    AND (
      public.is_admin()
      OR (
        public.get_my_role() = 'teacher'::public.user_role
        AND teacher_id = public.get_my_teacher_id()
        AND student_id IS NULL
      )
      OR (
        public.get_my_role() = 'student'::public.user_role
        AND student_id = public.get_my_student_id()
        AND teacher_id IS NULL
      )
    )
  );

-- Applicants can cancel their own pending leave applications
CREATE POLICY leave_applications_update_cancel_own
  ON public.leave_applications FOR UPDATE TO authenticated
  USING (
    applicant_profile_id = auth.uid()
    AND status = 'pending'::public.leave_status
    AND public.is_same_school(school_id)
  )
  WITH CHECK (
    applicant_profile_id = auth.uid()
    AND applicant_role = public.get_my_role()
    AND status IN ('pending'::public.leave_status, 'cancelled'::public.leave_status)
    AND reviewed_by IS NULL
    AND public.is_same_school(school_id)
  );

-- Admins review (approve/reject) leave applications
CREATE POLICY leave_applications_update_admin
  ON public.leave_applications FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id))
  WITH CHECK (public.is_admin() AND public.is_same_school(school_id));

CREATE POLICY leave_applications_delete_admin
  ON public.leave_applications FOR DELETE TO authenticated
  USING (public.is_admin() AND public.is_same_school(school_id));

-- ============================================================================
-- 23. ACTIVITY LOGS (Append-Only Audit Trail)
-- ============================================================================

CREATE POLICY activity_logs_select_policy
  ON public.activity_logs FOR SELECT TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND (
      public.is_super_admin()
      OR (public.is_school_admin() AND school_id = public.get_my_school_id())
    )
  );

CREATE POLICY activity_logs_insert_policy
  ON public.activity_logs FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND actor_id = auth.uid()
    AND (school_id IS NULL OR public.is_same_school(school_id))
  );

-- No UPDATE or DELETE policies on activity_logs: audit logs are immutable via API.
