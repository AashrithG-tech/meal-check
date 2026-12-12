\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_session UUID;
    v_user UUID;
    n INTEGER;
BEGIN

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
    'Isolated Regression Institution',
    'feedback-regression',
    'Asia/Kolkata'
)
RETURNING id INTO v_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
    v_institution,
    'Isolated Regression Hostel',
    'REGRESSION-01'
)
RETURNING id INTO v_hostel;

INSERT INTO public.hostel_meal_schedules (
    hostel_id,
    meal_id,
    declaration_cutoff,
    service_start,
    service_end
)
VALUES
    (v_hostel, 'breakfast', '06:30', '07:30', '09:30'),
    (v_hostel, 'lunch', '11:30', '12:30', '14:30'),
    (v_hostel, 'dinner', '18:30', '19:30', '21:30');

FOR n IN 1..3 LOOP

        v_user := (
            '40000000-0000-4000-8000-' ||
            lpad(n::TEXT, 12, '0')
        )::UUID;

INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES (
           v_user,
           'authenticated',
           'authenticated',
           'feedback-' || n || '@mealcheck.example',
           NOW(), NOW()
       );

INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES (
           v_user,
           'Feedback User ' || n,
           CASE WHEN n = 1 THEN NULL
                ELSE 'FB-' || n END,
           CASE WHEN n = 1 THEN 'admin'
                ELSE 'student' END,
           v_institution,
           v_hostel
       );

END LOOP;


    -- Capture the synthetic roster before cutoff.
    INSERT INTO public.hostel_meal_sessions (
        hostel_id,
        meal_id,
        meal_date,
        declaration_cutoff,
        service_start,
        service_end
    )
    VALUES (
        v_hostel,
        'dinner',
        (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::DATE,
        clock_timestamp() + INTERVAL '30 minutes',
        clock_timestamp() + INTERVAL '60 minutes',
        clock_timestamp() + INTERVAL '120 minutes'
    );

    PERFORM public.ensure_hostel_meal_sessions(
        v_hostel,
        (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE
    );

SELECT id INTO STRICT v_session
FROM public.hostel_meal_sessions
WHERE hostel_id = v_hostel
  AND meal_id = 'dinner'
  AND meal_date =
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

UPDATE public.hostel_meal_sessions
SET
    roster_captured_at = NOW() - INTERVAL '4 hours',
    declaration_cutoff = NOW() - INTERVAL '60 minutes',
    service_start = NOW() - INTERVAL '30 minutes',
    service_end = NOW() + INTERVAL '60 minutes',
    manual_phase = 'open'
WHERE id = v_session;

INSERT INTO public.hostel_meal_responses (
    session_id, student_id,
    status, checked_in, checked_in_at
)
VALUES
    (
        v_session,
        '40000000-0000-4000-8000-000000000002',
        'eating', TRUE, NOW()
    ),
    (
        v_session,
        '40000000-0000-4000-8000-000000000003',
        'eating', FALSE, NULL
    );

RAISE NOTICE 'PASS: Feedback fixtures created';

END;
$$;


SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '40000000-0000-4000-8000-000000000002',
               TRUE
       );


DO $$
DECLARE
v_session UUID;
BEGIN

SELECT id INTO STRICT v_session
FROM public.hostel_meal_sessions
WHERE hostel_id = public.current_hostel_id()
  AND meal_id = 'dinner'
  AND meal_date =
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

PERFORM public.submit_hostel_meal_feedback(
        v_session,
        5,
        ARRAY['Excellent Taste', 'Good Quantity'],
        'Excellent dinner'
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_feedback
        WHERE session_id = v_session
          AND student_id = auth.uid()
          AND rating = 5
    ) THEN
        RAISE EXCEPTION 'FAIL: Feedback not saved';
END IF;

    RAISE NOTICE 'PASS: Feedback submitted';

BEGIN

        PERFORM public.submit_hostel_meal_feedback(
            v_session, 4
        );

        RAISE EXCEPTION 'FAIL: Duplicate feedback accepted';

EXCEPTION
        WHEN unique_violation THEN
            RAISE NOTICE 'PASS: Duplicate feedback blocked';
END;

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_student_meal_history(30)
        WHERE session_id = v_session
          AND attendance_status = 'attended'
          AND rating = 5
          AND feedback_submitted = TRUE
    ) THEN
        RAISE EXCEPTION 'FAIL: Meal history incorrect';
END IF;

    RAISE NOTICE 'PASS: Meal history linked to feedback';

END;
$$;


-- Test student without attendance.

SELECT set_config(
               'request.jwt.claim.sub',
               '40000000-0000-4000-8000-000000000003',
               TRUE
       );


DO $$
DECLARE
v_session UUID;
BEGIN

SELECT id INTO STRICT v_session
FROM public.hostel_meal_sessions
WHERE hostel_id = public.current_hostel_id()
  AND meal_id = 'dinner'
  AND meal_date =
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

BEGIN

        PERFORM public.submit_hostel_meal_feedback(
            v_session, 5
        );

        RAISE EXCEPTION 'FAIL: Feedback without attendance';

EXCEPTION
        WHEN raise_exception THEN

            IF SQLERRM <>
                'Attendance required before feedback'
            THEN
                RAISE;
END IF;

            RAISE NOTICE 'PASS: Attendance requirement enforced';

END;

    IF EXISTS (
        SELECT 1
        FROM public.hostel_meal_feedback
        WHERE student_id <>
            auth.uid()
    ) THEN
        RAISE EXCEPTION 'FAIL: Other student feedback exposed';
END IF;

    RAISE NOTICE 'PASS: Student feedback privacy';

END;
$$;


-- Test administrator analytics.

SELECT set_config(
               'request.jwt.claim.sub',
               '40000000-0000-4000-8000-000000000001',
               TRUE
       );


DO $$
DECLARE
v_result RECORD;
BEGIN

SELECT *
INTO STRICT v_result
FROM public.get_hostel_feedback_summary(
    public.current_hostel_id(),
    7
    );

IF v_result.total_reviews <> 1
       OR v_result.average_rating
           IS DISTINCT FROM 5.00::NUMERIC
       OR v_result.five_star <> 1
    THEN
        RAISE EXCEPTION 'FAIL: Feedback analytics';
END IF;

    RAISE NOTICE 'PASS: Administrator feedback analytics';

END;
$$;

RESET ROLE;

ROLLBACK;

\echo 'SUCCESS: All feedback and history tests passed.'
-- MealCheck TAP compatibility
\echo 1..1
\echo ok 1 - feedback_history SQL assertions completed
