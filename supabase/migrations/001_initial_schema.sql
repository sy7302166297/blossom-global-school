-- ============================================================================
-- The Blossoms Global School Management Application
-- Migration 001: Initial Normalized PostgreSQL Schema (Phase 2)
-- ============================================================================
-- Roles supported (4 roles ONLY — no Parent login or parent_students table):
--   super_admin | school_admin | teacher | student
-- Parent/guardian contact details are stored directly inside public.students.
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- ENUM TYPES
-- ============================================================================

CREATE TYPE public.user_role AS ENUM (
  'super_admin',
  'school_admin',
  'teacher',
  'student'
);

CREATE TYPE public.gender_type AS ENUM (
  'male',
  'female',
  'other'
);

CREATE TYPE public.language_code AS ENUM (
  'en',
  'hi'
);

CREATE TYPE public.student_status AS ENUM (
  'active',
  'promoted',
  'transferred',
  'graduated',
  'withdrawn',
  'inactive'
);

CREATE TYPE public.teacher_status AS ENUM (
  'active',
  'on_leave',
  'resigned',
  'inactive'
);

CREATE TYPE public.attendance_status AS ENUM (
  'present',
  'absent',
  'late',
  'excused',
  'half_day'
);

CREATE TYPE public.subject_type AS ENUM (
  'core',
  'elective',
  'co_curricular'
);

CREATE TYPE public.exam_status AS ENUM (
  'scheduled',
  'ongoing',
  'completed',
  'published',
  'cancelled'
);

CREATE TYPE public.fee_frequency AS ENUM (
  'monthly',
  'quarterly',
  'half_yearly',
  'annual',
  'one_time'
);

CREATE TYPE public.fee_status AS ENUM (
  'pending',
  'partial',
  'paid',
  'overdue',
  'waived'
);

CREATE TYPE public.payment_method AS ENUM (
  'cash',
  'bank_transfer',
  'upi',
  'cheque',
  'card',
  'online'
);

CREATE TYPE public.notice_audience AS ENUM (
  'all',
  'admins',
  'teachers',
  'students',
  'class'
);

CREATE TYPE public.notice_priority AS ENUM (
  'normal',
  'important',
  'urgent'
);

CREATE TYPE public.leave_status AS ENUM (
  'pending',
  'approved',
  'rejected',
  'cancelled'
);

CREATE TYPE public.day_of_week AS ENUM (
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday'
);

-- ============================================================================
-- UTILITY TRIGGER FUNCTION: updated_at
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. SCHOOLS
-- ============================================================================

CREATE TABLE public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  affiliation_number text,
  motto text DEFAULT 'Modeling Excellence',
  email text,
  phone text,
  website text,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  postal_code text,
  country text NOT NULL DEFAULT 'India',
  logo_url text,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  default_language public.language_code NOT NULL DEFAULT 'en',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_schools_name_not_empty CHECK (char_length(trim(name)) > 0),
  CONSTRAINT chk_schools_code_not_empty CHECK (char_length(trim(code)) > 0)
);

CREATE INDEX idx_schools_is_active ON public.schools (is_active);

-- ============================================================================
-- 2. ACADEMIC SESSIONS
-- ============================================================================

CREATE TABLE public.academic_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_academic_sessions_school_name UNIQUE (school_id, name),
  CONSTRAINT chk_academic_sessions_dates CHECK (end_date > start_date)
);

-- Ensure at most one active academic session per school
CREATE UNIQUE INDEX idx_academic_sessions_one_active
  ON public.academic_sessions (school_id)
  WHERE is_active = true;

CREATE INDEX idx_academic_sessions_school_id ON public.academic_sessions (school_id);

-- ============================================================================
-- 3. PROFILES (Linked 1:1 to auth.users)
-- ============================================================================

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  email text NOT NULL UNIQUE,
  phone text,
  role public.user_role NOT NULL DEFAULT 'student',
  designation text,
  avatar_url text,
  preferred_language public.language_code NOT NULL DEFAULT 'en',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_profiles_full_name_not_empty CHECK (char_length(trim(full_name)) > 0)
);

