\set ON_ERROR_STOP on

BEGIN;

-- =====================================================
-- 1. ISOLATED TEST FIXTURES
-- =====================================================

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_session UUID;
    v_user UUID;
    v_index INTEGER;
BEGIN

INSERT INTO public.institutions (
    name,
    slug,
    timezone
)
VALUES (
           'Analytics Test Institution',
           'analytics-test',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_institution;

INSERT INTO public.hostels (
    institution_id,
    name,
    code,
    capacity
)
VALUES (
           v_institution,
           'Analytics Test Hostel',
           'ANALYTICS-01',
           100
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
    (
        v_hostel,
        'breakfast',
        '06:30',
        '07:30',
        '09:30'
    ),
    (
        v_hostel,
        'lunch',
        '11:30',
        '12:30',
        '14:30'
    ),
    (
        v_hostel,
        'dinner',
        '18:30',
        '19:30',
        '21:30'
    );

FOR v_index IN 1..5 LOOP

        v_user := (
            '30000000-0000-4000-8000-' ||
            lpad(v_index::TEXT, 12, '0')
        )::UUID;

INSERT INTO auth.users (
    id,
    aud,
    role,
    email,
    created_at,
    updated_at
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
        (
            clock_timestamp()
            AT TIME ZONE 'Asia/Kolkata'
        )::DATE
    );

SELECT id
INTO STRICT v_session
FROM public.hostel_meal_sessions
WHERE hostel_id = v_hostel
  AND meal_id = 'dinner'
  AND meal_date = (
    clock_timestamp()
    AT TIME ZONE 'Asia/Kolkata'
    )::DATE;

IF (
SELECT COUNT(*)
FROM public.hostel_meal_session_students
WHERE session_id = v_session
    ) IS DISTINCT FROM 4::BIGINT THEN

    RAISE EXCEPTION 'FAIL: Roster capture';

END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_sessions
        WHERE id = v_session
          AND roster_captured_at IS NOT NULL
    ) THEN

        RAISE EXCEPTION 'FAIL: Snapshot timestamp';

END IF;

    RAISE NOTICE 'PASS: Four students captured';

UPDATE public.hostel_meal_sessions
SET
    roster_captured_at = NOW() - INTERVAL '4 hours',
    declaration_cutoff =
        NOW() - INTERVAL '60 minutes',
    service_start =
    NOW() - INTERVAL '30 minutes',
    service_end =
    NOW() + INTERVAL '60 minutes',
    manual_phase = 'open'
WHERE id = v_session;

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

RAISE NOTICE 'PASS: Isolated analytics fixtures created';

END;
$$;


-- =====================================================
-- 2. AUTHENTICATE AS ADMINISTRATOR
-- =====================================================

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '30000000-0000-4000-8000-000000000001',
               TRUE
       );


-- =====================================================
-- 3. VERIFY ANALYTICS AND CONSERVATIVE FORECASTING
-- =====================================================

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

IF v_result.total_students
            IS DISTINCT FROM 4::BIGINT
       OR v_result.confirmed_students
            IS DISTINCT FROM 2::BIGINT
       OR v_result.skipping_students
            IS DISTINCT FROM 1::BIGINT
       OR v_result.pending_students
            IS DISTINCT FROM 1::BIGINT
    THEN

        RAISE EXCEPTION 'FAIL: Student counts';

END IF;

    RAISE NOTICE 'PASS: Real student counts';

    IF v_result.checked_in_students
            IS DISTINCT FROM 1::BIGINT
       OR v_result.awaiting_checkin
            IS DISTINCT FROM 1::BIGINT
       OR v_result.no_show_students
            IS DISTINCT FROM 0::BIGINT
    THEN

        RAISE EXCEPTION 'FAIL: Attendance counts';

END IF;

    RAISE NOTICE 'PASS: Live attendance counts';


    -- Updated conservative forecasting calculation:
    -- 2 confirmed + 1 pending + 1 reserve = 4 portions.

    IF v_result.recommended_portions
            IS DISTINCT FROM 4::BIGINT
       OR v_result.potential_portions_saved
            IS DISTINCT FROM 0::BIGINT
    THEN

        RAISE EXCEPTION
            'FAIL: Preparation counts. Expected 4 recommended and 0 avoidable. Got % recommended and % avoidable',
            v_result.recommended_portions,
            v_result.potential_portions_saved;

END IF;

    RAISE NOTICE 'PASS: Food preparation calculations';


    -- Verify the dedicated forecasting endpoint.

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_hostel_demand_forecast(
            public.current_hostel_id(),
            5
        ) f
        WHERE f.meal_id = 'dinner'
          AND f.total_students = 4
          AND f.confirmed_students = 2
          AND f.skipping_students = 1
          AND f.pending_students = 1
          AND f.recommended_portions = 4
          AND f.minimum_confirmed_demand = 2
          AND f.maximum_possible_demand = 3
          AND f.additional_buffer = 1
          AND f.declaration_coverage = 75
          AND f.confidence = 'moderate'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Integrated conservative forecast';

END IF;

    RAISE NOTICE 'PASS: Integrated conservative forecast';


    -- Verify zero-buffer calculation.

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_hostel_meal_analytics(
            public.current_hostel_id(),
            0
        ) a
        WHERE a.meal_id = 'dinner'
          AND a.recommended_portions = 3
          AND a.potential_portions_saved = 1
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Zero-buffer analytics';

