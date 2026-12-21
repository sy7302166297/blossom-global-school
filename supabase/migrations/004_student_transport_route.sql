-- ============================================================================
-- The Blossoms Global School Management Application
-- Migration 004: Student Transport Route Link & Monthly Fee Billing Period
-- ============================================================================
-- Safe, additive, idempotent migration (uses IF NOT EXISTS everywhere).
-- Does NOT modify or delete existing data or RLS policies.
-- ============================================================================

-- 1. Students: ensure transport_route exists and add FK to exact Bus Fee structure
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS transport_route text,
  ADD COLUMN IF NOT EXISTS transport_fee_structure_id uuid
    REFERENCES public.fee_structures(id) ON DELETE SET NULL;

-- 2. Fee Records: track billing_period (e.g. '2026-12') to skip monthly duplicates
ALTER TABLE public.fee_records
  ADD COLUMN IF NOT EXISTS billing_period text;

-- 3. Safe backfill: link students.transport_fee_structure_id where transport_route
--    exactly matches an existing transport fee_structures.route_label or name
UPDATE public.students st
SET transport_fee_structure_id = fs.id
FROM public.fee_structures fs
WHERE st.uses_transport = true
  AND st.transport_fee_structure_id IS NULL
  AND st.transport_route IS NOT NULL
  AND fs.school_id = st.school_id
  AND fs.fee_type = 'transport'::public.fee_type
  AND fs.is_active = true
  AND (
    lower(trim(coalesce(fs.route_label, ''))) = lower(trim(st.transport_route))
    OR lower(trim(fs.name)) = lower(trim(st.transport_route))
  );

-- 4. Performance & duplicate-detection indexes
CREATE INDEX IF NOT EXISTS idx_students_transport_fee_structure_id
  ON public.students (transport_fee_structure_id)
  WHERE transport_fee_structure_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fee_records_billing_period
  ON public.fee_records (student_id, fee_structure_id, billing_period)
  WHERE billing_period IS NOT NULL;
