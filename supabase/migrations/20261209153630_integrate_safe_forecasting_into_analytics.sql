BEGIN;

-- Preserve the existing analytics engine internally.

ALTER FUNCTION public.get_hostel_meal_analytics(
    UUID, INTEGER
    )
    RENAME TO get_hostel_meal_analytics_internal;

REVOKE ALL ON FUNCTION
    public.get_hostel_meal_analytics_internal(
    UUID, INTEGER
    )
    FROM PUBLIC, anon, authenticated;


-- Preserve the existing frontend API contract while
-- replacing the unsafe preparation calculation.

CREATE FUNCTION public.get_hostel_meal_analytics(
    p_hostel_id UUID,
    p_buffer_percent INTEGER DEFAULT 5
)
    RETURNS TABLE (
                      session_id UUID,
                      meal_id TEXT,
                      meal_date DATE,
                      phase TEXT,
                      attendance_open BOOLEAN,
                      total_students BIGINT,
                      confirmed_students BIGINT,
                      skipping_students BIGINT,
                      pending_students BIGINT,
                      checked_in_students BIGINT,
                      awaiting_checkin BIGINT,
                      no_show_students BIGINT,
                      recommended_portions BIGINT,
                      potential_portions_saved BIGINT,
                      attendance_rate NUMERIC
                  )
    LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN

        RAISE EXCEPTION
            'Unauthorized hostel analytics'
            USING ERRCODE = '42501';

END IF;

    IF p_buffer_percent IS NULL
       OR p_buffer_percent NOT BETWEEN 0 AND 100
    THEN

        RAISE EXCEPTION
            'Invalid preparation buffer'
            USING ERRCODE = '22023';

END IF;

RETURN QUERY

    WITH base AS MATERIALIZED (

        SELECT *
        FROM public.get_hostel_meal_analytics_internal(
            p_hostel_id,
            p_buffer_percent
        )

    ),

    forecasts AS (

        SELECT
            b.*,

            CASE

                WHEN b.total_students IS NULL
                  OR b.pending_students IS NULL
                  OR b.phase = 'closed'

                THEN NULL::JSONB

                ELSE public.calculate_meal_demand(
                    b.total_students,
                    b.confirmed_students,
                    b.skipping_students,
                    b.pending_students,
                    p_buffer_percent
                )

            END AS demand

        FROM base b

    )

SELECT

    f.session_id,
    f.meal_id,
    f.meal_date,
    f.phase,
    f.attendance_open,

    f.total_students,
    f.confirmed_students,
    f.skipping_students,
    f.pending_students,

    f.checked_in_students,
    f.awaiting_checkin,
    f.no_show_students,

    (
        f.demand->>'recommended_portions'
        )::BIGINT,

    f.total_students -
    (
        f.demand->>'recommended_portions'
        )::BIGINT,

    f.attendance_rate

FROM forecasts f;

END;
$$;

REVOKE ALL ON FUNCTION public.get_hostel_meal_analytics(
    UUID, INTEGER
    )
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_hostel_meal_analytics(
    UUID, INTEGER
)
TO authenticated;

COMMIT;