END IF;

    RAISE NOTICE 'PASS: Zero-buffer analytics';


    -- Ensure the internal analytics function
    -- cannot be called directly by clients.

    IF has_function_privilege(
        'authenticated',
        'public.get_hostel_meal_analytics_internal(uuid,integer)',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Internal analytics exposed';

END IF;

    RAISE NOTICE 'PASS: Internal analytics protected';

    IF v_result.attendance_rate
            IS DISTINCT FROM 50.00::NUMERIC
    THEN

        RAISE EXCEPTION 'FAIL: Attendance rate';

END IF;

    RAISE NOTICE 'PASS: Attendance percentage';

END;
$$;


-- =====================================================
-- 4. DEACTIVATION MUST PRESERVE HISTORICAL TOTALS
-- =====================================================

SELECT public.set_student_active(
               '30000000-0000-4000-8000-000000000002',
               FALSE
       );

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

IF v_result.total_students
            IS DISTINCT FROM 4::BIGINT
       OR v_result.confirmed_students
            IS DISTINCT FROM 2::BIGINT
       OR v_result.checked_in_students
            IS DISTINCT FROM 1::BIGINT
    THEN

        RAISE EXCEPTION
            'FAIL: Deactivation changed historical data';

END IF;

    RAISE NOTICE
        'PASS: Deactivation preserves historical analytics';

END;
$$;


-- =====================================================
-- 5. DEACTIVATED STUDENT ACCESS
-- =====================================================

SELECT set_config(
               'request.jwt.claim.sub',
               '30000000-0000-4000-8000-000000000002',
               TRUE
       );

DO $$
BEGIN

    IF public.current_institution_id() IS NOT NULL
       OR public.current_hostel_id() IS NOT NULL
    THEN

        RAISE EXCEPTION
            'FAIL: Inactive student membership access';

END IF;

    RAISE NOTICE
        'PASS: Deactivated student membership blocked';

END;
$$;


-- =====================================================
-- 6. REACTIVATE STUDENT
-- =====================================================

SELECT set_config(
               'request.jwt.claim.sub',
               '30000000-0000-4000-8000-000000000001',
               TRUE
       );

SELECT public.set_student_active(
               '30000000-0000-4000-8000-000000000002',
               TRUE
       );

SELECT set_config(
               'request.jwt.claim.sub',
               '30000000-0000-4000-8000-000000000002',
               TRUE
       );

DO $$
BEGIN

    IF public.current_institution_id() IS NULL
       OR public.current_hostel_id() IS NULL
    THEN

        RAISE EXCEPTION 'FAIL: Reactivation';

END IF;

    RAISE NOTICE 'PASS: Reactivation restores membership';

END;
$$;


-- =====================================================
-- 7. COMPLETED MEAL ANALYTICS
-- =====================================================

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
  AND meal_id = 'dinner';

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '30000000-0000-4000-8000-000000000001',
               TRUE
       );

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

IF v_result.no_show_students
            IS DISTINCT FROM 1::BIGINT
       OR v_result.awaiting_checkin
            IS DISTINCT FROM 0::BIGINT
    THEN

        RAISE EXCEPTION 'FAIL: No-show calculations';

END IF;

    RAISE NOTICE 'PASS: Completed meal no-show counts';


    -- Completed meals must not display a newly calculated
    -- recommendation as a historical forecast.

    IF v_result.phase IS DISTINCT FROM 'closed'
       OR v_result.recommended_portions IS NOT NULL
       OR v_result.potential_portions_saved IS NOT NULL
    THEN

        RAISE EXCEPTION
            'FAIL: Completed meal forecasting semantics';

END IF;

    RAISE NOTICE
        'PASS: Completed meal recommendations suppressed';


    IF NOT EXISTS (
        SELECT 1
        FROM public.get_hostel_demand_forecast(
            public.current_hostel_id(),
            5
        ) f
        WHERE f.meal_id = 'dinner'
          AND f.confidence = 'completed'
          AND f.recommended_portions IS NULL
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Completed forecast endpoint';

END IF;

    RAISE NOTICE
        'PASS: Completed forecast endpoint';

END;
$$;


-- =====================================================
-- 8. STUDENT AUTHORIZATION
-- =====================================================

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


BEGIN

        PERFORM public.get_hostel_demand_forecast(
            public.current_hostel_id(),
            5
        );

        RAISE EXCEPTION
            'FAIL: Student accessed demand forecasting';

EXCEPTION
        WHEN insufficient_privilege THEN

            RAISE NOTICE
                'PASS: Student forecasting access blocked';

END;


BEGIN

        PERFORM public.get_hostel_meal_analytics_internal(
            public.current_hostel_id(),
            5
        );

        RAISE EXCEPTION
            'FAIL: Student accessed internal analytics';

EXCEPTION
        WHEN insufficient_privilege THEN

            RAISE NOTICE
                'PASS: Student internal analytics access blocked';

END;

END;
$$;


-- =====================================================
-- 9. CLEANUP
-- =====================================================

RESET ROLE;

ROLLBACK;

\echo 1..1
\echo ok 1 - meal_analytics SQL assertions completed