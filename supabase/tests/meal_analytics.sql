\set ON_ERROR_STOP on

BEGIN;

-- Create one administrator and four students.

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_session UUID;
    v_user UUID;
    v_index INTEGER;
BEGIN

SELECT id INTO STRICT v_institution
FROM public.institutions
WHERE slug = 'sir-mvit';

SELECT id INTO STRICT v_hostel
FROM public.hostels
WHERE institution_id = v_institution
  AND code = 'DEMO-01';

FOR v_index IN 1..5 LOOP

        v_user := (
            '30000000-0000-4000-8000-' ||
            lpad(v_index::TEXT, 12, '0')
        )::UUID;

INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES (
           v_user,
           'authenticated',
           'authenticated',
           'analytics-' || v_index ||
           '@mealcheck.example',
           NOW(),
           NOW()
       );

INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id,
    hostel_id
)
VALUES (
           v_user,
           'Analytics User ' || v_index,
           CASE
               WHEN v_index = 1 THEN NULL
               ELSE 'AN-' || v_index
               END,
           CASE
               WHEN v_index = 1 THEN 'admin'
               ELSE 'student'
               END,
           v_institution,
           v_hostel
       );

END LOOP;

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

-- Simulate active dinner service.

UPDATE public.hostel_meal_sessions
SET
    declaration_cutoff =
        NOW() - INTERVAL '60 minutes',
    service_start =
    NOW() - INTERVAL '30 minutes',
    service_end =
    NOW() + INTERVAL '60 minutes',
    manual_phase = 'open'
WHERE id = v_session;

-- Student 1: confirmed and attended.
-- Student 2: confirmed but not attended.
-- Student 3: skipping.
-- Student 4: no response.

INSERT INTO public.hostel_meal_responses (
    session_id,
    student_id,
    status,
    checked_in,
    checked_in_at
)
VALUES
    (
        v_session,
        '30000000-0000-4000-8000-000000000002',
        'eating',
        TRUE,
        NOW()
    ),
    (
        v_session,
        '30000000-0000-4000-8000-000000000003',
        'eating',
        FALSE,
        NULL
    ),
    (
        v_session,
        '30000000-0000-4000-8000-000000000004',
        'skipping',
        FALSE,
        NULL
    );

RAISE NOTICE 'PASS: Analytics fixtures created';

END;
$$;


-- Authenticate as administrator.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '30000000-0000-4000-8000-000000000001',
               TRUE
       );


-- Verify actual dashboard calculations.

DO $$
DECLARE
v_result RECORD;
BEGIN

SELECT *
INTO STRICT v_result
FROM public.get_hostel_meal_analytics(
    public.current_hostel_id(),
    5
    )
WHERE meal_id = 'dinner';

IF v_result.total_students <> 4
       OR v_result.confirmed_students <> 2
       OR v_result.skipping_students <> 1
       OR v_result.pending_students <> 1
    THEN
        RAISE EXCEPTION 'FAIL: Student counts';
END IF;

    RAISE NOTICE 'PASS: Real student counts';

    IF v_result.checked_in_students <> 1
       OR v_result.awaiting_checkin <> 1
       OR v_result.no_show_students <> 0
    THEN
        RAISE EXCEPTION 'FAIL: Attendance counts';
END IF;

    RAISE NOTICE 'PASS: Live attendance counts';

    IF v_result.recommended_portions <> 3
       OR v_result.potential_portions_saved <> 1
    THEN
        RAISE EXCEPTION 'FAIL: Food preparation counts';
END IF;

    RAISE NOTICE 'PASS: Food preparation calculations';

    IF v_result.attendance_rate
       IS DISTINCT FROM 50.00::NUMERIC
    THEN
        RAISE EXCEPTION 'FAIL: Attendance rate';
END IF;

    RAISE NOTICE 'PASS: Attendance percentage';

END;
$$;


-- Simulate completed dinner service.

RESET ROLE;

UPDATE public.hostel_meal_sessions
SET
    declaration_cutoff =
        NOW() - INTERVAL '180 minutes',
    service_start =
    NOW() - INTERVAL '120 minutes',
    service_end =
    NOW() - INTERVAL '30 minutes'
WHERE hostel_id = (
    SELECT hostel_id
    FROM public.profiles
    WHERE id =
    '30000000-0000-4000-8000-000000000001'
    )
  AND meal_id = 'dinner'
  AND meal_date =
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;


SET LOCAL ROLE authenticated;

DO $$
DECLARE
v_result RECORD;
BEGIN

SELECT *
INTO STRICT v_result
FROM public.get_hostel_meal_analytics(
    public.current_hostel_id(),
    5
    )
WHERE meal_id = 'dinner';

IF v_result.no_show_students <> 1
       OR v_result.awaiting_checkin <> 0
    THEN
        RAISE EXCEPTION 'FAIL: No-show calculations';
END IF;

    RAISE NOTICE 'PASS: Completed meal no-show counts';

END;
$$;


-- Verify students cannot access admin analytics.

SELECT set_config(
               'request.jwt.claim.sub',
               '30000000-0000-4000-8000-000000000002',
               TRUE
       );

DO $$
BEGIN

BEGIN

        PERFORM public.get_hostel_meal_analytics(
            public.current_hostel_id(),
            5
        );

        RAISE EXCEPTION
            'FAIL: Student accessed admin analytics';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE
                'PASS: Student analytics access blocked';
END;

END;
$$;

RESET ROLE;

ROLLBACK;

\echo 'SUCCESS: All meal analytics tests passed.'