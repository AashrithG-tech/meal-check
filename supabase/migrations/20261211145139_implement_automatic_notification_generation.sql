BEGIN;

CREATE FUNCTION public.generate_hostel_notifications(
    p_hostel_id UUID
)
    RETURNS INTEGER
    LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_now TIMESTAMPTZ := clock_timestamp();
    v_candidate RECORD;
    v_notification UUID;
    v_created INTEGER := 0;
BEGIN

    -- Only trusted server-side jobs may invoke this function.
    -- Client execution permissions are revoked below.

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostels h
        JOIN public.institutions i
            ON i.id = h.institution_id
        WHERE h.id = p_hostel_id
          AND h.is_active = TRUE
          AND i.is_active = TRUE
    )
    THEN
        RAISE EXCEPTION
            'Invalid or inactive hostel'
            USING ERRCODE = '22023';
END IF;

FOR v_candidate IN

        WITH sessions AS MATERIALIZED (

            SELECT s.*
            FROM public.hostel_meal_sessions s
            WHERE s.hostel_id = p_hostel_id
              AND s.roster_captured_at IS NOT NULL
              AND s.service_end > v_now - INTERVAL '24 hours'
              AND s.declaration_cutoff <=
                  v_now + INTERVAL '30 minutes'

        ),

        student_states AS (

            SELECT
                s.id AS session_id,
                s.meal_id,
                s.declaration_cutoff,
                s.service_start,
                s.service_end,
                s.manual_phase,

                p.id AS recipient_id,

                COALESCE(r.status, 'pending') AS status,
                COALESCE(r.checked_in, FALSE) AS checked_in,

                f.student_id IS NOT NULL AS feedback_submitted

            FROM sessions s

            JOIN public.hostel_meal_session_students roster
                ON roster.session_id = s.id

            JOIN public.profiles p
                ON p.id = roster.student_id

            JOIN public.hostels h
                ON h.id = s.hostel_id

            LEFT JOIN public.hostel_meal_responses r
                ON r.session_id = s.id
               AND r.student_id = p.id

            LEFT JOIN public.hostel_meal_feedback f
                ON f.session_id = s.id
               AND f.student_id = p.id

            WHERE p.is_active = TRUE
              AND p.role = 'student'
              AND p.hostel_id = p_hostel_id
              AND p.institution_id = h.institution_id

        ),

        administrators AS (

            SELECT p.id AS recipient_id

            FROM public.profiles p

            JOIN public.hostels h
                ON h.institution_id = p.institution_id

            WHERE h.id = p_hostel_id
              AND p.role = 'admin'
              AND p.is_active = TRUE

        ),

        coverage AS (

            SELECT
                s.id AS session_id,

                COUNT(roster.student_id) AS total_students,

                COUNT(roster.student_id) FILTER (
                    WHERE r.status IN ('eating', 'skipping')
                ) AS responded_students

            FROM sessions s

            LEFT JOIN public.hostel_meal_session_students roster
                ON roster.session_id = s.id

            LEFT JOIN public.hostel_meal_responses r
                ON r.session_id = s.id
               AND r.student_id = roster.student_id

            GROUP BY s.id

        )

        -- 1. Student declaration reminders.

SELECT
    st.recipient_id,
    st.session_id,

    'declaration_reminder'::TEXT AS event_type,

    'Confirm your ' || st.meal_id AS title,

    'Your declaration window closes soon. '
        || 'Please confirm whether you are eating.'
        AS message,

    'high'::TEXT AS priority

FROM student_states st

WHERE st.status = 'pending'
  AND st.manual_phase = 'open'
  AND v_now < st.declaration_cutoff
  AND v_now >=
      st.declaration_cutoff - INTERVAL '30 minutes'

UNION ALL

-- 2. Student attendance reminders.

SELECT
    st.recipient_id,
    st.session_id,

    'attendance_reminder',

    'Your ' || st.meal_id || ' is being served',

    'Visit the mess and scan the live attendance QR code '
        || 'before meal service ends.',

    'normal'

FROM student_states st

WHERE st.status = 'eating'
  AND st.checked_in = FALSE
  AND st.manual_phase <> 'closed'
  AND v_now >= st.service_start
  AND v_now < st.service_end

UNION ALL

-- 3. Student feedback reminders.

SELECT
    st.recipient_id,
    st.session_id,

    'feedback_reminder',

    'How was your ' || st.meal_id || '?',

    'Share your feedback to help improve food quality '
        || 'and mess services.',

    'low'

FROM student_states st

WHERE st.status = 'eating'
  AND st.checked_in = TRUE
  AND st.feedback_submitted = FALSE
  AND v_now >= st.service_end
  AND v_now < st.service_end + INTERVAL '24 hours'

UNION ALL

-- 4. Administrator low-coverage alerts.

SELECT
    a.recipient_id,
    s.id,

    'low_response_coverage',

    'Low response coverage for ' || s.meal_id,

    'Fewer than 75% of students have responded. '
        || 'Review meal demand and reserve capacity '
        || 'for undecided students.',

    'high'

FROM sessions s

         JOIN coverage c
              ON c.session_id = s.id

         CROSS JOIN administrators a

WHERE s.manual_phase = 'open'
  AND c.total_students > 0
  AND c.responded_students::NUMERIC
              / NULLIF(c.total_students, 0) < 0.75
          AND v_now < s.declaration_cutoff
          AND v_now >=
              s.declaration_cutoff - INTERVAL '30 minutes'

UNION ALL

-- 5. Administrator waste recording reminders.

SELECT
    a.recipient_id,
    s.id,

    'waste_record_reminder',

    'Record food waste for ' || s.meal_id,

    'Meal service has ended. Record prepared portions, '
        || 'served portions and actual discarded food.',

    'normal'

FROM sessions s

         CROSS JOIN administrators a

         LEFT JOIN public.hostel_meal_waste w
                   ON w.session_id = s.id

WHERE w.session_id IS NULL
  AND v_now >= s.service_end
  AND v_now < s.service_end + INTERVAL '24 hours'

    LOOP

    v_notification := public.create_notification(
    v_candidate.recipient_id,
    p_hostel_id,
    v_candidate.session_id,
    v_candidate.event_type,
    v_candidate.title,
    v_candidate.message,

    v_candidate.event_type
    || ':'
    || v_candidate.session_id::TEXT,

    v_candidate.priority
    );

IF v_notification IS NOT NULL THEN
            v_created := v_created + 1;
END IF;

END LOOP;

RETURN v_created;

END;
$$;


-- No student or administrator client may manually run
-- the privileged notification generation engine.

REVOKE ALL ON FUNCTION
    public.generate_hostel_notifications(UUID)
    FROM PUBLIC, anon, authenticated;

COMMIT;