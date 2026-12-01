-- ============================================
-- LK Gloss & Detail — Phase G Pre-Launch RLS & Booking Hardening
-- Idempotent: safe to run multiple times on existing and fresh databases.
-- ============================================

-- 1. Drop permissive anon/public policies (server routes/actions use createServiceClient)
-- Note: Keep "Anyone can read active services" on public.services untouched.
DROP POLICY IF EXISTS "Anyone can create an appointment" ON public.appointments;
DROP POLICY IF EXISTS "Anyone can create appointment services" ON public.appointment_services;
DROP POLICY IF EXISTS "Anyone can submit contact" ON public.contact_submissions;
DROP POLICY IF EXISTS "Anyone can read blocked dates" ON public.blocked_dates;
DROP POLICY IF EXISTS "Anyone can read chatbot knowledge" ON public.chatbot_knowledge;

-- 2. Harden public.create_booking RPC: Berlin past-date guard, deduplication, active service validation
CREATE OR REPLACE FUNCTION public.create_booking(
  p_first_name TEXT,
  p_last_name TEXT,
  p_email TEXT,
  p_phone TEXT,
  p_car_description TEXT,
  p_booking_date DATE,
  p_service_ids UUID[]
) RETURNS UUID
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_appointment_id UUID;
  v_unique_ids UUID[];
  v_active_count INTEGER;
BEGIN
  -- 1. Enforce past-date guard in Europe/Berlin business timezone
  IF p_booking_date IS NULL THEN
    RAISE EXCEPTION 'PAST_DATE' USING ERRCODE = '23514';
  END IF;

  IF p_booking_date < (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Berlin')::date THEN
    RAISE EXCEPTION 'PAST_DATE' USING ERRCODE = '23514';
  END IF;

  -- 2. Deduplicate and verify all requested service IDs exist and are active
  IF p_service_ids IS NULL THEN
    RAISE EXCEPTION 'INVALID_SERVICES' USING ERRCODE = '23503';
  END IF;

  SELECT ARRAY(SELECT DISTINCT unnest(p_service_ids)) INTO v_unique_ids;

  IF COALESCE(cardinality(v_unique_ids), 0) = 0 THEN
    RAISE EXCEPTION 'INVALID_SERVICES' USING ERRCODE = '23503';
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.services
  WHERE id = ANY(v_unique_ids) AND active = true;

  IF v_active_count <> cardinality(v_unique_ids) THEN
    RAISE EXCEPTION 'INVALID_SERVICES' USING ERRCODE = '23503';
  END IF;

  -- 3. Check date is not manually blocked by admin
  IF EXISTS (
    SELECT 1 FROM public.blocked_dates
    WHERE blocked_date = p_booking_date
  ) THEN
    RAISE EXCEPTION 'DATE_BLOCKED' USING ERRCODE = '23514';
  END IF;

  -- 4. Insert appointment (TOCTOU-safe: partial unique index catches concurrent active bookings)
  BEGIN
    INSERT INTO public.appointments (
      first_name,
      last_name,
      email,
      phone,
      car_description,
      booking_date,
      status
    )
    VALUES (
      p_first_name,
      p_last_name,
      p_email,
      p_phone,
      p_car_description,
      p_booking_date,
      'pending'
    )
    RETURNING id INTO v_appointment_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'DATE_TAKEN' USING ERRCODE = '23505';
  END;

  -- 5. Insert deduplicated junction rows
  INSERT INTO public.appointment_services (appointment_id, service_id)
  SELECT v_appointment_id, unnest(v_unique_ids);

  -- 6. Return the new appointment id (never inserts into blocked_dates)
  RETURN v_appointment_id;
END;
$$;

-- 3. Restrict RPC execution privileges
REVOKE ALL ON FUNCTION public.create_booking(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_booking(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, UUID[]) TO service_role;

REVOKE ALL ON FUNCTION public.update_appointment_with_services(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_appointment_with_services(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, UUID[]) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.match_chatbot_docs(VECTOR(1536), INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_chatbot_docs(VECTOR(1536), INTEGER, TEXT) TO authenticated, service_role;