CREATE INDEX idx_profiles_school_id ON public.profiles (school_id);
CREATE INDEX idx_profiles_role ON public.profiles (role);
CREATE INDEX idx_profiles_school_role ON public.profiles (school_id, role);
CREATE INDEX idx_profiles_is_active ON public.profiles (is_active);

-- ============================================================================
-- 4. CLASSES
-- ============================================================================

CREATE TABLE public.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  name text NOT NULL,
  numeric_level smallint,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_classes_school_session_name UNIQUE (school_id, academic_session_id, name),
  CONSTRAINT chk_classes_numeric_level CHECK (numeric_level IS NULL OR numeric_level BETWEEN -3 AND 16)
);

CREATE INDEX idx_classes_school_session ON public.classes (school_id, academic_session_id);
CREATE INDEX idx_classes_is_active ON public.classes (is_active);

-- ============================================================================
-- 5. TEACHERS
-- ============================================================================

CREATE TABLE public.teachers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  employee_code text NOT NULL,
  first_name text NOT NULL,
  last_name text,
  gender public.gender_type,
  date_of_birth date,
  email text,
  phone text,
  alternate_phone text,
  department text,
  designation text NOT NULL DEFAULT 'Teacher',
  qualification text,
  specialization text,
  experience_years numeric(4,1) DEFAULT 0,
  joining_date date NOT NULL DEFAULT CURRENT_DATE,
  address text,
  emergency_contact_name text,
  emergency_contact_phone text,
  blood_group text,
  status public.teacher_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_teachers_school_employee_code UNIQUE (school_id, employee_code),
  CONSTRAINT chk_teachers_experience_non_neg CHECK (experience_years IS NULL OR experience_years >= 0)
);

CREATE INDEX idx_teachers_school_id ON public.teachers (school_id);
CREATE INDEX idx_teachers_profile_id ON public.teachers (profile_id);
CREATE INDEX idx_teachers_status ON public.teachers (school_id, status);
CREATE INDEX idx_teachers_department ON public.teachers (school_id, department);

-- ============================================================================
-- 6. SECTIONS
-- ============================================================================

CREATE TABLE public.sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  name text NOT NULL,
  room_number text,
  capacity integer NOT NULL DEFAULT 40,
  class_teacher_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_sections_class_name UNIQUE (class_id, name),
  CONSTRAINT chk_sections_capacity CHECK (capacity > 0)
);

CREATE INDEX idx_sections_school_id ON public.sections (school_id);
CREATE INDEX idx_sections_class_id ON public.sections (class_id);
CREATE INDEX idx_sections_class_teacher_id ON public.sections (class_teacher_id);

-- ============================================================================
-- 7. SUBJECTS
-- ============================================================================

CREATE TABLE public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  name text NOT NULL,
  code text NOT NULL,
  subject_type public.subject_type NOT NULL DEFAULT 'core',
  description text,
  max_marks numeric(6,2) NOT NULL DEFAULT 100.00,
  passing_marks numeric(6,2) NOT NULL DEFAULT 33.00,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_subjects_school_code UNIQUE (school_id, code),
  CONSTRAINT chk_subjects_marks CHECK (max_marks > 0 AND passing_marks >= 0 AND passing_marks <= max_marks)
);

CREATE INDEX idx_subjects_school_id ON public.subjects (school_id);
CREATE INDEX idx_subjects_class_id ON public.subjects (class_id);
CREATE INDEX idx_subjects_type ON public.subjects (school_id, subject_type);

-- ============================================================================
-- 8. STUDENTS (Parent/Guardian contact fields stored directly here)
-- ============================================================================

CREATE TABLE public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE RESTRICT,
  admission_number text NOT NULL,
  roll_number text,
  first_name text NOT NULL,
  last_name text,
  gender public.gender_type,
  date_of_birth date,
  blood_group text,
  email text,
  phone text,
  admission_date date NOT NULL DEFAULT CURRENT_DATE,
  previous_school text,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  postal_code text,
  medical_notes text,
  photo_url text,
  -- Parent / Guardian contact details (no separate Parent login/table)
  father_name text,
  father_phone text,
  mother_name text,
  mother_phone text,
  guardian_name text,
  guardian_phone text,
  guardian_relation text,
  guardian_email text,
  emergency_contact_name text,
  emergency_contact_phone text,
  status public.student_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_students_school_admission_number UNIQUE (school_id, admission_number)
);

