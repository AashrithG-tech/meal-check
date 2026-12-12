BEGIN;

CREATE FUNCTION public.get_hostel_participation_history(
    p_hostel_id UUID,
    p_days INTEGER DEFAULT 7
)
    RETURNS TABLE (
                      meal_date DATE,
                      completed_sessions BIGINT,
                      verified_sessions BIGINT,
                      unavailable_sessions BIGINT,
                      roster_total BIGINT,
                      confirmed BIGINT,
                      skipping BIGINT,
                      pending BIGINT,
                      checked_in BIGINT,
                      no_shows BIGINT,
                      declaration_coverage NUMERIC,
                      attendance_rate NUMERIC
                  )
    LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_today DATE;
    v_now TIMESTAMPTZ := statement_timestamp();
BEGIN

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized hostel access'
            USING ERRCODE = '42501';
END IF;

    IF p_days IS NULL
       OR p_days NOT BETWEEN 1 AND 90
    THEN
        RAISE EXCEPTION 'Invalid reporting period'
            USING ERRCODE = '22023';
END IF;

SELECT (v_now AT TIME ZONE i.timezone)::DATE
INTO STRICT v_today
FROM public.hostels h
    JOIN public.institutions i
ON i.id = h.institution_id
WHERE h.id = p_hostel_id;

RETURN QUERY

    WITH session_totals AS (

        SELECT
            s.id,
            s.meal_date AS report_date,
            s.roster_status,

            COUNT(st.student_id) AS roster_count,

            COUNT(st.student_id) FILTER (
                WHERE r.status = 'eating'
            ) AS eating_count,

            COUNT(st.student_id) FILTER (
                WHERE r.status = 'skipping'
            ) AS skipping_count,

            COUNT(st.student_id) FILTER (
                WHERE r.status IS NULL
                   OR r.status = 'pending'
            ) AS pending_count,

            COUNT(st.student_id) FILTER (
                WHERE r.status = 'eating'
                  AND r.checked_in = TRUE
            ) AS attendance_count,

            COUNT(st.student_id) FILTER (
                WHERE r.status = 'eating'
                  AND r.checked_in = FALSE
            ) AS no_show_count

        FROM public.hostel_meal_sessions s

        LEFT JOIN public.hostel_meal_session_students st
            ON st.session_id = s.id
           AND s.roster_status = 'captured'

        LEFT JOIN public.hostel_meal_responses r
            ON r.session_id = s.id
           AND r.student_id = st.student_id

        WHERE s.hostel_id = p_hostel_id

          AND s.meal_date BETWEEN
              v_today - (p_days - 1)
              AND v_today

          AND (
              s.service_end <= v_now

              OR (
                  s.manual_phase = 'closed'
                  AND s.service_start <= v_now
              )
          )

        GROUP BY
            s.id,
            s.meal_date,
            s.roster_status

    ),

    daily_totals AS (

        SELECT

            report_date,

            COUNT(*) AS session_count,

            COUNT(*) FILTER (
                WHERE roster_status = 'captured'
            ) AS verified_count,

            COUNT(*) FILTER (
                WHERE roster_status <> 'captured'
            ) AS unavailable_count,

            SUM(roster_count) FILTER (
                WHERE roster_status = 'captured'
            )::BIGINT AS roster_sum,

            SUM(eating_count) FILTER (
                WHERE roster_status = 'captured'
            )::BIGINT AS eating_sum,

            SUM(skipping_count) FILTER (
                WHERE roster_status = 'captured'
            )::BIGINT AS skipping_sum,

            SUM(pending_count) FILTER (
                WHERE roster_status = 'captured'
            )::BIGINT AS pending_sum,

            SUM(attendance_count) FILTER (
                WHERE roster_status = 'captured'
            )::BIGINT AS attendance_sum,

            SUM(no_show_count) FILTER (
                WHERE roster_status = 'captured'
            )::BIGINT AS no_show_sum

        FROM session_totals

        GROUP BY report_date

    )

SELECT

    d.report_date,

    d.session_count,
    d.verified_count,
    d.unavailable_count,

    d.roster_sum,
    d.eating_sum,
    d.skipping_sum,
    d.pending_sum,
    d.attendance_sum,
    d.no_show_sum,

    ROUND(
            (d.eating_sum + d.skipping_sum)::NUMERIC
                / NULLIF(d.roster_sum, 0) * 100,
            2
    ),

    ROUND(
            d.attendance_sum::NUMERIC
            / NULLIF(d.eating_sum, 0) * 100,
            2
    )

FROM daily_totals d

ORDER BY d.report_date DESC;

END;
$$;


REVOKE ALL ON FUNCTION
    public.get_hostel_participation_history(UUID, INTEGER)
    FROM PUBLIC, anon, authenticated;


GRANT EXECUTE ON FUNCTION
public.get_hostel_participation_history(UUID, INTEGER)
TO authenticated;

COMMIT;