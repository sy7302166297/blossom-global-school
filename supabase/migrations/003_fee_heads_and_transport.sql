-- ============================================================================
-- The Blossoms Global School Management Application
-- Migration 003: Multi-Head Fee Categories, Grouped Receipts & Student Transport
-- ============================================================================
-- Safe, additive, idempotent migration (uses IF NOT EXISTS everywhere).
-- Safe to run even if 003_fee_heads.sql was already executed.
-- Does NOT delete or break any existing data or RLS policies.
-- ============================================================================

-- 1. Fee Type Enum (tuition | transport | annual | admission | exam | other)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'fee_type'
      AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.fee_type AS ENUM (
      'tuition',
      'transport',
      'annual',
      'admission',
      'exam',
      'other'
    );
  END IF;
END;
$$;

-- 2. Fee Structures: separate fee head type & optional route/distance label
ALTER TABLE public.fee_structures
  ADD COLUMN IF NOT EXISTS fee_type public.fee_type NOT NULL DEFAULT 'tuition',
  ADD COLUMN IF NOT EXISTS route_label text;

-- 3. Fee Records: fee head type & optional head label (route/month note)
ALTER TABLE public.fee_records
  ADD COLUMN IF NOT EXISTS fee_type public.fee_type NOT NULL DEFAULT 'tuition',
  ADD COLUMN IF NOT EXISTS head_label text;

-- 4. Fee Payments: receipt grouping columns for single itemized receipts
ALTER TABLE public.fee_payments
  ADD COLUMN IF NOT EXISTS receipt_group_id uuid,
  ADD COLUMN IF NOT EXISTS receipt_group_number text;

-- 5. Students: per-student bus / transport opt-in flag & optional route note
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS uses_transport boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS transport_route text;

-- 6. Safe backfill of existing fee_structures.fee_type from category/name
UPDATE public.fee_structures
SET fee_type = CASE
  WHEN lower(coalesce(category, '') || ' ' || coalesce(name, '')) ~ '(transport|bus|van|conveyance|route)'
    THEN 'transport'::public.fee_type
  WHEN lower(coalesce(category, '') || ' ' || coalesce(name, '')) ~ '(annual|development|session)'
    THEN 'annual'::public.fee_type
  WHEN lower(coalesce(category, '') || ' ' || coalesce(name, '')) ~ '(admission|registration|enrollment|prospectus)'
    THEN 'admission'::public.fee_type
  WHEN lower(coalesce(category, '') || ' ' || coalesce(name, '')) ~ '(exam|assessment|test)'
    THEN 'exam'::public.fee_type
  WHEN lower(coalesce(category, '') || ' ' || coalesce(name, '')) ~ '(other|misc|miscellaneous|uniform|book|lab|library|sport|activity)'
    THEN 'other'::public.fee_type
  ELSE 'tuition'::public.fee_type
END
WHERE fee_type = 'tuition'::public.fee_type;

-- 7. Safe backfill of existing fee_records.fee_type from linked structure or title
UPDATE public.fee_records fr
SET fee_type = fs.fee_type
FROM public.fee_structures fs
WHERE fr.fee_structure_id = fs.id
  AND fr.fee_type = 'tuition'::public.fee_type
  AND fs.fee_type <> 'tuition'::public.fee_type;

UPDATE public.fee_records
SET fee_type = CASE
  WHEN lower(coalesce(title, '')) ~ '(transport|bus|van|conveyance|route)'
    THEN 'transport'::public.fee_type
  WHEN lower(coalesce(title, '')) ~ '(annual|development|session)'
    THEN 'annual'::public.fee_type
  WHEN lower(coalesce(title, '')) ~ '(admission|registration|enrollment|prospectus)'
    THEN 'admission'::public.fee_type
  WHEN lower(coalesce(title, '')) ~ '(exam|assessment|test)'
    THEN 'exam'::public.fee_type
  WHEN lower(coalesce(title, '')) ~ '(other|misc|miscellaneous|uniform|book|lab|library|sport|activity)'
    THEN 'other'::public.fee_type
  ELSE fee_type
END
WHERE fee_type = 'tuition'::public.fee_type
  AND fee_structure_id IS NULL;

-- 8. Performance indexes
CREATE INDEX IF NOT EXISTS idx_fee_structures_fee_type
  ON public.fee_structures (school_id, fee_type);

CREATE INDEX IF NOT EXISTS idx_fee_records_fee_type
  ON public.fee_records (school_id, fee_type);

CREATE INDEX IF NOT EXISTS idx_fee_records_student_fee_type
  ON public.fee_records (student_id, fee_type);

CREATE INDEX IF NOT EXISTS idx_fee_payments_receipt_group_id
  ON public.fee_payments (receipt_group_id)
  WHERE receipt_group_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_students_uses_transport
  ON public.students (school_id, uses_transport);
