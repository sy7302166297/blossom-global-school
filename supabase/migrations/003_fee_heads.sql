-- ============================================================================
-- The Blossoms Global School Management Application
-- Migration 003: Multi-Head Fee Categories & Grouped Receipts
-- ============================================================================
-- Safe, additive, idempotent migration. Does NOT break or delete existing data.
-- Adds:
--   1. public.fee_type enum:
--        tuition | transport | annual | admission | exam | other
--   2. fee_structures.fee_type (default 'tuition') & fee_structures.route_label
--   3. fee_records.fee_type (default 'tuition') & fee_records.head_label
--   4. fee_payments.receipt_group_id & fee_payments.receipt_group_number
--      for single itemized receipts covering multiple fee heads.
--   5. Safe backfill from existing category/title values.
-- ============================================================================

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

-- 1. Fee Structures: add fee_type and optional route/label (e.g., Bus route/distance)
ALTER TABLE public.fee_structures
  ADD COLUMN IF NOT EXISTS fee_type public.fee_type NOT NULL DEFAULT 'tuition',
  ADD COLUMN IF NOT EXISTS route_label text;

-- 2. Fee Records: add fee_type and optional head_label (e.g., route/distance or month note)
ALTER TABLE public.fee_records
  ADD COLUMN IF NOT EXISTS fee_type public.fee_type NOT NULL DEFAULT 'tuition',
  ADD COLUMN IF NOT EXISTS head_label text;

-- 3. Fee Payments: add receipt grouping columns for multi-head single receipts
ALTER TABLE public.fee_payments
  ADD COLUMN IF NOT EXISTS receipt_group_id uuid,
  ADD COLUMN IF NOT EXISTS receipt_group_number text;

-- 4. Safe backfill of existing fee_structures.fee_type based on category/name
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

-- 5. Safe backfill of existing fee_records.fee_type from linked structure or title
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

-- 6. Helpful indexes
CREATE INDEX IF NOT EXISTS idx_fee_structures_fee_type
  ON public.fee_structures (school_id, fee_type);

CREATE INDEX IF NOT EXISTS idx_fee_records_fee_type
  ON public.fee_records (school_id, fee_type);

CREATE INDEX IF NOT EXISTS idx_fee_records_student_fee_type
  ON public.fee_records (student_id, fee_type);

CREATE INDEX IF NOT EXISTS idx_fee_payments_receipt_group_id
  ON public.fee_payments (receipt_group_id)
  WHERE receipt_group_id IS NOT NULL;