-- Roll number unique within the same session & section when assigned
CREATE UNIQUE INDEX idx_students_unique_roll_per_section
  ON public.students (academic_session_id, section_id, roll_number)
  WHERE roll_number IS NOT NULL AND trim(roll_number) <> '';

CREATE INDEX idx_students_school_id ON public.students (school_id);
CREATE INDEX idx_students_profile_id ON public.students (profile_id);
CREATE INDEX idx_students_class_section ON public.students (class_id, section_id);
CREATE INDEX idx_students_session_status ON public.students (academic_session_id, status);
CREATE INDEX idx_students_status ON public.students (school_id, status);

-- ============================================================================
-- 9. TEACHER ASSIGNMENTS (Teacher <-> Class / Section / Subject)
-- ============================================================================

CREATE TABLE public.teacher_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE CASCADE,
  is_class_teacher boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Unique subject assignment per session/teacher/section/subject
CREATE UNIQUE INDEX idx_teacher_assignments_unique_subject
  ON public.teacher_assignments (academic_session_id, teacher_id, section_id, subject_id)
  WHERE subject_id IS NOT NULL;

-- Unique class-teacher assignment (subject_id IS NULL) per session/teacher/section
CREATE UNIQUE INDEX idx_teacher_assignments_unique_class_teacher
  ON public.teacher_assignments (academic_session_id, teacher_id, section_id)
  WHERE subject_id IS NULL AND is_class_teacher = true;

CREATE INDEX idx_teacher_assignments_school_id ON public.teacher_assignments (school_id);
CREATE INDEX idx_teacher_assignments_teacher_id ON public.teacher_assignments (teacher_id);
CREATE INDEX idx_teacher_assignments_class_section ON public.teacher_assignments (class_id, section_id);
CREATE INDEX idx_teacher_assignments_subject_id ON public.teacher_assignments (subject_id);

-- ============================================================================
-- 10. STUDENT ATTENDANCE
-- ============================================================================

CREATE TABLE public.student_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE RESTRICT,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  attendance_date date NOT NULL,
  status public.attendance_status NOT NULL,
  remarks text,
  marked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- One daily record per student when subject_id IS NULL
CREATE UNIQUE INDEX idx_student_attendance_daily_unique
  ON public.student_attendance (student_id, attendance_date)
  WHERE subject_id IS NULL;

-- One subject-wise record per student/date/subject when subject_id IS NOT NULL
CREATE UNIQUE INDEX idx_student_attendance_subject_unique
  ON public.student_attendance (student_id, attendance_date, subject_id)
  WHERE subject_id IS NOT NULL;

CREATE INDEX idx_student_attendance_school_date ON public.student_attendance (school_id, attendance_date);
CREATE INDEX idx_student_attendance_section_date ON public.student_attendance (section_id, attendance_date);
CREATE INDEX idx_student_attendance_student_date ON public.student_attendance (student_id, attendance_date DESC);

-- ============================================================================
-- 11. TEACHER ATTENDANCE
-- ============================================================================

CREATE TABLE public.teacher_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  status public.attendance_status NOT NULL,
  check_in_time time,
  check_out_time time,
  remarks text,
  marked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_teacher_attendance_teacher_date UNIQUE (teacher_id, attendance_date),
  CONSTRAINT chk_teacher_attendance_times CHECK (
    check_out_time IS NULL OR check_in_time IS NULL OR check_out_time >= check_in_time
  )
);

CREATE INDEX idx_teacher_attendance_school_date ON public.teacher_attendance (school_id, attendance_date);
CREATE INDEX idx_teacher_attendance_teacher_date ON public.teacher_attendance (teacher_id, attendance_date DESC);

-- ============================================================================
-- 12. HOMEWORK
-- ============================================================================

CREATE TABLE public.homework (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE RESTRICT,
  title text NOT NULL,
  description text,
  assigned_date date NOT NULL DEFAULT CURRENT_DATE,
  due_date date NOT NULL,
  max_marks numeric(6,2),
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_homework_title_not_empty CHECK (char_length(trim(title)) > 0),
  CONSTRAINT chk_homework_dates CHECK (due_date >= assigned_date),
  CONSTRAINT chk_homework_max_marks CHECK (max_marks IS NULL OR max_marks > 0)
);

