BEGIN;

-- =====================================================
-- 1. NOTIFICATION RESOLUTION METADATA
-- =====================================================

ALTER TABLE public.notifications
    ADD COLUMN resolved_at TIMESTAMPTZ,
ADD COLUMN resolution_reason TEXT;

ALTER TABLE public.notifications
    ADD CONSTRAINT notification_resolution_consistency
        CHECK (
            (
                resolved_at IS NULL
                    AND resolution_reason IS NULL
                )
                OR
            (
                resolved_at IS NOT NULL
                    AND resolution_reason IS NOT NULL
                    AND resolution_reason IN (
                                              'action_completed',
                                              'deadline_expired',
                                              'session_closed',
                                              'coverage_restored',
                                              'eligibility_changed'
                    )
                )
            );

CREATE INDEX notifications_unresolved_hostel_idx
    ON public.notifications (hostel_id, session_id)
    WHERE resolved_at IS NULL;

CREATE INDEX notifications_active_unread_idx
    ON public.notifications (recipient_id, created_at DESC)
    WHERE read_at IS NULL
  AND resolved_at IS NULL;


-- =====================================================
-- 2. AUTOMATIC RESOLUTION ENGINE
-- =====================================================

CREATE FUNCTION public.resolve_hostel_notifications(
    p_hostel_id UUID
)
    RETURNS INTEGER
    LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_now TIMESTAMPTZ := clock_timestamp();
    v_resolved INTEGER;
BEGIN

WITH candidates AS MATERIALIZED (

SELECT
    n.id,

    CASE

        -- Recipient no longer eligible.

        WHEN NOT p.is_active
            OR NOT h.is_active
            OR NOT i.is_active
            OR p.institution_id
                 IS DISTINCT FROM h.institution_id
    OR (
    p.role = 'student'
    AND p.hostel_id
    IS DISTINCT FROM h.id
    )
    THEN 'eligibility_changed'


    -- Student declaration reminders.

    WHEN n.notification_type =
    'declaration_reminder'
    THEN

    CASE

    WHEN r.status IN (
    'eating', 'skipping'
    )
    THEN 'action_completed'

    WHEN v_now >= s.declaration_cutoff
    THEN 'deadline_expired'

    WHEN s.manual_phase <> 'open'
    THEN 'session_closed'

    WHEN s.roster_status <> 'captured'
    THEN 'eligibility_changed'

END


                -- Student attendance reminders.

WHEN n.notification_type =
                    'attendance_reminder'
                THEN

                    CASE

                        WHEN r.checked_in = TRUE
                        THEN 'action_completed'

                        WHEN v_now >= s.service_end
                        THEN 'deadline_expired'

                        WHEN s.manual_phase = 'closed'
                        THEN 'session_closed'

                        WHEN r.status IS DISTINCT FROM 'eating'
                            OR s.roster_status <> 'captured'
                        THEN 'eligibility_changed'

END


                -- Student feedback reminders.

WHEN n.notification_type =
                    'feedback_reminder'
                THEN

                    CASE

                        WHEN f.student_id IS NOT NULL
                        THEN 'action_completed'

                        WHEN v_now >=
                            s.service_end + INTERVAL '24 hours'
                        THEN 'deadline_expired'

END


                -- Administrator response coverage alerts.

WHEN n.notification_type =
                    'low_response_coverage'
                THEN

                    CASE

                        WHEN v_now >= s.declaration_cutoff
                        THEN 'deadline_expired'

                        WHEN s.manual_phase <> 'open'
                        THEN 'session_closed'

                        WHEN s.roster_status <> 'captured'
                        THEN 'eligibility_changed'

                        WHEN coverage.total_students > 0
                            AND coverage.responded_students::NUMERIC
                                / NULLIF(
                                    coverage.total_students,
                                    0
                                ) >= 0.75

                        THEN 'coverage_restored'

END


                -- Administrator food waste reminders.

WHEN n.notification_type =
                    'waste_record_reminder'
                THEN

                    CASE

                        WHEN w.session_id IS NOT NULL
                        THEN 'action_completed'

                        WHEN v_now >=
                            s.service_end + INTERVAL '24 hours'
                        THEN 'deadline_expired'

END

END AS reason

        FROM public.notifications n

        JOIN public.hostel_meal_sessions s
            ON s.id = n.session_id
           AND s.hostel_id = n.hostel_id

        JOIN public.hostels h
            ON h.id = n.hostel_id

        JOIN public.institutions i
            ON i.id = h.institution_id

        JOIN public.profiles p
            ON p.id = n.recipient_id

        LEFT JOIN public.hostel_meal_responses r
            ON r.session_id = s.id
           AND r.student_id = n.recipient_id

        LEFT JOIN public.hostel_meal_feedback f
            ON f.session_id = s.id
           AND f.student_id = n.recipient_id

        LEFT JOIN public.hostel_meal_waste w
            ON w.session_id = s.id

        LEFT JOIN LATERAL (

            SELECT
                COUNT(st.student_id) AS total_students,

                COUNT(st.student_id) FILTER (
                    WHERE sr.status IN (
                        'eating', 'skipping'
                    )
                ) AS responded_students

            FROM public.hostel_meal_session_students st

            LEFT JOIN public.hostel_meal_responses sr
                ON sr.session_id = st.session_id
               AND sr.student_id = st.student_id

            WHERE st.session_id = s.id

        ) coverage
            ON n.notification_type = 'low_response_coverage'

        WHERE n.hostel_id = p_hostel_id

          AND n.resolved_at IS NULL

          AND n.notification_type IN (
              'declaration_reminder',
              'attendance_reminder',
              'feedback_reminder',
              'low_response_coverage',
              'waste_record_reminder'
          )

    )

