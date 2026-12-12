BEGIN;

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
v_session RECORD;
    v_now TIMESTAMPTZ;
BEGIN

    -- 1. Administrator authorization.

    IF NOT public.is_admin() THEN

        RAISE EXCEPTION
            'Administrator access required'
            USING ERRCODE = '42501';

END IF;


    -- 2. Validate requested phase.

    IF p_phase IS NULL
       OR p_phase NOT IN (
           'open',
           'locked',
           'closed'
       )
    THEN

        RAISE EXCEPTION
            'Invalid meal phase'
            USING ERRCODE = '22023';

END IF;


    -- 3. Lock the session during transition.

SELECT
    s.id,
    s.hostel_id,
    s.meal_date,
    s.manual_phase,
    s.declaration_cutoff,
    s.service_start,
    s.service_end,
    i.timezone

INTO v_session

FROM public.hostel_meal_sessions s

         JOIN public.hostels h
              ON h.id = s.hostel_id

         JOIN public.institutions i
              ON i.id = h.institution_id

WHERE s.id = p_session_id

    FOR UPDATE OF s;


-- 4. Institution and hostel isolation.

IF NOT FOUND
       OR NOT public.can_access_hostel(
           v_session.hostel_id
       )
    THEN

        RAISE EXCEPTION
            'Unauthorized meal session'
            USING ERRCODE = '42501';

END IF;


    -- Read current time after obtaining the lock.

    v_now := clock_timestamp();


    -- 5. Historical sessions cannot be modified.

    IF v_session.meal_date <> (
        v_now AT TIME ZONE v_session.timezone
    )::DATE
    THEN

        RAISE EXCEPTION
            'Only current-day meal sessions can be modified'
            USING ERRCODE = '55000';

END IF;


    -- 6. Manually closed sessions are terminal.

    IF v_session.manual_phase = 'closed' THEN

        IF p_phase = 'closed' THEN

            -- Repeated closure is harmless.

            RETURN;

END IF;

        RAISE EXCEPTION
            'Closed meal sessions cannot be reopened'
            USING ERRCODE = '55000';

END IF;


    -- 7. Completed service periods cannot be reopened.

    IF v_now >= v_session.service_end THEN

        IF p_phase <> 'closed' THEN

            RAISE EXCEPTION
                'Meal service has already ended'
                USING ERRCODE = '55000';

END IF;

END IF;


    -- 8. Declaration deadlines cannot be bypassed.

    IF p_phase = 'open'
       AND v_now >= v_session.declaration_cutoff
    THEN

        RAISE EXCEPTION
            'The meal declaration deadline has passed'
            USING ERRCODE = '55000';

END IF;


    -- 9. Avoid unnecessary repeated updates.

    IF v_session.manual_phase = p_phase THEN

        RETURN;

END IF;


    -- 10. Apply the authorized transition.

UPDATE public.hostel_meal_sessions

SET
    manual_phase = p_phase,
    updated_by = auth.uid(),
    updated_at = v_now

WHERE id = p_session_id;


-- 11. Invalidate attendance tokens on closure.

IF p_phase = 'closed' THEN

DELETE FROM public.hostel_attendance_tokens

WHERE session_id = p_session_id;

END IF;

END;
$$;


-- Preserve strict API permissions.

REVOKE ALL ON FUNCTION
    public.set_hostel_meal_phase(UUID, TEXT)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.set_hostel_meal_phase(UUID, TEXT)
TO authenticated;

COMMIT;