CREATE INDEX idx_homework_school_id ON public.homework (school_id);
CREATE INDEX idx_homework_section_due ON public.homework (section_id, due_date DESC);
CREATE INDEX idx_homework_teacher_id ON public.homework (teacher_id);
CREATE INDEX idx_homework_subject_id ON public.homework (subject_id);

-- ============================================================================
-- 13. HOMEWORK ATTACHMENTS
-- ============================================================================

CREATE TABLE public.homework_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  homework_id uuid NOT NULL REFERENCES public.homework(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_url text NOT NULL,
  mime_type text,
  file_size_bytes bigint,
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_homework_attachments_size CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0)
);

CREATE INDEX idx_homework_attachments_homework_id ON public.homework_attachments (homework_id);
CREATE INDEX idx_homework_attachments_school_id ON public.homework_attachments (school_id);

-- ============================================================================
-- 14. EXAMINATIONS
-- ============================================================================

CREATE TABLE public.examinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  name text NOT NULL,
  term_name text,
  description text,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status public.exam_status NOT NULL DEFAULT 'scheduled',
  is_published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_examinations_school_session_name UNIQUE (school_id, academic_session_id, name),
  CONSTRAINT chk_examinations_dates CHECK (end_date >= start_date)
);

CREATE INDEX idx_examinations_school_session ON public.examinations (school_id, academic_session_id);
CREATE INDEX idx_examinations_status ON public.examinations (school_id, status);

-- ============================================================================
-- 15. EXAM SUBJECTS
-- ============================================================================

CREATE TABLE public.exam_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  examination_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  exam_date date,
  start_time time,
  end_time time,
  room_number text,
  max_marks numeric(6,2) NOT NULL DEFAULT 100.00,
  passing_marks numeric(6,2) NOT NULL DEFAULT 33.00,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_exam_subjects_exam_class_subject UNIQUE (examination_id, class_id, subject_id),
  CONSTRAINT chk_exam_subjects_marks CHECK (max_marks > 0 AND passing_marks >= 0 AND passing_marks <= max_marks),
  CONSTRAINT chk_exam_subjects_time CHECK (end_time IS NULL OR start_time IS NULL OR end_time > start_time)
);

CREATE INDEX idx_exam_subjects_school_id ON public.exam_subjects (school_id);
CREATE INDEX idx_exam_subjects_examination_id ON public.exam_subjects (examination_id);
CREATE INDEX idx_exam_subjects_class_subject ON public.exam_subjects (class_id, subject_id);

-- ============================================================================
-- 16. STUDENT MARKS
-- ============================================================================

CREATE TABLE public.student_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  exam_subject_id uuid NOT NULL REFERENCES public.exam_subjects(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  marks_obtained numeric(6,2),
  is_absent boolean NOT NULL DEFAULT false,
  grade text,
  remarks text,
  entered_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_student_marks_exam_subject_student UNIQUE (exam_subject_id, student_id),
  CONSTRAINT chk_student_marks_non_neg CHECK (marks_obtained IS NULL OR marks_obtained >= 0),
  CONSTRAINT chk_student_marks_absent_logic CHECK (NOT (is_absent = true AND marks_obtained IS NOT NULL))
);

CREATE INDEX idx_student_marks_school_id ON public.student_marks (school_id);
CREATE INDEX idx_student_marks_exam_subject_id ON public.student_marks (exam_subject_id);
CREATE INDEX idx_student_marks_student_id ON public.student_marks (student_id);

-- ============================================================================
-- 17. FEE STRUCTURES
-- ============================================================================

CREATE TABLE public.fee_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  category text NOT NULL,
  name text NOT NULL,
  description text,
  amount numeric(12,2) NOT NULL,
  frequency public.fee_frequency NOT NULL DEFAULT 'quarterly',
  due_day smallint,
  late_fee_per_day numeric(10,2) NOT NULL DEFAULT 0.00,
  is_mandatory boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_fee_structures_session_class_name UNIQUE (academic_session_id, class_id, name),
  CONSTRAINT chk_fee_structures_amount CHECK (amount >= 0),
  CONSTRAINT chk_fee_structures_late_fee CHECK (late_fee_per_day >= 0),
  CONSTRAINT chk_fee_structures_due_day CHECK (due_day IS NULL OR due_day BETWEEN 1 AND 31)
);

