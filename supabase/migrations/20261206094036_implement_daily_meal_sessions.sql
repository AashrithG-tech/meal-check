-- MealCheck: Daily Meal Session Engine

-- 1. Internal session generation function.
-- Existing sessions are never overwritten.

CREATE OR REPLACE FUNCTION public.ensure_hostel_meal_sessions(
    p_hostel_id UUID,
    p_meal_date DATE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_timezone TEXT;
BEGIN
SELECT i.timezone
INTO v_timezone
FROM public.hostels h
         JOIN public.institutions i
              ON i.id = h.institution_id
WHERE h.id = p_hostel_id
  AND h.is_active = TRUE
  AND i.is_active = TRUE;

IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive hostel';
END IF;

    IF p_meal_date IS NULL THEN
        RAISE EXCEPTION 'Invalid meal date';
END IF;

INSERT INTO public.hostel_meal_sessions (
    hostel_id,
    meal_id,
    meal_date,
    declaration_cutoff,
    service_start,
    service_end
)
SELECT
    s.hostel_id,
    s.meal_id,
    p_meal_date,

    (p_meal_date + s.declaration_cutoff)
        AT TIME ZONE v_timezone,

    (p_meal_date + s.service_start)
        AT TIME ZONE v_timezone,

    (p_meal_date + s.service_end)
        AT TIME ZONE v_timezone

FROM public.hostel_meal_schedules s
WHERE s.hostel_id = p_hostel_id
  AND s.is_enabled = TRUE

    ON CONFLICT (
        hostel_id,
        meal_id,
        meal_date
    )
    DO NOTHING;

END;
$$;


-- 2. Internal function must not be directly
-- executable by frontend users.

REVOKE ALL ON FUNCTION public.ensure_hostel_meal_sessions(
    UUID, DATE
    )
    FROM PUBLIC, anon, authenticated;


-- 3. Hostel-aware meal schedule state RPC.

CREATE OR REPLACE FUNCTION public.get_hostel_meal_state(
    p_hostel_id UUID
)
RETURNS TABLE (
    session_id UUID,
    hostel_id UUID,
    meal_id TEXT,
    meal_date DATE,
    phase TEXT,
    attendance_open BOOLEAN,
    declaration_cutoff TIME,
    service_start TIME,
    service_end TIME,
    server_time TIMESTAMPTZ
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_timezone TEXT;
    v_today DATE;
    v_now TIMESTAMPTZ;
BEGIN

    IF NOT public.can_access_hostel(p_hostel_id) THEN
        RAISE EXCEPTION 'Unauthorized hostel access'
            USING ERRCODE = '42501';
END IF;

SELECT i.timezone
INTO v_timezone
FROM public.hostels h
         JOIN public.institutions i
              ON i.id = h.institution_id
WHERE h.id = p_hostel_id;

v_now := clock_timestamp();

    v_today := (
        v_now AT TIME ZONE v_timezone
    )::DATE;

    PERFORM public.ensure_hostel_meal_sessions(
        p_hostel_id,
        v_today
    );

    v_now := clock_timestamp();

RETURN QUERY
SELECT
    s.id,
    s.hostel_id,
    s.meal_id,
    s.meal_date,

    CASE
        WHEN s.manual_phase = 'closed'
            OR v_now >= s.service_end
            THEN 'closed'

        WHEN s.manual_phase = 'locked'
            OR v_now >= s.declaration_cutoff
            THEN 'locked'

        ELSE 'open'
        END,

    (
        v_now >= s.service_start
            AND v_now < s.service_end
            AND s.manual_phase <> 'closed'
        ),

    (
        s.declaration_cutoff
            AT TIME ZONE v_timezone
        )::TIME,

    (
        s.service_start
            AT TIME ZONE v_timezone
        )::TIME,

    (
        s.service_end
            AT TIME ZONE v_timezone
        )::TIME,

    v_now

FROM public.hostel_meal_sessions s
WHERE s.hostel_id = p_hostel_id
  AND s.meal_date = v_today
ORDER BY s.service_start;

END;
$$;


-- 4. Secure the meal state RPC.

REVOKE ALL ON FUNCTION public.get_hostel_meal_state(UUID)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_hostel_meal_state(UUID)
TO authenticated;


-- 5. Hostel-specific manual meal controls.

CREATE OR REPLACE FUNCTION public.set_hostel_meal_phase(
    p_session_id UUID,
    p_phase TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_hostel_id UUID;
    v_meal_date DATE;
    v_timezone TEXT;
BEGIN

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required'
            USING ERRCODE = '42501';
END IF;

    IF p_phase IS NULL
       OR p_phase NOT IN ('open', 'locked', 'closed')
    THEN
        RAISE EXCEPTION 'Invalid meal phase';
END IF;

SELECT
    s.hostel_id,
    s.meal_date,
    i.timezone
INTO
    v_hostel_id,
    v_meal_date,
    v_timezone
FROM public.hostel_meal_sessions s
         JOIN public.hostels h
              ON h.id = s.hostel_id
         JOIN public.institutions i
              ON i.id = h.institution_id
WHERE s.id = p_session_id
    FOR UPDATE OF s;

IF NOT FOUND
       OR NOT public.can_access_hostel(v_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized meal session'
            USING ERRCODE = '42501';
END IF;

    IF v_meal_date <> (
        clock_timestamp() AT TIME ZONE v_timezone
    )::DATE THEN
        RAISE EXCEPTION 'Historical sessions cannot be modified';
END IF;

UPDATE public.hostel_meal_sessions
SET
    manual_phase = p_phase,
    updated_by = auth.uid(),
    updated_at = clock_timestamp()
WHERE id = p_session_id;

END;
$$;


-- 6. Secure the manual control RPC.

REVOKE ALL ON FUNCTION public.set_hostel_meal_phase(
    UUID, TEXT
    )
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.set_hostel_meal_phase(
    UUID, TEXT
)
TO authenticated;

-- End of migration.