UPDATE public.notifications n

SET
    resolved_at = v_now,
    resolution_reason = c.reason

    FROM candidates c

WHERE n.id = c.id

  AND n.resolved_at IS NULL

  AND c.reason IS NOT NULL;


GET DIAGNOSTICS v_resolved = ROW_COUNT;

RETURN v_resolved;

END;
$$;

REVOKE ALL ON FUNCTION
    public.resolve_hostel_notifications(UUID)
    FROM PUBLIC, anon, authenticated;


-- =====================================================
-- 3. UPDATE NOTIFICATION RETRIEVAL
-- =====================================================

CREATE OR REPLACE FUNCTION public.get_my_notifications(
    p_limit INTEGER DEFAULT 50,
    p_unread_only BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
    id UUID,
    hostel_id UUID,
    session_id UUID,
    notification_type TEXT,
    title TEXT,
    message TEXT,
    priority TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF auth.uid() IS NULL
       OR public.current_institution_id() IS NULL
    THEN

        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';

END IF;


    IF p_limit IS NULL
       OR p_limit NOT BETWEEN 1 AND 100
       OR p_unread_only IS NULL
    THEN

        RAISE EXCEPTION 'Invalid notification parameters'
            USING ERRCODE = '22023';

END IF;


RETURN QUERY

SELECT
    n.id,
    n.hostel_id,
    n.session_id,
    n.notification_type,
    n.title,
    n.message,
    n.priority,

    -- Maintain compatibility with the existing UI.
    -- The actual read timestamp remains unchanged.

    COALESCE(n.read_at, n.resolved_at),

    n.created_at

FROM public.notifications n

WHERE n.recipient_id = auth.uid()

  AND public.can_access_hostel(n.hostel_id)

  AND (
    NOT p_unread_only
        OR (
        n.read_at IS NULL
            AND n.resolved_at IS NULL
        )
    )

ORDER BY
    n.created_at DESC,
    n.id DESC

    LIMIT p_limit;

END;
$$;


-- =====================================================
-- 4. ACCURATE UNREAD NOTIFICATION COUNT
-- =====================================================

CREATE OR REPLACE FUNCTION
    public.get_unread_notification_count()
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_count BIGINT;
BEGIN

    IF auth.uid() IS NULL
       OR public.current_institution_id() IS NULL
    THEN

        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';

END IF;


SELECT COUNT(*)

INTO v_count

FROM public.notifications n

WHERE n.recipient_id = auth.uid()

  AND n.read_at IS NULL

  AND n.resolved_at IS NULL

  AND public.can_access_hostel(n.hostel_id);

RETURN v_count;

END;
$$;


-- =====================================================
-- 5. MARK ALL ACTIVE NOTIFICATIONS AS READ
-- =====================================================

CREATE OR REPLACE FUNCTION
    public.mark_all_notifications_read()
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_updated BIGINT;
BEGIN

    IF auth.uid() IS NULL
       OR public.current_institution_id() IS NULL
    THEN

        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';

END IF;


UPDATE public.notifications n

SET read_at = clock_timestamp()

WHERE n.recipient_id = auth.uid()

  AND n.read_at IS NULL

  AND n.resolved_at IS NULL

  AND public.can_access_hostel(n.hostel_id);

GET DIAGNOSTICS v_updated = ROW_COUNT;

RETURN v_updated;

END;
$$;


-- =====================================================
-- 6. INTEGRATE WITH THE EXISTING NOTIFICATION ENGINE
-- =====================================================

ALTER FUNCTION public.generate_hostel_notifications(UUID)
    RENAME TO generate_hostel_notifications_internal;

REVOKE ALL ON FUNCTION
    public.generate_hostel_notifications_internal(UUID)
    FROM PUBLIC, anon, authenticated;


CREATE FUNCTION public.generate_hostel_notifications(
    p_hostel_id UUID
)
    RETURNS INTEGER
    LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_created INTEGER;
BEGIN

    v_created :=
        public.generate_hostel_notifications_internal(
            p_hostel_id
        );

    PERFORM public.resolve_hostel_notifications(
        p_hostel_id
    );

RETURN v_created;

END;
$$;

REVOKE ALL ON FUNCTION
    public.generate_hostel_notifications(UUID)
    FROM PUBLIC, anon, authenticated;


-- =====================================================
-- 7. PRESERVE API PERMISSIONS
-- =====================================================

REVOKE ALL ON FUNCTION
    public.get_my_notifications(INTEGER, BOOLEAN)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_my_notifications(INTEGER, BOOLEAN)
TO authenticated;


REVOKE ALL ON FUNCTION
    public.get_unread_notification_count()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_unread_notification_count()
TO authenticated;


REVOKE ALL ON FUNCTION
    public.mark_all_notifications_read()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.mark_all_notifications_read()
TO authenticated;

COMMIT;