CREATE INDEX idx_fee_structures_school_session ON public.fee_structures (school_id, academic_session_id);
CREATE INDEX idx_fee_structures_class_id ON public.fee_structures (class_id);

-- ============================================================================
-- 18. FEE RECORDS (Student Invoices / Dues)
-- ============================================================================

CREATE TABLE public.fee_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  fee_structure_id uuid REFERENCES public.fee_structures(id) ON DELETE SET NULL,
  invoice_number text NOT NULL,
  title text NOT NULL,
  amount_due numeric(12,2) NOT NULL,
  discount_amount numeric(12,2) NOT NULL DEFAULT 0.00,
  late_fee_amount numeric(12,2) NOT NULL DEFAULT 0.00,
  amount_paid numeric(12,2) NOT NULL DEFAULT 0.00,
  due_date date NOT NULL,
  status public.fee_status NOT NULL DEFAULT 'pending',
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_fee_records_school_invoice_number UNIQUE (school_id, invoice_number),
  CONSTRAINT chk_fee_records_amounts CHECK (
    amount_due >= 0
    AND discount_amount >= 0
    AND late_fee_amount >= 0
    AND amount_paid >= 0
  )
);

CREATE INDEX idx_fee_records_school_id ON public.fee_records (school_id);
CREATE INDEX idx_fee_records_student_status ON public.fee_records (student_id, status);
CREATE INDEX idx_fee_records_due_date ON public.fee_records (school_id, due_date);
CREATE INDEX idx_fee_records_status ON public.fee_records (school_id, status);

-- ============================================================================
-- 19. FEE PAYMENTS
-- ============================================================================

CREATE TABLE public.fee_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  fee_record_id uuid NOT NULL REFERENCES public.fee_records(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  receipt_number text NOT NULL,
  amount numeric(12,2) NOT NULL,
  payment_method public.payment_method NOT NULL,
  payment_date timestamptz NOT NULL DEFAULT timezone('utc', now()),
  transaction_reference text,
  notes text,
  received_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_fee_payments_school_receipt_number UNIQUE (school_id, receipt_number),
  CONSTRAINT chk_fee_payments_amount CHECK (amount > 0)
);

CREATE INDEX idx_fee_payments_school_id ON public.fee_payments (school_id);
CREATE INDEX idx_fee_payments_fee_record_id ON public.fee_payments (fee_record_id);
CREATE INDEX idx_fee_payments_student_id ON public.fee_payments (student_id);
CREATE INDEX idx_fee_payments_date ON public.fee_payments (school_id, payment_date DESC);

-- ============================================================================
-- 20. TIMETABLES
-- ============================================================================

CREATE TABLE public.timetables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  teacher_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
  day_of_week public.day_of_week NOT NULL,
  period_number smallint NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  room_number text,
  is_break boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_timetables_section_slot UNIQUE (academic_session_id, section_id, day_of_week, period_number),
  CONSTRAINT chk_timetables_period CHECK (period_number > 0),
  CONSTRAINT chk_timetables_time CHECK (end_time > start_time)
);

-- Prevent double-booking a teacher in the same session, day, and period
CREATE UNIQUE INDEX idx_timetables_no_teacher_conflict
  ON public.timetables (academic_session_id, teacher_id, day_of_week, period_number)
  WHERE teacher_id IS NOT NULL AND is_break = false;

CREATE INDEX idx_timetables_school_id ON public.timetables (school_id);
CREATE INDEX idx_timetables_section_day ON public.timetables (section_id, day_of_week, period_number);
CREATE INDEX idx_timetables_teacher_day ON public.timetables (teacher_id, day_of_week, period_number);

-- ============================================================================
-- 21. NOTICES
-- ============================================================================

