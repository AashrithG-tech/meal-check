-- MealCheck: Real Hostel Meal Analytics

CREATE OR REPLACE FUNCTION public.get_hostel_meal_analytics(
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

    -- 1. Verify administrator authorization.

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized hostel analytics'
            USING ERRCODE = '42501';
END IF;

    -- 2. Validate food preparation buffer.

    IF p_buffer_percent IS NULL
       OR p_buffer_percent NOT BETWEEN 0 AND 100
    THEN
        RAISE EXCEPTION 'Invalid preparation buffer';
END IF;

    -- 3. Calculate real meal statistics.

RETURN QUERY

    WITH meal_states AS (

        SELECT *
        FROM public.get_hostel_meal_state(p_hostel_id)

    ),

    active_students AS (

        SELECT p.id
        FROM public.profiles p
        WHERE p.hostel_id = p_hostel_id
          AND p.role = 'student'
          AND p.is_active = TRUE

    ),

    meal_counts AS (

        SELECT
            ms.session_id,
            ms.meal_id,
            ms.meal_date,
            ms.phase,
            ms.attendance_open,

            COUNT(st.id) AS total,

            COUNT(st.id) FILTER (
                WHERE r.status = 'eating'
            ) AS confirmed,

            COUNT(st.id) FILTER (
                WHERE r.status = 'skipping'
            ) AS skipping,

            COUNT(st.id) FILTER (
                WHERE r.status IS NULL
                   OR r.status = 'pending'
            ) AS pending,

            COUNT(st.id) FILTER (
                WHERE r.checked_in = TRUE
            ) AS attended

        FROM meal_states ms

        LEFT JOIN active_students st
            ON TRUE

        LEFT JOIN public.hostel_meal_responses r
            ON r.session_id = ms.session_id
           AND r.student_id = st.id

        GROUP BY
            ms.session_id,
            ms.meal_id,
            ms.meal_date,
            ms.phase,
            ms.attendance_open

    ),

    calculated AS (

        SELECT
            mc.*,

            LEAST(
                mc.total,
                mc.confirmed +
                LEAST(
                    mc.pending,
                    CEIL(
                        mc.total *
                        p_buffer_percent / 100.0
                    )::BIGINT
                )
            ) AS recommended

        FROM meal_counts mc

    )

SELECT
    c.session_id,
    c.meal_id,
    c.meal_date,
    c.phase,
    c.attendance_open,
    c.total,
    c.confirmed,
    c.skipping,
    c.pending,
    c.attended,

    CASE
        WHEN clock_timestamp() < s.service_end
            THEN GREATEST(c.confirmed - c.attended, 0)
        ELSE 0::BIGINT
        END,

    CASE
        WHEN clock_timestamp() >= s.service_end
            THEN GREATEST(c.confirmed - c.attended, 0)
        ELSE 0::BIGINT
        END,

    c.recommended,

    GREATEST(c.total - c.recommended, 0),

    CASE
        WHEN c.confirmed > 0
            THEN ROUND(
                c.attended * 100.0 / c.confirmed,
                2
                 )
        ELSE NULL::NUMERIC
END

FROM calculated c

    JOIN public.hostel_meal_sessions s
        ON s.id = c.session_id

    ORDER BY s.service_start;

END;
$$;


-- 4. Secure analytics access.

REVOKE ALL ON FUNCTION
    public.get_hostel_meal_analytics(UUID, INTEGER)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_hostel_meal_analytics(UUID, INTEGER)
TO authenticated;

-- End of migration.