CREATE TABLE public.notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  title text NOT NULL,
  content text NOT NULL,
  audience public.notice_audience NOT NULL DEFAULT 'all',
  priority public.notice_priority NOT NULL DEFAULT 'normal',
  class_id uuid REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id uuid REFERENCES public.sections(id) ON DELETE CASCADE,
  attachment_url text,
  published_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  publish_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  expires_at timestamptz,
  is_pinned boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_notices_title_not_empty CHECK (char_length(trim(title)) > 0),
  CONSTRAINT chk_notices_class_target CHECK (audience <> 'class' OR class_id IS NOT NULL),
  CONSTRAINT chk_notices_expiry CHECK (expires_at IS NULL OR expires_at >= publish_at)
);

CREATE INDEX idx_notices_school_published ON public.notices (school_id, is_published, publish_at DESC);
CREATE INDEX idx_notices_audience ON public.notices (school_id, audience);
CREATE INDEX idx_notices_class_section ON public.notices (class_id, section_id);

-- ============================================================================
-- 22. LEAVE APPLICATIONS
-- ============================================================================

CREATE TABLE public.leave_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  applicant_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  applicant_role public.user_role NOT NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
  teacher_id uuid REFERENCES public.teachers(id) ON DELETE CASCADE,
  leave_type text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text NOT NULL,
  status public.leave_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_leave_dates CHECK (end_date >= start_date),
  CONSTRAINT chk_leave_reason_not_empty CHECK (char_length(trim(reason)) > 0),
  CONSTRAINT chk_leave_applicant_role CHECK (applicant_role IN ('teacher', 'student', 'school_admin', 'super_admin')),
  CONSTRAINT chk_leave_single_entity CHECK (NOT (student_id IS NOT NULL AND teacher_id IS NOT NULL))
);

CREATE INDEX idx_leave_applications_school_status ON public.leave_applications (school_id, status);
CREATE INDEX idx_leave_applications_applicant ON public.leave_applications (applicant_profile_id, created_at DESC);
CREATE INDEX idx_leave_applications_student_id ON public.leave_applications (student_id);
CREATE INDEX idx_leave_applications_teacher_id ON public.leave_applications (teacher_id);

-- ============================================================================
-- 23. ACTIVITY LOGS (Immutable Audit Trail)
-- ============================================================================

CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role public.user_role,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  description text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address inet,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_activity_logs_action_not_empty CHECK (char_length(trim(action)) > 0),
  CONSTRAINT chk_activity_logs_entity_not_empty CHECK (char_length(trim(entity_type)) > 0)
);

CREATE INDEX idx_activity_logs_school_created ON public.activity_logs (school_id, created_at DESC);
CREATE INDEX idx_activity_logs_actor_id ON public.activity_logs (actor_id, created_at DESC);
CREATE INDEX idx_activity_logs_entity ON public.activity_logs (entity_type, entity_id);

-- ============================================================================
-- UPDATED_AT TRIGGERS
-- ============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'schools',
    'academic_sessions',
    'profiles',
    'classes',
    'teachers',
    'sections',
    'subjects',
    'students',
    'teacher_assignments',
    'student_attendance',
    'teacher_attendance',
    'homework',
    'homework_attachments',
    'examinations',
    'exam_subjects',
    'student_marks',
    'fee_structures',
    'fee_records',
    'fee_payments',
    'timetables',
    'notices',
    'leave_applications',
    'activity_logs'
  ]
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%I_set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END;
$$;

-- ============================================================================
-- AUTO-CREATE PROFILE ON auth.users SIGNUP
-- Security: Always default newly created self-signup accounts to ''student''
-- so user-supplied metadata can never self-escalate to admin or teacher.
-- Admins promote roles via privileged server/admin tooling.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  resolved_name text;
  resolved_lang public.language_code;
BEGIN
  resolved_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'School User'
  );

  resolved_lang := CASE
    WHEN NEW.raw_user_meta_data ->> 'preferred_language' = 'hi' THEN 'hi'::public.language_code
    ELSE 'en'::public.language_code
  END;

  INSERT INTO public.profiles (
    id,
    full_name,
    email,
    role,
    preferred_language,
    is_active
  )
  VALUES (
    NEW.id,
    resolved_name,
    COALESCE(NEW.email, NEW.id::text || '@pending.local'),
    'student'::public.user_role,
    resolved_lang,
    true
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();
